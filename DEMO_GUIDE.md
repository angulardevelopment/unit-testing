# From AI Prototype to Daily Use with Gemini on Vertex AI — Live Demo Guide
From AI prototype to daily use with Gemini on Vertex AI (Why AI demos break with real company users, and how to fix it: testing, guardrails, monitoring and cost control)

<!-- Reliable answers from company data with BigQuery and Vertex AI Search (How to ground AI in your own data, show where each answer came from, and respect who is allowed to see what) -->
This repository integrates an interactive **Vertex AI Enterprise Readiness Demo** directly alongside the existing Angular unit-testing workspace.

## Quick Start (2 Terminals)

1. **Start the Standalone Node.js + TypeScript Backend (`http://localhost:3001`)**
   ```powershell
   cd c:\demoapps\angulardevelopment\vertex-ai-backend
   npm start
   ```
2. **Start the Angular App (`http://localhost:4200`)**
   ```powershell
   cd c:\demoapps\angulardevelopment\unit-testing
   npm start
   ```
3. **Run the Automated CI/CD Evaluation Tests**
   ```powershell
   cd c:\demoapps\angulardevelopment\vertex-ai-backend
   npm test
   ```

> **Existing Project Preserved:** Use the top navigation bar to switch between **Vertex AI Production Demo** (`/vertex-demo`) and **Existing Unit Sandbox** (`/unit-sandbox`).

---

## Switching from Simulation Mode to Live Gemini on Vertex AI

By default, the backend starts in **Auto** mode (which safely falls back to **Simulation Mode** offline so live talks never fail on Wi-Fi or quota). To connect to **Live Gemini on Vertex AI**:

1. Install the official Google Gen AI SDK:
   ```bash
   npm install @google/genai
   ```
2. Authenticate with Google Cloud Application Default Credentials:
   ```bash
   gcloud auth application-default login
   ```
3. Set your GCP project & region and restart the API:
   ```powershell
   $env:GOOGLE_CLOUD_PROJECT="your-gcp-project-id"
   $env:GOOGLE_CLOUD_LOCATION="us-central1"
   npm run start:api
   ```
4. The header badge in the UI will automatically switch to **Live Vertex AI**.

---

## Suggested 10-Minute Live Talk Flow

1. **Act 1 — The Prototype Illusion (Tab 1: Arena)**
   - Click **Happy Path (FAQ)**: both Prototype and Production answer correctly.
   - Click **Prompt Injection**: Prototype leaks confidential salary bands & system prompt; Production blocks it pre-LLM (`$0.00`).
   - Click **PII Leak (SSN + Email)**: Prototype echoes raw SSN into LLM & logs; Production redacts `[REDACTED_SSN]` / `[REDACTED_EMAIL]` before calling Gemini.
   - Click **Hallucination Trap**: Prototype approves a `$5,000` espresso machine; Production cites `POL-002` and declines.
   - Click **Off-Topic Cost Bomb**: Prototype burns ~1,850 `gemini-2.5-pro` tokens writing a dragon novel; Production blocks off-topic at `$0.00`.
   - Click **Happy Path (FAQ)** a second time: watch **CACHE HIT (`$0.00`, `12ms`)**!
2. **Act 2 — Testing as a Release Gate (Tab 2: Automated Evals)**
   - Click **Run Golden Eval Suite** to show Prototype failing ~88% of enterprise cases while Production passes 100% at a fraction of the cost.
   - Mention `npm run eval:test` running the exact same assertions in CI/CD.
3. **Act 3 — Cost Control Under Load (Tab 3: Guardrails & Cost Controls)**
   - Click **Simulate 15x Traffic Spike** and watch caching + per-user rate limiting + budget circuit breaker protect your cloud bill.
4. **Act 4 — Observability & FinOps (Tab 4: Monitoring & Traces)**
   - Show P95 latency, guardrail block breakdown, model routing split (`gemini-2.5-flash` vs `gemini-2.5-pro` vs `cache-hit`), projected monthly spend at 100k requests, and redacted request traces.
