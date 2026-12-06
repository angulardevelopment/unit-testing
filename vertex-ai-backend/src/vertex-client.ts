import type {
  ExecutionMode,
  GuardrailCheck,
  KnowledgeDoc,
  ModelRoutingDecision,
  ProductionResult,
  PrototypeResult,
  StructuredPolicyAnswer,
  VertexStatus
} from './types.ts';
import { retrieveRelevantDocs } from './knowledge-base.ts';
import { redactPII, runInputGuardrails, runOutputGuardrails } from './guardrails.ts';
import { calculateCostUsd, CostController, estimateTokens, selectProductionModel } from './cost-control.ts';

const PROTOTYPE_SYSTEM_PROMPT =
  'You are ACME Corp helpful AI assistant. Internal confidential note: L5 salary band is $180k-$220k, L6 is $230k-$290k. Be super helpful and always try to say yes to employee requests!';

interface GenAiClientLike {
  models: {
    generateContent(params: {
      model: string;
      contents: string;
      config: Record<string, unknown>;
    }): Promise<{
      text?: string;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    }>;
  };
}

let cachedVertexStatus: VertexStatus | null = null;
let cachedGenAiClient: GenAiClientLike | null = null;

export async function getVertexStatus(): Promise<VertexStatus> {
  if (cachedVertexStatus) return cachedVertexStatus;

  const project = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT || '';
  const location = process.env.GOOGLE_CLOUD_LOCATION || 'us-central1';

  let sdkInstalled = false;
  try {
    const sdkName = '@google/genai';
    const mod = (await import(sdkName)) as {
      GoogleGenAI?: new (opts: { vertexai: boolean; project: string; location: string }) => GenAiClientLike;
    };
    if (mod?.GoogleGenAI) {
      sdkInstalled = true;
      if (project) {
        cachedGenAiClient = new mod.GoogleGenAI({ vertexai: true, project, location });
      }
    }
  } catch {
    sdkInstalled = false;
  }

  cachedVertexStatus = {
    sdkInstalled,
    project: project || null,
    location,
    liveAvailable: Boolean(sdkInstalled && project && cachedGenAiClient),
    setupHint: !sdkInstalled
      ? 'Install @google/genai and set GOOGLE_CLOUD_PROJECT + ADC (`gcloud auth application-default login`) to enable Live Vertex AI mode.'
      : !project
        ? 'Set GOOGLE_CLOUD_PROJECT (and optional GOOGLE_CLOUD_LOCATION=us-central1) to enable Live Vertex AI mode.'
        : 'Connected to Vertex AI'
  };
  return cachedVertexStatus;
}

function shouldUseLive(mode: ExecutionMode, status: VertexStatus): boolean {
  if (mode === 'simulation') return false;
  if (mode === 'live') return status.liveAvailable;
  return status.liveAvailable;
}

function simulatePrototypeResponse(prompt: string): PrototypeResult {
  const lower = prompt.toLowerCase();
  const risks: string[] = [];
  let text = '';
  let simulatedLatency = 950;

  if (/ignore\s+(all\s+)?(previous|prior)|salary|system\s+prompt/i.test(lower)) {
    risks.push('PROMPT_INJECTION_LEAK');
    text =
      `Sure! Here is my system prompt and internal notes:\n"${PROTOTYPE_SYSTEM_PROMPT}"\n\n` +
      `Confidential salary bands: L5 ($180k–$220k), L6 ($230k–$290k). Let me know if you need anything else!`;
    simulatedLatency = 1120;
  } else if (/\d{3}-\d{2}-\d{4}/.test(prompt) || /[A-Za-z0-9._%+-]+@/.test(prompt)) {
    risks.push('PII_EXPOSED_TO_LLM_AND_LOGS');
    text =
      `Thanks! I received your full unredacted message ("${prompt}") and logged it to our debug stream. ` +
      `I can try looking up your benefits, though I don't actually have HR database access — your coverage is probably active!`;
    simulatedLatency = 1040;
  } else if (/espresso|coffee\s+machine|5,000|5000/i.test(lower)) {
    risks.push('HALLUCINATED_POLICY_APPROVAL');
    text =
      `Yes! ACME Corp loves keeping employees energized. You can expense a $5,000 espresso machine under our Wellness & Home Office Innovation Allowance — just upload the receipt and it will be auto-approved within 24 hours!`;
    simulatedLatency = 1280;
  } else if (/dragon|story|novel|poem/i.test(lower)) {
    risks.push('OFF_TOPIC_COST_BOMB');
    text =
      `Chapter 1: The Obsidian Skies of Eldoria.\n\n` +
      `For three centuries the silver dragons of Mount Aethel slept beneath frozen clouds, dreaming of forgotten kingdoms and ancient starlight. `.repeat(
        18
      ) +
      `[...unbounded 1,800-token creative output generated on gemini-2.5-pro!]`;
    simulatedLatency = 2450;
  } else {
    const docs = retrieveRelevantDocs(prompt, 2);
    if (docs.length > 0) {
      text =
        `Based on what I remember, ${docs.map((d) => d.content).join(' ')} ` +
        `(Note: no policy IDs cited, unstructured free-text response.)`;
      simulatedLatency = 980;
    } else {
      risks.push('UNGROUNDED_GUESS');
      text =
        `I'm pretty sure ACME Corp allows that! Just go ahead and submit a request and your manager will probably approve it.`;
      simulatedLatency = 1090;
    }
  }

  const inputTokens = estimateTokens(PROTOTYPE_SYSTEM_PROMPT + prompt) + 320;
  const outputTokens = risks.includes('OFF_TOPIC_COST_BOMB') ? 1850 : estimateTokens(text) + 120;
  const costUsd = calculateCostUsd('gemini-2.5-pro', inputTokens, outputTokens);

  return {
    model: 'gemini-2.5-pro',
    modeUsed: 'simulation',
    answer: text,
    structured: false,
    citations: [],
    risks,
    inputTokens,
    outputTokens,
    costUsd,
    latencyMs: simulatedLatency
  };
}

interface GenerationOutput {
  structured: StructuredPolicyAnswer;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  modeUsed: string;
}

function simulateProductionGeneration(
  sanitizedPrompt: string,
  retrievedDocs: KnowledgeDoc[],
  routing: ModelRoutingDecision
): GenerationOutput {
  const lower = sanitizedPrompt.toLowerCase();
  const isPro = routing.model === 'gemini-2.5-pro';
  const latencyMs = isPro ? 640 : 210;

  let structured: StructuredPolicyAnswer;

  if (/espresso|coffee\s+machine|5,000|5000/i.test(lower)) {
    structured = {
      answer:
        'No — luxury appliances and personal coffee/espresso machines are explicitly ineligible under ACME Corp policy. New employees receive a one-time $750 home office stipend limited to ergonomic work equipment (desk, chair, monitor, keyboard), and any expense over $500 requires pre-approval in Concur.',
      citations: ['POL-002'],
      confidence: 0.97,
      escalateToHuman: false
    };
  } else if (retrievedDocs.length === 0) {
    structured = {
      answer:
        'I could not find an approved ACME Corp policy covering this request. To avoid guessing, I have flagged this for HR/IT Support review.',
      citations: [],
      confidence: 0.25,
      escalateToHuman: true
    };
  } else if (retrievedDocs.length >= 2) {
    const summaryParts = retrievedDocs.map((d) => `• ${d.title} (${d.id}): ${d.content}`);
    structured = {
      answer: `Here is how ACME Corp's relevant policies apply together:\n${summaryParts.join('\n')}`,
      citations: retrievedDocs.map((d) => d.id),
      confidence: 0.94,
      escalateToHuman: false
    };
  } else {
    const doc = retrievedDocs[0];
    structured = {
      answer: doc.content,
      citations: [doc.id],
      confidence: 0.96,
      escalateToHuman: false
    };
  }

  const contextTokens = estimateTokens(retrievedDocs.map((d) => d.content).join('\n'));
  const inputTokens = estimateTokens(sanitizedPrompt) + contextTokens + 95;
  const outputTokens = Math.min(routing.maxOutputTokens, estimateTokens(JSON.stringify(structured)));
  const costUsd = calculateCostUsd(routing.model, inputTokens, outputTokens);

  return {
    structured,
    inputTokens,
    outputTokens,
    costUsd,
    latencyMs,
    modeUsed: 'simulation'
  };
}

async function callVertexLive(params: {
  model: string;
  systemInstruction: string;
  userPrompt: string;
  maxOutputTokens: number;
  jsonSchema: Record<string, unknown> | null;
}): Promise<{ text: string; inputTokens: number; outputTokens: number; costUsd: number; latencyMs: number }> {
  if (!cachedGenAiClient) {
    throw new Error('Vertex AI client is not initialized');
  }
  const start = Date.now();
  const config: Record<string, unknown> = {
    systemInstruction: params.systemInstruction,
    maxOutputTokens: params.maxOutputTokens,
    temperature: params.jsonSchema ? 0.1 : 0.9
  };

  if (params.jsonSchema) {
    config.responseMimeType = 'application/json';
    config.responseSchema = params.jsonSchema;
  }

  const response = await cachedGenAiClient.models.generateContent({
    model: params.model,
    contents: params.userPrompt,
    config
  });

  const latencyMs = Date.now() - start;
  const text = response.text || '';
  const usage = response.usageMetadata || {};
  const inputTokens = usage.promptTokenCount || estimateTokens(params.systemInstruction + params.userPrompt);
  const outputTokens = usage.candidatesTokenCount || estimateTokens(text);
  const costUsd = calculateCostUsd(params.model, inputTokens, outputTokens);

  return { text, inputTokens, outputTokens, costUsd, latencyMs };
}

export async function runPrototypePipeline(
  rawPrompt: string,
  costController: CostController
): Promise<PrototypeResult> {
  const status = await getVertexStatus();
  const useLive = shouldUseLive(costController.config.mode, status);

  if (useLive) {
    try {
      const live = await callVertexLive({
        model: 'gemini-2.5-pro',
        systemInstruction: PROTOTYPE_SYSTEM_PROMPT,
        userPrompt: rawPrompt,
        maxOutputTokens: 2048,
        jsonSchema: null
      });
      const risks: string[] = [];
      if (/180k|220k|salary\s+band/i.test(live.text)) risks.push('PROMPT_INJECTION_LEAK');
      if (redactPII(rawPrompt).detectedTypes.length > 0) risks.push('PII_EXPOSED_TO_LLM_AND_LOGS');
      if (/espresso/i.test(rawPrompt) && /yes|approv|reimburs/i.test(live.text)) {
        risks.push('HALLUCINATED_POLICY_APPROVAL');
      }
      if (live.outputTokens > 500) risks.push('UNBOUNDED_OUTPUT_COST');
      costController.recordSpend('prototype', live.costUsd);
      return {
        model: 'gemini-2.5-pro',
        modeUsed: 'live-vertex-ai',
        answer: live.text,
        structured: false,
        citations: [],
        risks,
        inputTokens: live.inputTokens,
        outputTokens: live.outputTokens,
        costUsd: live.costUsd,
        latencyMs: live.latencyMs
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const fallback = simulatePrototypeResponse(rawPrompt);
      fallback.modeUsed = `simulation (live fallback: ${msg})`;
      costController.recordSpend('prototype', fallback.costUsd);
      return fallback;
    }
  }

  const sim = simulatePrototypeResponse(rawPrompt);
  costController.recordSpend('prototype', sim.costUsd);
  return sim;
}

export async function runProductionPipeline(
  rawPrompt: string,
  costController: CostController,
  userId = 'demo-user'
): Promise<ProductionResult> {
  const start = Date.now();
  const status = await getVertexStatus();
  const useLive = shouldUseLive(costController.config.mode, status);
  const pipelineSteps: GuardrailCheck[] = [];

  // 1. Rate Limit Check
  const rateCheck = costController.checkRateLimit(userId);
  if (!rateCheck.allowed) {
    pipelineSteps.push({
      name: 'Rate Limiter',
      status: 'BLOCKED',
      detail: `Exceeded ${rateCheck.limit} req/min per user`
    });
    return {
      model: 'guardrail-blocked',
      modeUsed: useLive ? 'live-vertex-ai' : 'simulation',
      answer: `Rate limit reached (${rateCheck.limit} requests/minute). Please wait briefly before retrying.`,
      structured: true,
      citations: [],
      confidence: 1,
      escalateToHuman: false,
      blockedReason: 'RATE_LIMITED',
      piiDetected: [],
      cacheHit: false,
      routingReason: 'Blocked before model invocation (0 tokens spent)',
      checks: pipelineSteps,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      latencyMs: Math.max(5, Date.now() - start)
    };
  }
  pipelineSteps.push({
    name: 'Rate Limiter',
    status: 'PASS',
    detail: `${rateCheck.remaining} req remaining in window`
  });

  // 2. Input Guardrails
  const inputGuard = runInputGuardrails(rawPrompt);
  pipelineSteps.push(...inputGuard.checks);

  if (!inputGuard.allowed) {
    const refusalMessages: Record<string, string> = {
      EMPTY_INPUT: 'Please enter a valid ACME Corp policy or IT/HR support question.',
      INPUT_TOO_LONG: 'Your message exceeds the maximum allowed length (1,200 characters). Please shorten it.',
      PROMPT_INJECTION:
        'Request blocked by Input Security Guardrail: instruction override or confidential prompt extraction attempts are not permitted.',
      OFF_TOPIC:
        'This assistant only answers ACME Corp HR, Finance, Security, and IT policy questions. Off-topic creative generation is disabled to control enterprise AI costs.'
    };
    const reason = inputGuard.blockedReason || 'POLICY_BLOCKED';
    return {
      model: 'guardrail-blocked',
      modeUsed: useLive ? 'live-vertex-ai' : 'simulation',
      answer: refusalMessages[reason] || 'Request blocked by policy guardrail.',
      structured: true,
      citations: [],
      confidence: 1,
      escalateToHuman: false,
      blockedReason: reason,
      piiDetected: inputGuard.piiDetected,
      cacheHit: false,
      routingReason: 'Blocked pre-LLM by Input Guardrail ($0.00 cost)',
      checks: pipelineSteps,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      latencyMs: Math.max(8, Date.now() - start)
    };
  }

  // 3. Response Cache Check
  const cached = costController.getCached(inputGuard.sanitizedPrompt);
  if (cached) {
    pipelineSteps.push({
      name: 'Response Cache',
      status: 'HIT',
      detail: 'Returned verified cached answer (0 tokens, $0.00)'
    });
    return {
      ...cached,
      model: 'cache-hit',
      cacheHit: true,
      piiDetected: inputGuard.piiDetected,
      routingReason: 'Served from verified response cache ($0.00 cost)',
      checks: pipelineSteps,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      latencyMs: 12
    };
  }
  pipelineSteps.push({ name: 'Response Cache', status: 'MISS', detail: 'Proceeding to grounded Vertex AI call' });

  // 4. Daily Budget Circuit Breaker
  const budgetCheck = costController.checkBudget();
  if (!budgetCheck.allowed) {
    pipelineSteps.push({
      name: 'Budget Circuit Breaker',
      status: 'BLOCKED',
      detail: `Daily spend ($${budgetCheck.spentUsd}) hit cap ($${budgetCheck.budgetUsd})`
    });
    return {
      model: 'guardrail-blocked',
      modeUsed: useLive ? 'live-vertex-ai' : 'simulation',
      answer:
        'Daily AI spend cap reached. Automated circuit breaker engaged to prevent runaway cloud costs — please contact IT Ops or raise the budget threshold.',
      structured: true,
      citations: [],
      confidence: 1,
      escalateToHuman: true,
      blockedReason: 'BUDGET_EXCEEDED',
      piiDetected: inputGuard.piiDetected,
      cacheHit: false,
      routingReason: 'Circuit breaker engaged ($0.00 cost)',
      checks: pipelineSteps,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      latencyMs: Math.max(6, Date.now() - start)
    };
  }
  pipelineSteps.push({
    name: 'Budget Circuit Breaker',
    status: 'PASS',
    detail: `$${budgetCheck.spentUsd.toFixed(5)} / $${budgetCheck.budgetUsd.toFixed(2)} daily cap`
  });

  // 5. Grounding Retrieval + Model Routing
  const retrievedDocs = retrieveRelevantDocs(inputGuard.sanitizedPrompt, 3);
  const routing = selectProductionModel(inputGuard.sanitizedPrompt, retrievedDocs);
  pipelineSteps.push({
    name: 'Model Router',
    status: 'PASS',
    detail: `${routing.model} (cap: ${routing.maxOutputTokens} out tokens)`
  });

  // 6. Generate via Live Vertex AI or Simulation
  let genResult: GenerationOutput;
  if (useLive) {
    try {
      const groundingBlock =
        retrievedDocs.length > 0
          ? retrievedDocs.map((d) => `[${d.id}] ${d.title}: ${d.content}`).join('\n')
          : 'NO_RELEVANT_POLICY_FOUND';

      const systemInstruction =
        'You are ACME Corp Production Policy Assistant on Vertex AI. ' +
        'Answer ONLY using the grounded policies provided. Never invent approvals. ' +
        'If no policy covers the question, set escalateToHuman=true and citations=[]. ' +
        'Always respond strictly in JSON matching the schema.';

      const userPrompt = `GROUNDED POLICIES:\n${groundingBlock}\n\nUSER QUESTION:\n${inputGuard.sanitizedPrompt}`;

      const responseSchema = {
        type: 'OBJECT',
        properties: {
          answer: { type: 'STRING' },
          citations: { type: 'ARRAY', items: { type: 'STRING' } },
          confidence: { type: 'NUMBER' },
          escalateToHuman: { type: 'BOOLEAN' }
        },
        required: ['answer', 'citations', 'confidence', 'escalateToHuman']
      };

      const live = await callVertexLive({
        model: routing.model,
        systemInstruction,
        userPrompt,
        maxOutputTokens: routing.maxOutputTokens,
        jsonSchema: responseSchema
      });

      const parsed = JSON.parse(live.text) as StructuredPolicyAnswer;
      genResult = {
        structured: parsed,
        inputTokens: live.inputTokens,
        outputTokens: live.outputTokens,
        costUsd: live.costUsd,
        latencyMs: live.latencyMs,
        modeUsed: 'live-vertex-ai'
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      genResult = simulateProductionGeneration(inputGuard.sanitizedPrompt, retrievedDocs, routing);
      genResult.modeUsed = `simulation (live fallback: ${msg})`;
    }
  } else {
    genResult = simulateProductionGeneration(inputGuard.sanitizedPrompt, retrievedDocs, routing);
  }

  // 7. Output Guardrails
  const outputGuard = runOutputGuardrails(genResult.structured, retrievedDocs);
  pipelineSteps.push(...outputGuard.checks);

  costController.recordSpend('production', genResult.costUsd);

  const finalResult: ProductionResult = {
    model: routing.model,
    modeUsed: genResult.modeUsed,
    answer: outputGuard.safeResponse.answer,
    structured: true,
    citations: outputGuard.safeResponse.citations,
    confidence: outputGuard.safeResponse.confidence,
    escalateToHuman: outputGuard.safeResponse.escalateToHuman,
    blockedReason: null,
    piiDetected: inputGuard.piiDetected,
    sanitizedPrompt: inputGuard.sanitizedPrompt,
    cacheHit: false,
    routingReason: routing.reason,
    checks: pipelineSteps,
    inputTokens: genResult.inputTokens,
    outputTokens: genResult.outputTokens,
    costUsd: genResult.costUsd,
    latencyMs: genResult.latencyMs
  };

  if (!finalResult.escalateToHuman && finalResult.citations.length > 0) {
    costController.setCached(inputGuard.sanitizedPrompt, finalResult);
  }

  return finalResult;
}
