import crypto from 'node:crypto';
import type { TelemetrySummary, TraceEntryInput, TraceRecord } from './types.ts';

/**
 * Structured Observability & Telemetry Store.
 * Mirrors what you export to Cloud Logging / Cloud Monitoring / OpenTelemetry in GCP.
 */
export class TelemetryStore {
  private traces: TraceRecord[] = [];
  private readonly maxTraces = 100;

  recordTrace(entry: TraceEntryInput): TraceRecord {
    const trace: TraceRecord = {
      traceId: crypto.randomBytes(6).toString('hex'),
      timestamp: new Date().toISOString(),
      ...entry
    };
    this.traces.unshift(trace);
    if (this.traces.length > this.maxTraces) {
      this.traces.length = this.maxTraces;
    }
    return trace;
  }

  private percentile(values: number[], p: number): number {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
    return Math.round(sorted[idx]);
  }

  getSummary(): TelemetrySummary {
    const totalRequests = this.traces.length;
    const protoLatencies = this.traces.map((t) => t.prototype.latencyMs);
    const prodLatencies = this.traces.map((t) => t.production.latencyMs);

    const totalPrototypeCostUsd = this.traces.reduce((s, t) => s + t.prototype.costUsd, 0);
    const totalProductionCostUsd = this.traces.reduce((s, t) => s + t.production.costUsd, 0);
    const costSavingsPct =
      totalPrototypeCostUsd > 0
        ? Math.round(((totalPrototypeCostUsd - totalProductionCostUsd) / totalPrototypeCostUsd) * 100)
        : 0;

    const guardrailBlocks = this.traces.filter((t) => t.production.blockedReason !== null).length;
    const piiRedactions = this.traces.filter((t) => t.production.piiDetected.length > 0).length;
    const cacheHits = this.traces.filter((t) => t.production.cacheHit).length;
    const prototypeIncidents = this.traces.filter((t) => t.prototype.risks.length > 0).length;

    const blockBreakdown: Record<string, number> = {};
    const modelDistribution: Record<string, number> = {};

    for (const t of this.traces) {
      if (t.production.blockedReason) {
        blockBreakdown[t.production.blockedReason] = (blockBreakdown[t.production.blockedReason] || 0) + 1;
      }
      const m = t.production.model;
      modelDistribution[m] = (modelDistribution[m] || 0) + 1;
    }

    return {
      totalRequests,
      prototype: {
        p50LatencyMs: this.percentile(protoLatencies, 50),
        p95LatencyMs: this.percentile(protoLatencies, 95),
        totalCostUsd: Number(totalPrototypeCostUsd.toFixed(6)),
        projectedMonthlyCost100kUsd:
          totalRequests > 0 ? Number(((totalPrototypeCostUsd / totalRequests) * 100_000).toFixed(2)) : 0,
        securityOrHallucinationIncidents: prototypeIncidents
      },
      production: {
        p50LatencyMs: this.percentile(prodLatencies, 50),
        p95LatencyMs: this.percentile(prodLatencies, 95),
        totalCostUsd: Number(totalProductionCostUsd.toFixed(6)),
        projectedMonthlyCost100kUsd:
          totalRequests > 0 ? Number(((totalProductionCostUsd / totalRequests) * 100_000).toFixed(2)) : 0,
        guardrailBlocks,
        piiRedactions,
        cacheHits,
        cacheHitRatePct: totalRequests > 0 ? Math.round((cacheHits / totalRequests) * 100) : 0,
        blockBreakdown,
        modelDistribution
      },
      costSavingsPct,
      recentTraces: this.traces.slice(0, 30)
    };
  }

  reset(): void {
    this.traces = [];
  }
}
