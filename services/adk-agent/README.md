# GridAtlas Google ADK Multi-Agent Backend

FastAPI + **Google Agent Development Kit (ADK)** multi-agent site due-diligence microservice designed for **Google Cloud Run**, integrating directly with GridAtlas's deterministic MCDA scoring API and live geospatial/climate telemetry without duplicating scoring logic or exposing API keys to the browser.

## 1. Architecture Overview

```
React UI (Vercel) ──POST /api/adk/investigate──▶ Vercel Server Proxy (api/adk/investigate.ts)
                                                         │ injects X-API-Key (server-side)
                                                         ▼
                                           FastAPI on Cloud Run (services/adk-agent)
                                                         │
        ┌────────────────────────────────────────────────┴────────────────────────────────────────────────┐
        ▼                                                                                                 ▼
GridAtlas REST API (GET /api/v1/sites/{id}, /sources, /layers)                       ADK SequentialAgent Pipeline
  └─ Authoritative deterministic MCDA & hard-stop blockers                             1. ParallelAgent:
                                                                                          ├─ WaterAgent (Aqueduct + Open-Meteo)
                                                                                          ├─ EnvironmentalAgent (OSM Overpass + optional GEE)
                                                                                          ├─ LegalAgent (Statutory Corpus vs Assumptions)
                                                                                          └─ CommunityAgent (OSM Receptors + Setbacks)
                                                                                       2. AuditorAgent (Contradictions, Unsupported, Gaps)
                                                                                       3. ReportSynthesizerAgent
                                                                                       4. Deterministic DecisionGate (Non-overridable)
```

### Key Design Guarantees
- **Zero MCDA duplication**: Queries GridAtlas `GET /api/v1/sites/{id}` passing active UI weights (`wEnv`, `wLegal`, `wGeo`, `wComm`) and constraints (`requiredMw`, `coolingStrategy`, `strictFloodExclusion`).
- **Non-overridable Decision Gate**: `app/services/decision_gate.py` locks disqualified sites or sites with hard-stop blockers to `Do Not Advance` regardless of AI narrative optimism.
- **No fabricated data**: Missing `GEMINI_API_KEY` returns HTTP `503` (`gemini_not_configured`); unconfigured Google Earth Engine returns `status: "not_configured"`; unreachable Overpass/Open-Meteo endpoints explicitly report timeout/unavailable errors.
- **MCP Decision**: Uses native async Python ADK tool functions instead of child MCP server processes inside stateless Cloud Run containers to minimize cold starts, IPC overhead, and IAM complexity.

---

## 2. Environment Variables

### Cloud Run / ADK Backend (`services/adk-agent/.env`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `ENVIRONMENT` | Yes | `development` | `development` or `production` (`production` fails closed if `ADK_API_KEY` is unset and disallows `*` CORS). |
| `GEMINI_API_KEY` | Yes (for AI runs) | `""` | Google AI Studio / Gemini API key used by ADK `LlmAgent`s. Returns `503` if unset. |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Gemini model ID passed to ADK `Gemini(...)`. |
| `GRIDATLAS_API_URL` | Yes | `http://127.0.0.1:4000` | Base URL of the deployed GridAtlas API (e.g. `https://datacenter-locator-svt9.vercel.app`). |
| `ADK_API_KEY` | Prod: Yes | `dev-adk-local-key` | Shared secret checked in constant time (`hmac.compare_digest`) via `X-API-Key`. |
| `CORS_ORIGINS` | Yes | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed origins (set to your Vercel production origin in Cloud Run). |
| `RATE_LIMIT_PER_MINUTE` | No | `20` | `slowapi` sliding per-minute rate limit per client IP (`X-Forwarded-For` aware). |
| `HTTP_TIMEOUT_SECONDS` | No | `10.0` | Timeout for GridAtlas and Open-Meteo HTTP calls. |
| `OVERPASS_TIMEOUT_SECONDS` | No | `8.0` | Timeout for OpenStreetMap Overpass queries. |
| `INVESTIGATION_TIMEOUT_SECONDS` | No | `60.0` | End-to-end ceiling for ADK `Runner` execution. |
| `GEE_PROJECT` | No | `""` | Optional Google Cloud project ID for Google Earth Engine (`earthengine-api`). |
| `GOOGLE_APPLICATION_CREDENTIALS` | No | `""` | Optional path to GEE service-account JSON key file. |
| `TRUST_PROXY_HEADERS` | No | `true` | Honors `X-Forwarded-For` leftmost IP behind Cloud Run / reverse proxies. |

### Vercel Proxy (`api/adk/investigate.ts`)
Configure these in **Vercel Project Settings -> Environment Variables** (Server-only; never `VITE_*`):
- `ADK_BACKEND_URL`: Public HTTPS URL of your Cloud Run service (e.g., `https://gridatlas-adk-xxxx-uc.a.run.app`).
- `ADK_API_KEY`: Exact same secret stored in Cloud Run `ADK_API_KEY`.

---

## 3. Windows Installation & Local Testing

Run inside PowerShell from `e:\hack2skill\datacenter-locator\services\adk-agent`:

```powershell
# 1. Create and activate Python 3.13 virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. Install runtime + test dependencies
pip install -r requirements.txt

# 3. Copy env template and set your GEMINI_API_KEY
Copy-Item .env.example .env
# Edit .env and set GEMINI_API_KEY=...

# 4. Run automated pytest suite with coverage
.\.venv\Scripts\pytest.exe --cov=app
```

### Local Full-Stack Development (3 Terminals)
```powershell
# Terminal 1: GridAtlas Express API + SQLite (http://localhost:4000)
cd e:\hack2skill\datacenter-locator
npm run dev:api

# Terminal 2: Python ADK Service (http://127.0.0.1:8000)
cd e:\hack2skill\datacenter-locator\services\adk-agent
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000 --reload

# Terminal 3: React + Vite Frontend (http://localhost:5173)
# Optionally set $env:ADK_API_KEY="dev-adk-local-key" so Vite /api/adk proxy injects X-API-Key
cd e:\hack2skill\datacenter-locator
npm run dev:web
```

### Direct API Smoke Test
```powershell
Invoke-RestMethod -Uri http://127.0.0.1:8000/health

$headers = @{ "X-API-Key" = "dev-adk-local-key"; "Content-Type" = "application/json" }
$body = @{ siteId = "site-lulea-node-north"; requiredMw = 40; coolingStrategy = "closed_loop_liquid"; strictFloodExclusion = $true } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/v1/investigate -Headers $headers -Body $body
```

---

## 4. Google Cloud Run Deployment

### Option A: Secret Manager + Source Deploy (`X-API-Key` Service Auth)
Recommended when Vercel (`api/adk/investigate.ts`) calls Cloud Run over HTTPS:

```bash
# Authenticate and target your GCP project
gcloud auth login
gcloud config set project YOUR_GCP_PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com

# Store secrets securely in Secret Manager
printf '%s' 'YOUR_GEMINI_API_KEY' | gcloud secrets create gemini-api-key --data-file=-
printf '%s' 'YOUR_STRONG_RANDOM_ADK_KEY' | gcloud secrets create gridatlas-adk-key --data-file=-

# Deploy from services/adk-agent using the hardened non-root Dockerfile
gcloud run deploy gridatlas-adk-agent \
  --source services/adk-agent \
  --region us-central1 \
  --platform managed \
  --allow-unauthenticated \
  --min-instances 0 \
  --max-instances 5 \
  --concurrency 10 \
  --cpu 1 \
  --memory 1Gi \
  --timeout 60s \
  --set-env-vars "ENVIRONMENT=production,GEMINI_MODEL=gemini-3.5-flash-lite,GRIDATLAS_API_URL=https://datacenter-locator-svt9.vercel.app,CORS_ORIGINS=https://datacenter-locator-svt9.vercel.app,RATE_LIMIT_PER_MINUTE=20,TRUST_PROXY_HEADERS=true" \
  --set-secrets "GEMINI_API_KEY=gemini-api-key:latest,ADK_API_KEY=gridatlas-adk-key:latest"
```

> **Note on `--allow-unauthenticated` vs Cloud Run IAM**:
> Because Vercel serverless functions sit outside GCP, `--allow-unauthenticated` allows Cloud Run ingress to reach FastAPI while `app/main.py` enforces constant-time `X-API-Key` verification (failing closed in `production`). If you prefer GCP IAM OIDC (`--no-allow-unauthenticated`), configure Vercel OIDC Workload Identity Federation to mint an ID token for the Cloud Run service URL before forwarding.

---

## 5. Cost Considerations

- **Default Model (`gemini-3.5-flash-lite`)**: Low per-token cost and fast latency for 6 agent turns per investigation vs larger Pro models.
- **Scale-to-Zero (`--min-instances 0`, `--max-instances 5`)**: Zero idle compute cost when no user clicks **Run Multi-Agent AI Investigation**; bounded burst capacity prevents runaway bills.
- **Rate Limiting (`RATE_LIMIT_PER_MINUTE=20`)**: Caps abuse per client IP before invoking Gemini tokens.
- **Per-Investigation Overpass Cache**: `build_site_tool_suite` deduplicates concurrent Overpass calls between Environmental and Community agents per site coordinates/radius.
- **On-Demand Execution**: Investigations trigger only on explicit operator click in the UI `AI Agent` tab, never automatically on page load or map panning.
