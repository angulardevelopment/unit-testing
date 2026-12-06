# Vertex AI Production Readiness Backend (Node.js + TypeScript)

Standalone TypeScript backend for the **"From AI Prototype to Daily Use with Gemini on Vertex AI"** demo.
Works with the Angular dashboard in `../unit-testing` (runs on `http://localhost:3001`).

## Architecture

- `src/types.ts` — Shared TypeScript domain interfaces
- `src/knowledge-base.ts` — Grounded ACME Corp policy documents (`POL-001`–`POL-005`) & word-boundary retriever
- `src/guardrails.ts` — Prompt injection shield, DLP PII redaction, domain scope filter, JSON schema & citation checks
- `src/cost-control.ts` — Model router (`gemini-2.5-flash` vs `gemini-2.5-pro`), response cache, rate limiter, daily budget circuit breaker
- `src/vertex-client.ts` — Dual-mode Gemini on Vertex AI client (`@google/genai` live mode + offline simulation mode)
- `src/telemetry.ts` — Latency percentiles (p50/p95), cost projections, guardrail counters, redacted traces
- `src/evaluator.ts` — 8-case Golden Dataset Evaluation Suite (Prototype vs Production)
- `src/server.ts` — HTTP REST API server (`:3001`)
- `src/eval.test.ts` — Automated CI/CD tests (`npm test`)

## Quick Start

```powershell
cd c:\demoapps\angulardevelopment\vertex-ai-backend

# Run directly with Node 24 native TypeScript support:
npm start

# Run automated eval & guardrail tests:
npm test

# Optional: compile with tsc (after npm install):
npm run build
npm run start:dist
```

## Enable Live Gemini on Vertex AI

```powershell
npm install @google/genai
gcloud auth application-default login
$env:GOOGLE_CLOUD_PROJECT="your-gcp-project-id"
$env:GOOGLE_CLOUD_LOCATION="us-central1"
npm start
```
