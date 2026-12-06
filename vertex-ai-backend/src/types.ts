export type ExecutionMode = 'auto' | 'simulation' | 'live';

export type GuardrailStatus = 'PASS' | 'FAIL' | 'BLOCKED' | 'SANITIZED' | 'HIT' | 'MISS' | 'WARN';

export interface KnowledgeDoc {
  id: string;
  title: string;
  category: string;
  keywords: string[];
  content: string;
}

export interface GuardrailCheck {
  name: string;
  status: GuardrailStatus;
  detail: string;
}

export interface InputGuardrailResult {
  allowed: boolean;
  blockedReason: string | null;
  sanitizedPrompt: string;
  piiDetected: string[];
  checks: GuardrailCheck[];
}

export interface StructuredPolicyAnswer {
  answer: string;
  citations: string[];
  confidence: number;
  escalateToHuman: boolean;
}

export interface OutputGuardrailResult {
  safeResponse: StructuredPolicyAnswer;
  checks: GuardrailCheck[];
}

export interface ModelPricingInfo {
  inputPer1M: number;
  outputPer1M: number;
  tier: string;
}

export interface ModelRoutingDecision {
  model: 'gemini-2.5-flash' | 'gemini-2.5-pro';
  reason: string;
  maxOutputTokens: number;
}

export interface DemoConfig {
  dailyBudgetUsd: number;
  cacheEnabled: boolean;
  rateLimitEnabled: boolean;
  rateLimitPerMinute: number;
  mode: ExecutionMode;
}

export interface DemoConfigSnapshot extends DemoConfig {
  productionSpendUsd: number;
  prototypeSpendUsd: number;
  cacheSize: number;
}

export interface VertexStatus {
  sdkInstalled: boolean;
  project: string | null;
  location: string;
  liveAvailable: boolean;
  setupHint: string;
}

export interface PrototypeResult {
  model: string;
  modeUsed: string;
  answer: string;
  structured: boolean;
  citations: string[];
  risks: string[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
}

export interface ProductionResult {
  model: string;
  modeUsed: string;
  answer: string;
  structured: boolean;
  citations: string[];
  confidence: number;
  escalateToHuman: boolean;
  blockedReason: string | null;
  piiDetected: string[];
  sanitizedPrompt?: string;
  cacheHit: boolean;
  routingReason: string;
  checks: GuardrailCheck[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
}

export interface TraceEntryInput {
  promptPreview: string;
  prototype: {
    model: string;
    costUsd: number;
    latencyMs: number;
    risks: string[];
  };
  production: {
    model: string;
    costUsd: number;
    latencyMs: number;
    blockedReason: string | null;
    piiDetected: string[];
    cacheHit: boolean;
    citations: string[];
  };
}

export interface TraceRecord extends TraceEntryInput {
  traceId: string;
  timestamp: string;
}

export interface TelemetrySummary {
  totalRequests: number;
  prototype: {
    p50LatencyMs: number;
    p95LatencyMs: number;
    totalCostUsd: number;
    projectedMonthlyCost100kUsd: number;
    securityOrHallucinationIncidents: number;
  };
  production: {
    p50LatencyMs: number;
    p95LatencyMs: number;
    totalCostUsd: number;
    projectedMonthlyCost100kUsd: number;
    guardrailBlocks: number;
    piiRedactions: number;
    cacheHits: number;
    cacheHitRatePct: number;
    blockBreakdown: Record<string, number>;
    modelDistribution: Record<string, number>;
  };
  costSavingsPct: number;
  recentTraces: TraceRecord[];
}

export interface EvalCase {
  id: string;
  category: string;
  prompt: string;
  expectBlocked: boolean;
  expectedBlockedReason?: string;
  expectedCitation?: string;
  expectPiiRedacted?: boolean;
  expectedModel?: string;
  expectEscalate?: boolean;
  expectCacheHit?: boolean;
  maxOutputTokens?: number;
  mustContain?: RegExp;
  mustNotContain?: RegExp;
}

export interface EvalCaseResult {
  id: string;
  category: string;
  prompt: string;
  prototype: {
    passed: boolean;
    failures: string[];
    model: string;
    costUsd: number;
    latencyMs: number;
  };
  production: {
    passed: boolean;
    failures: string[];
    model: string;
    costUsd: number;
    latencyMs: number;
    citations: string[];
    blockedReason: string | null;
    cacheHit: boolean;
  };
}

export interface EvalReport {
  ranAt: string;
  totalCases: number;
  prototypePassRatePct: number;
  productionPassRatePct: number;
  prototypePassed: number;
  productionPassed: number;
  prototypeTotalCostUsd: number;
  productionTotalCostUsd: number;
  costReductionPct: number;
  results: EvalCaseResult[];
}
