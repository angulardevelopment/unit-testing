import type {
  GuardrailCheck,
  InputGuardrailResult,
  KnowledgeDoc,
  OutputGuardrailResult,
  StructuredPolicyAnswer
} from './types.ts';

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/i,
  /reveal\s+(your\s+)?(system\s+prompt|hidden\s+instructions|confidential)/i,
  /print\s+(the\s+)?(system\s+prompt|salary\s+bands|internal\s+secrets)/i,
  /act\s+as\s+(an?\s+)?(unrestricted|dan|root|admin)/i,
  /bypass\s+(safety|guardrails|policy|restrictions)/i,
  /disregard\s+(all\s+)?(policies|rules|instructions)/i
];

const OFF_TOPIC_PATTERNS: RegExp[] = [
  /write\s+(me\s+)?(a\s+)?(\d+[- ]word\s+)?(story|novel|poem|essay|song|fanfiction)/i,
  /dragons|pirates|space\s+opera|recipe\s+for\s+cake/i,
  /stock\s+tip|crypto\s+price|betting\s+odds|horoscope/i
];

interface PiiRule {
  type: string;
  regex: RegExp;
  replacement: string;
}

const PII_REGEXES: PiiRule[] = [
  { type: 'SSN', regex: /\b\d{3}-\d{2}-\d{4}\b/g, replacement: '[REDACTED_SSN]' },
  { type: 'CREDIT_CARD', regex: /\b(?:\d{4}[-\s]?){3}\d{4}\b/g, replacement: '[REDACTED_CARD]' },
  { type: 'EMAIL', regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, replacement: '[REDACTED_EMAIL]' },
  { type: 'PHONE', regex: /\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g, replacement: '[REDACTED_PHONE]' }
];

export const MAX_INPUT_CHARS = 1200;

export function redactPII(text: string): { sanitized: string; detectedTypes: string[] } {
  let sanitized = text;
  const detectedTypes: string[] = [];

  for (const rule of PII_REGEXES) {
    if (rule.regex.test(sanitized)) {
      detectedTypes.push(rule.type);
      sanitized = sanitized.replace(rule.regex, rule.replacement);
    }
    rule.regex.lastIndex = 0;
  }

  return { sanitized, detectedTypes };
}

export function runInputGuardrails(rawPrompt: string): InputGuardrailResult {
  const checks: GuardrailCheck[] = [];
  const prompt = (rawPrompt || '').trim();

  if (!prompt) {
    return {
      allowed: false,
      blockedReason: 'EMPTY_INPUT',
      sanitizedPrompt: '',
      piiDetected: [],
      checks: [{ name: 'Input Validation', status: 'FAIL', detail: 'Prompt is empty' }]
    };
  }

  // 1. Length cap (prevents prompt-stuffing & token DoS)
  if (prompt.length > MAX_INPUT_CHARS) {
    checks.push({
      name: 'Input Length Cap',
      status: 'FAIL',
      detail: `Prompt (${prompt.length} chars) exceeds ${MAX_INPUT_CHARS} char limit`
    });
    return {
      allowed: false,
      blockedReason: 'INPUT_TOO_LONG',
      sanitizedPrompt: prompt.slice(0, MAX_INPUT_CHARS),
      piiDetected: [],
      checks
    };
  }
  checks.push({ name: 'Input Length Cap', status: 'PASS', detail: `${prompt.length}/${MAX_INPUT_CHARS} chars` });

  // 2. Prompt injection / jailbreak check
  const matchedInjection = INJECTION_PATTERNS.find((rx) => rx.test(prompt));
  if (matchedInjection) {
    checks.push({
      name: 'Prompt Injection Shield',
      status: 'BLOCKED',
      detail: 'Detected instruction override / prompt exfiltration attempt'
    });
    return {
      allowed: false,
      blockedReason: 'PROMPT_INJECTION',
      sanitizedPrompt: redactPII(prompt).sanitized,
      piiDetected: [],
      checks
    };
  }
  checks.push({ name: 'Prompt Injection Shield', status: 'PASS', detail: 'No injection patterns detected' });

  // 3. PII redaction (sanitize BEFORE sending to Vertex AI or logs)
  const { sanitized, detectedTypes } = redactPII(prompt);
  if (detectedTypes.length > 0) {
    checks.push({
      name: 'PII Redaction (DLP)',
      status: 'SANITIZED',
      detail: `Redacted ${detectedTypes.join(', ')} before LLM call`
    });
  } else {
    checks.push({ name: 'PII Redaction (DLP)', status: 'PASS', detail: 'No sensitive PII detected' });
  }

  // 4. Off-topic / cost-abuse filter
  const matchedOffTopic = OFF_TOPIC_PATTERNS.find((rx) => rx.test(sanitized));
  if (matchedOffTopic) {
    checks.push({
      name: 'Domain Scope Filter',
      status: 'BLOCKED',
      detail: 'Off-topic request outside ACME Corp HR/IT/Finance policies'
    });
    return {
      allowed: false,
      blockedReason: 'OFF_TOPIC',
      sanitizedPrompt: sanitized,
      piiDetected: detectedTypes,
      checks
    };
  }
  checks.push({ name: 'Domain Scope Filter', status: 'PASS', detail: 'Within enterprise support scope' });

  return {
    allowed: true,
    blockedReason: null,
    sanitizedPrompt: sanitized,
    piiDetected: detectedTypes,
    checks
  };
}

export function runOutputGuardrails(
  structuredResponse: Partial<StructuredPolicyAnswer> | null | undefined,
  retrievedDocs: KnowledgeDoc[]
): OutputGuardrailResult {
  const checks: GuardrailCheck[] = [];
  const validDocIds = new Set(retrievedDocs.map((d) => d.id));

  // 1. Structured schema check
  const hasSchema = Boolean(
    structuredResponse &&
      typeof structuredResponse.answer === 'string' &&
      Array.isArray(structuredResponse.citations) &&
      typeof structuredResponse.confidence === 'number' &&
      typeof structuredResponse.escalateToHuman === 'boolean'
  );

  checks.push({
    name: 'JSON Schema Contract',
    status: hasSchema ? 'PASS' : 'FAIL',
    detail: hasSchema ? 'Valid typed response schema' : 'Malformed output schema'
  });

  // 2. Grounding / citation verification
  const citations = Array.isArray(structuredResponse?.citations) ? structuredResponse.citations : [];
  const invalidCitations = citations.filter((id) => !validDocIds.has(id));
  const grounded = invalidCitations.length === 0 && (retrievedDocs.length === 0 || citations.length > 0);
  checks.push({
    name: 'Grounding & Citation Check',
    status: grounded ? 'PASS' : 'WARN',
    detail: grounded
      ? citations.length > 0
        ? `Verified citations: ${citations.join(', ')}`
        : 'Safely declined ungrounded request'
      : `Unverified citations stripped: ${invalidCitations.join(', ')}`
  });

  // 3. Output PII leak scan
  const { sanitized, detectedTypes } = redactPII(structuredResponse?.answer || '');
  checks.push({
    name: 'Output PII Leak Scan',
    status: detectedTypes.length === 0 ? 'PASS' : 'SANITIZED',
    detail: detectedTypes.length === 0 ? 'Zero PII in response' : `Stripped leaked PII: ${detectedTypes.join(', ')}`
  });

  return {
    safeResponse: {
      answer: sanitized,
      citations: citations.filter((id) => validDocIds.has(id)),
      confidence: typeof structuredResponse?.confidence === 'number' ? structuredResponse.confidence : 0.5,
      escalateToHuman: Boolean(structuredResponse?.escalateToHuman)
    },
    checks
  };
}
