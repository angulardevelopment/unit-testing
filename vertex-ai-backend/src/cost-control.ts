import type {
  DemoConfig,
  DemoConfigSnapshot,
  ExecutionMode,
  KnowledgeDoc,
  ModelPricingInfo,
  ModelRoutingDecision,
  ProductionResult
} from './types.ts';

export const MODEL_PRICING: Record<string, ModelPricingInfo> = {
  'gemini-2.5-pro': {
    inputPer1M: 1.25,
    outputPer1M: 10.0,
    tier: 'Pro (Reasoning)'
  },
  'gemini-2.5-flash': {
    inputPer1M: 0.15,
    outputPer1M: 0.6,
    tier: 'Flash (Fast & Cost-Efficient)'
  },
  'cache-hit': {
    inputPer1M: 0,
    outputPer1M: 0,
    tier: 'Semantic Cache (0 tokens)'
  },
  'guardrail-blocked': {
    inputPer1M: 0,
    outputPer1M: 0,
    tier: 'Blocked Pre-LLM (0 tokens)'
  }
};

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function calculateCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  const pricing = MODEL_PRICING[model] || MODEL_PRICING['gemini-2.5-flash'];
  const inputCost = (inputTokens / 1_000_000) * pricing.inputPer1M;
  const outputCost = (outputTokens / 1_000_000) * pricing.outputPer1M;
  return Number((inputCost + outputCost).toFixed(6));
}

/**
 * Routes simple FAQ queries to Gemini 2.5 Flash (~8-16x cheaper)
 * and reserves Gemini 2.5 Pro for complex multi-policy reasoning.
 */
export function selectProductionModel(sanitizedPrompt: string, retrievedDocs: KnowledgeDoc[]): ModelRoutingDecision {
  const lower = sanitizedPrompt.toLowerCase();
  const isComplex =
    retrievedDocs.length >= 2 ||
    /compare|combine|exception|multi|both|conflict|policy.*and.*policy|analyze/i.test(lower) ||
    sanitizedPrompt.length > 180;

  if (isComplex) {
    return {
      model: 'gemini-2.5-pro',
      reason: 'Multi-policy or complex reasoning query → routed to Gemini 2.5 Pro',
      maxOutputTokens: 450
    };
  }

  return {
    model: 'gemini-2.5-flash',
    reason: 'Standard policy lookup → routed to Gemini 2.5 Flash (~10x cheaper)',
    maxOutputTokens: 250
  };
}

interface CacheEntry {
  value: ProductionResult;
  createdAt: number;
}

export class CostController {
  config: DemoConfig;
  private cache: Map<string, CacheEntry>;
  private rateWindow: Map<string, number[]>;
  private productionSpendUsd: number;
  private prototypeSpendUsd: number;

  constructor() {
    this.config = {
      dailyBudgetUsd: 0.05,
      cacheEnabled: true,
      rateLimitEnabled: true,
      rateLimitPerMinute: 12,
      mode: 'auto'
    };
    this.cache = new Map();
    this.rateWindow = new Map();
    this.productionSpendUsd = 0;
    this.prototypeSpendUsd = 0;
  }

  updateConfig(partial: Partial<DemoConfig>): DemoConfigSnapshot {
    if (typeof partial.dailyBudgetUsd === 'number' && partial.dailyBudgetUsd >= 0) {
      this.config.dailyBudgetUsd = partial.dailyBudgetUsd;
    }
    if (typeof partial.cacheEnabled === 'boolean') {
      this.config.cacheEnabled = partial.cacheEnabled;
    }
    if (typeof partial.rateLimitEnabled === 'boolean') {
      this.config.rateLimitEnabled = partial.rateLimitEnabled;
    }
    if (typeof partial.rateLimitPerMinute === 'number' && partial.rateLimitPerMinute >= 1) {
      this.config.rateLimitPerMinute = partial.rateLimitPerMinute;
    }
    const validModes: ExecutionMode[] = ['auto', 'simulation', 'live'];
    if (partial.mode && validModes.includes(partial.mode)) {
      this.config.mode = partial.mode;
    }
    return this.getConfig();
  }

  getConfig(): DemoConfigSnapshot {
    return {
      ...this.config,
      productionSpendUsd: Number(this.productionSpendUsd.toFixed(6)),
      prototypeSpendUsd: Number(this.prototypeSpendUsd.toFixed(6)),
      cacheSize: this.cache.size
    };
  }

  normalizeCacheKey(prompt: string): string {
    return prompt
      .toLowerCase()
      .replace(/[^\w\s]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  checkRateLimit(userId = 'demo-user'): { allowed: boolean; remaining: number; limit: number } {
    if (!this.config.rateLimitEnabled) {
      return { allowed: true, remaining: 999, limit: this.config.rateLimitPerMinute };
    }
    const now = Date.now();
    const oneMinuteAgo = now - 60_000;
    const timestamps = (this.rateWindow.get(userId) || []).filter((ts) => ts > oneMinuteAgo);
    if (timestamps.length >= this.config.rateLimitPerMinute) {
      this.rateWindow.set(userId, timestamps);
      return { allowed: false, remaining: 0, limit: this.config.rateLimitPerMinute };
    }
    timestamps.push(now);
    this.rateWindow.set(userId, timestamps);
    return {
      allowed: true,
      remaining: this.config.rateLimitPerMinute - timestamps.length,
      limit: this.config.rateLimitPerMinute
    };
  }

  checkBudget(): { allowed: boolean; spentUsd: number; budgetUsd: number } {
    const spentUsd = Number(this.productionSpendUsd.toFixed(6));
    return {
      allowed: this.productionSpendUsd < this.config.dailyBudgetUsd,
      spentUsd,
      budgetUsd: this.config.dailyBudgetUsd
    };
  }

  getCached(prompt: string): ProductionResult | null {
    if (!this.config.cacheEnabled) return null;
    const key = this.normalizeCacheKey(prompt);
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.createdAt > 10 * 60_000) {
      this.cache.delete(key);
      return null;
    }
    return entry.value;
  }

  setCached(prompt: string, value: ProductionResult): void {
    if (!this.config.cacheEnabled) return;
    const key = this.normalizeCacheKey(prompt);
    this.cache.set(key, { value, createdAt: Date.now() });
  }

  recordSpend(pipeline: 'prototype' | 'production', costUsd: number): void {
    if (pipeline === 'production') {
      this.productionSpendUsd += costUsd;
    } else {
      this.prototypeSpendUsd += costUsd;
    }
  }

  reset(): void {
    this.cache.clear();
    this.rateWindow.clear();
    this.productionSpendUsd = 0;
    this.prototypeSpendUsd = 0;
  }
}
