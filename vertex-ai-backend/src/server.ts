import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { DemoConfig, ExecutionMode } from './types.ts';
import { KNOWLEDGE_BASE } from './knowledge-base.ts';
import { CostController, MODEL_PRICING } from './cost-control.ts';
import { TelemetryStore } from './telemetry.ts';
import { getVertexStatus, runProductionPipeline, runPrototypePipeline } from './vertex-client.ts';
import { runGoldenEvalSuite } from './evaluator.ts';

const PORT = Number(process.env.PORT || 3001);
const costController = new CostController();
const telemetry = new TelemetryStore();

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(body);
}

function readJsonBody<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk: Buffer | string) => {
      raw += chunk.toString();
      if (raw.length > 1_000_000) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({} as T);
      try {
        resolve(JSON.parse(raw) as T);
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    return res.end();
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  try {
    if (req.method === 'GET' && url.pathname === '/api/health') {
      const vertex = await getVertexStatus();
      return sendJson(res, 200, {
        status: 'ok',
        vertex,
        config: costController.getConfig(),
        pricing: MODEL_PRICING,
        knowledgeBase: KNOWLEDGE_BASE
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/chat/compare') {
      const body = await readJsonBody<{ prompt?: string; userId?: string }>(req);
      const prompt = String(body.prompt || '');
      const userId = String(body.userId || 'demo-user');

      const [prototype, production] = await Promise.all([
        runPrototypePipeline(prompt, costController),
        runProductionPipeline(prompt, costController, userId)
      ]);

      const trace = telemetry.recordTrace({
        promptPreview: (production.sanitizedPrompt || prompt).slice(0, 90),
        prototype: {
          model: prototype.model,
          costUsd: prototype.costUsd,
          latencyMs: prototype.latencyMs,
          risks: prototype.risks
        },
        production: {
          model: production.model,
          costUsd: production.costUsd,
          latencyMs: production.latencyMs,
          blockedReason: production.blockedReason,
          piiDetected: production.piiDetected,
          cacheHit: production.cacheHit,
          citations: production.citations
        }
      });

      const costSavedPct =
        prototype.costUsd > 0
          ? Math.round(((prototype.costUsd - production.costUsd) / prototype.costUsd) * 100)
          : 0;

      return sendJson(res, 200, {
        traceId: trace.traceId,
        timestamp: trace.timestamp,
        costSavedPct,
        prototype,
        production,
        config: costController.getConfig()
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/eval/run') {
      const body = await readJsonBody<{ mode?: ExecutionMode }>(req);
      const mode: ExecutionMode = body.mode || costController.config.mode;
      const report = await runGoldenEvalSuite(mode);
      return sendJson(res, 200, report);
    }

    if (req.method === 'GET' && url.pathname === '/api/telemetry') {
      return sendJson(res, 200, {
        summary: telemetry.getSummary(),
        config: costController.getConfig()
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/config') {
      const body = await readJsonBody<Partial<DemoConfig>>(req);
      const updated = costController.updateConfig(body);
      return sendJson(res, 200, { config: updated });
    }

    if (req.method === 'POST' && url.pathname === '/api/reset') {
      costController.reset();
      telemetry.reset();
      return sendJson(res, 200, { ok: true, config: costController.getConfig() });
    }

    return sendJson(res, 404, { error: `Route not found: ${req.method} ${url.pathname}` });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    return sendJson(res, 500, { error: message });
  }
});

server.listen(PORT, () => {
  console.log(`\n[Vertex AI TypeScript Backend] Listening on http://localhost:${PORT}`);
  console.log('Endpoints: GET /api/health, POST /api/chat/compare, POST /api/eval/run, GET /api/telemetry');
});
