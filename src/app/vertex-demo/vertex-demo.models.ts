export interface GuardrailCheck {
  name: string;
  status: 'PASS' | 'FAIL' | 'BLOCKED' | 'SANITIZED' | 'HIT' | 'MISS' | 'WARN';
  detail: string;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  category: string;
  content: string;
}

export interface VertexStatus {
  sdkInstalled: boolean;
  project: string | null;
  location: string;
  liveAvailable: boolean;
  setupHint: string;
}

export interface DemoConfig {
  dailyBudgetUsd: number;
  cacheEnabled: boolean;
  rateLimitEnabled: boolean;
  rateLimitPerMinute: number;
  mode: 'auto' | 'simulation' | 'live';
  productionSpendUsd: number;
  prototypeSpendUsd: number;
  cacheSize: number;
}

export interface HealthResponse {
  status: string;
  vertex: VertexStatus;
  config: DemoConfig;
  knowledgeBase: KnowledgeDoc[];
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

export interface CompareResponse {
  traceId: string;
  timestamp: string;
  costSavedPct: number;
  prototype: PrototypeResult;
  production: ProductionResult;
  config: DemoConfig;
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

export interface TraceRecord {
  traceId: string;
  timestamp: string;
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

export interface TelemetryResponse {
  summary: TelemetrySummary;
  config: DemoConfig;
}
