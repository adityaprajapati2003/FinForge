# FinForge

<p align="center">
  <img src="frontend/public/assets/finforge-fox.png" alt="FinForge Logo" width="88" />
</p>

**FinForge** *(internal package/database identifiers also use `fundability` / `fundable`)* is an evidence-first fundraising, analytics, and investor-discovery workspace for Indian FinTech startups.

> **Honesty & Data Notice:** Every synthetic-derived metric, chart, demo dataset, and development model result in this repository is explicitly labeled: **"synthetic data, not real-world performance"**. FinForge does not fabricate financial metrics, funding probabilities, investor records, or verification statuses.

---

## Table of Contents

1. [Problem Statement](#problem-statement)
2. [Project Objectives](#project-objectives)
3. [Target Users](#target-users)
4. [Three Strictly Separate Core Outputs](#three-strictly-separate-core-outputs)
5. [Key Features](#key-features)
6. [Technology Stack](#technology-stack)
7. [System Architecture](#system-architecture)
8. [Repository Structure](#repository-structure)
9. [Prerequisites](#prerequisites)
10. [Quickstart — Docker Compose (Windows 11)](#quickstart--docker-compose-windows-11)
11. [Environment Configuration](#environment-configuration)
12. [Database Initialization & Migrations](#database-initialization--migrations)
13. [Local Development Without Docker](#local-development-without-docker)
14. [API Documentation](#api-documentation)
15. [Testing Commands](#testing-commands)
16. [Current Implementation Status](#current-implementation-status)
17. [Known Limitations](#known-limitations)
18. [Security & Privacy](#security--privacy)
19. [Documentation Index](#documentation-index)
20. [Team Contributors](#team-contributors)
21. [License](#license)

---

## Problem Statement

Early-stage Indian FinTech founders struggle to consolidate financial history, legal diligence documents, and fundraising readiness into investor-ready evidence, while investors lack structured, consent-safe discovery and portfolio tracking tools that distinguish verified evidence from self-reported claims or black-box scores.

## Project Objectives

- Separate **statistical funding probability**, **evidence readiness**, and **investor compatibility** so operational checklists and preference matching never distort statistical outputs.
- Provide dedicated **Founder** and **Investor** workspaces with consent-gated discovery, legal document sharing, notifications, and two-way messaging.
- Support flexible, multi-format business data ingestion (CSV, XLSX/XLS, JSON/JSONL, Parquet, ZIP, extractable PDF) with provenance tracking and Decimal INR precision.
- Offer evidence-grounded AI agent workflows with optional local (Ollama) and external (Gemini, Groq, xAI) LLM integration plus honest deterministic fallbacks.

## Target Users

- **Founders:** Indian FinTech startups managing company profiles, sales/revenue records, pitch decks, legal vault documents, readiness evidence, investor outreach, and fundraising analytics.
- **Investors:** Angels and venture funds discovering opted-in public startups, tracking thesis fit, managing private diligence notes, recording self-reported portfolio transactions/valuations, and messaging founders.
- **Support Operators / Admins:** Reviewing reported threads and lifecycle-managed support tickets via `/support/operator`.

---

## Three Strictly Separate Core Outputs

| Output | Definition | Guardrails |
| :--- | :--- | :--- |
| **1. Funding Probability** | Calibrated estimate of a qualifying follow-on round within a 12-month horizon (`365` days), with SHAP explanations when a validated model is available. | Statistical estimate only. Returns `MODEL_UNAVAILABLE` if no model artifact is deployed. Current local artifact is `2.0.0-synthetic-dev` (**synthetic data, not real-world performance**). |
| **2. Founder Readiness** | Deterministic checklist over real evidence (`incorporation_document`, `cap_table`, `financial_statements`, `revenue_evidence`, `customer_evidence`, `compliance_status`, `pitch_deck`). | Diagnostic evidence completeness only — **not** a probability and never alters funding probability. |
| **3. Investor Compatibility** | Rule-based thesis ranking (`stage 0.20`, `subsector 0.25`, `geography 0.15`, `ticket 0.25`, `thesis 0.15`) using case-insensitive sector/stage matching. | Preference alignment only — separate from readiness and funding probability. |

---

## Key Features

### Founder Workspace (`/founder/*`)
- **Dashboard:** Multi-year Monthly Sales (`Monthly | Quarterly | Yearly`, `Bar | Line | Area`, FY and custom month range filters), Total Revenue, Gross/Net/PAT breakdown, Customer Retention, Transactions/Month, Active Customers, P&L donut chart, Fundability Readiness Matrix (evidence-based), and honest unavailable states for missing history/testimonials.
- **Profile:** Founder & startup profile editor, circular avatar with camera upload/preview/cancel/change/remove (`JPG`/`JPEG`/`PNG`/`WebP`, max `2 MB`), Profile Completion ring, Company details, Funding History, Startup Milestones, Team, Experience, Education, Certifications, and Investor-Facing Public Preview.
- **AI Agent (`/founder/agent`):** Seven specialized agent workflows (Financial Analyst, Business Growth, Fundraising Advisor, Market Research, Pitch Deck Reviewer with PyMuPDF + Tesseract OCR, Investor Matchmaker, Fundability Predictor) and persistent multi-turn assistant history.
- **Investor Navigator (`/founder/investors`):** Eligible investor discovery respecting consent rules, saved investors, and link to Requests/Messages.
- **Documents & Legal Vault (`/founder/documents`):** Pitch deck uploads, startup idea PDF, flexible sales CSV import, Universal Data Importer, and private **Legal Document Vault** with explicit per-investor share/revoke permissions and audit trail.
- **Messages (`/founder/messages`):** Sidebar link with live unread badge, 3-pane inbox, pending request review (`Accept`/`Decline`), replies, read receipts, block/report.
- **Support & Settings:** Support ticket lifecycle, notification preferences, **Light / Dark / System** workspace theme persistence, consent center, data export, and account deletion.

### Investor Workspace (`/investor/*`)
- **Dashboard (`/investor/dashboard`):** KPI summary, **Portfolio Performance** chart (`Value | Returns | MOIC` × `Line | Bar | Area | Composed` × `All Time | Last 12 Months | Last 6 Months | Custom Range` with honest single-point notices and zero interpolation), Portfolio Allocation donut, AI Insights, Deal Pipeline, Key Metrics, Watchlist, Recent Activity, and Top Portfolio Companies.
- **Profile (`/investor/profile`):** Investor thesis, stages, subsectors, geographies, ticket range (compact INR formatting such as `₹50 lakh – ₹10 crore`), and profile photo upload/management.
- **Discover Startups (`/investor/discover`):** Consented public startup discovery, filters, My Matches, Saved Startups, labeled **Demo Startups**, Shared Legal Documents, **`Express interest` / `Request intro` / `Message Founder`** actions, and strictly private **My Private Diligence Notes** (never visible to founders).
- **Portfolio (`/investor/portfolio`):** Investor-entered (clearly marked unverified) transactions, valuations, holdings, and allocation.
- **AI Agents (`/investor/agents`):** Document extraction/OCR analysis via Celery worker (`PyMuPDF` + `Tesseract` English/Hindi) and investor assistant.
- **Documents, Messages, Support, Settings:** Shared legal document downloads (with revocation handling), 3-pane Messages workspace with unread badge, tickets, preferences, Light/Dark/System theme sync, privacy/consent controls.

### Unified Founder–Investor Messaging & Notifications
- **Consent-Gated Workflow:** Investors send `Express interest` or `Request intro`; conversations open **only after Founder acceptance** (`conversation_id` remains `null` beforehand).
- **3-Pane Workspace:** Searchable conversation list (`All | Unread`), chronological message stream with sender identity/avatar, `Sent`/`Read` status, Enter-to-send / Shift+Enter newline, empty-input validation, `Block`/`Report`, and public Startup/Relationship Context panel.
- **Privacy Guarantee:** Private founder contacts and investor **Private Diligence Notes** are never exposed via messaging APIs or UI.
- **Notifications & SSE:** Real-time Server-Sent Events (`/api/v1/notifications/stream`) with polling fallback, deduplicated `event_key` notifications, deep-link `?conversation=<id>` routing, unread counts on sidebar/bell, and per-category in-app/email preferences.

### Data Ecosystem & Universal Data Ingestion
- **Supported Formats:** CSV, Excel (`.xlsx`, `.xls`), JSON, JSONL, Parquet, multi-file ZIP (with safe child-job creation and path-traversal rejection), and text-extractable PDFs.
- **Profiling & Mapping:** Automatic schema inference, column alias detection, date/frequency normalization, currency/INR handling (never silently treating USD as INR), preview before import, row-level validation, and chunked/streaming persistence.
- **Data Explorer (`/data-explorer`):** Browse ingested public research/demo datasets separately from real user/portfolio records.

---

## Technology Stack

- **Frontend:** React 18, React Router 7, Recharts 2, Vite 6, Vitest 5 (served in Docker via Nginx 1.27 Alpine with same-origin `/api/v1` proxy).
- **Backend:** FastAPI, SQLAlchemy 2, Alembic (21 migrations up to `0021_legal_document_vault`), Pydantic Settings, Python 3.11.
- **Databases & Broker:** PostgreSQL 16 (relational source of truth, 48 tables), MongoDB 7 (flexible dataset/extraction documents), Redis 7.4 (Celery broker & streaming coordination).
- **Background Jobs:** Celery worker (`concurrency=2`) running document OCR/analysis, matching notifications, and ingestion tasks.
- **Document & AI/ML Stack:** PyMuPDF (`fitz`), Tesseract OCR (`eng`, `hin`), scikit-learn, pandas/numpy/pyarrow, SHAP, MLflow `v2.17.2`, optional Ollama / Gemini / Groq / xAI providers.

---

## System Architecture

```mermaid
flowchart LR
    U["Browser (Founder / Investor / Operator)"] --> FE["React 18 + Vite 6 / Nginx Proxy (:8080)"]
    FE -->|"/api/v1 & /health (SSE + REST)"| API["FastAPI Backend (:8000)"]
    API --> PG["PostgreSQL 16 (48 Tables, Alembic 0021)"]
    API --> MG["MongoDB 7 (Flexible Datasets)"]
    API --> RD["Redis 7.4 (Broker)"]
    API --> FS["Persistent File Volume (var/uploads)"]
    RD --> WK["Celery Worker (OCR, Ingestion, Jobs)"]
    WK --> PG
    WK --> MG
    WK --> FS
    WK --> OCR["PyMuPDF + Tesseract OCR (eng / hin)"]
    API --> ML["ML Services (Readiness, Compatibility, Calibrated Model)"]
    ML --> MF["MLflow Tracking Server (:5000)"]
    API --> AI["AI Providers (Ollama / Gemini / Groq / xAI)"]
```

---

## Repository Structure

```text
FinForge/
├── backend/
│   ├── app/
│   │   ├── api/v1/          # router.py, messaging_router.py, legal_docs_router.py, universal_ingestion_router.py
│   │   ├── core/            # config.py, security.py, rate_limit.py
│   │   ├── db/              # database.py (PostgreSQL), mongo.py (MongoDB)
│   │   ├── models/          # SQLAlchemy entities
│   │   ├── schemas/         # Pydantic API schemas
│   │   ├── services/        # ai_agent, founder_agents, document_analysis, universal_ingestion, fx, notifications, storage
│   │   └── workers/         # celery_app.py, tasks.py
│   ├── migrations/versions/ # Alembic 0001 .. 0021_legal_document_vault
│   ├── tests/               # Backend pytest suite
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── public/assets/       # finforge-fox.png
│   ├── src/
│   │   ├── api/             # REST client & notificationsStream.js
│   │   ├── app/             # App.jsx routes & workspacePaths.js
│   │   ├── components/      # Shared UI, LegalDocumentVault, UniversalDataImporter, ConsentCenter
│   │   ├── context/         # AuthContext.jsx
│   │   ├── i18n/            # translations.js
│   │   ├── layouts/         # FounderWorkspaceLayout, InvestorWorkspaceLayout, SiteLayout
│   │   ├── pages/           # auth/, founder/, investor/, public/, shared/, analytics/
│   │   ├── styles/          # global.css (Light + Dark themes)
│   │   └── utils/           # currency.js, theme.js, constants.js
│   ├── nginx.conf
│   ├── package.json
│   ├── vite.config.js
│   └── Dockerfile
├── ml/
│   ├── configs/             # label_definition.yaml
│   ├── src/                 # training, labels, features, explainability, fairness, matching, readiness, synthetic
│   ├── tests/               # ML integrity & MLflow tests
│   └── requirements.txt
├── db/
│   ├── schema.sql           # Synchronized PostgreSQL schema snapshot (Alembic 0021)
│   └── seed/mongo-init.js   # MongoDB init script (no default user accounts)
├── docs/                    # Architecture, runbooks, model card, phase reports, audits
├── models/                  # .gitkeep tracked; local model artifacts gitignored
├── scripts/
│   ├── backup_databases.py  # Safe PostgreSQL + MongoDB backup helper
│   └── build_distribution.py# Clean source ZIP builder
├── docker-compose.yml
├── .env.example
└── .gitignore
```

---

## Prerequisites

- **Windows 11** with **Docker Desktop** (Docker Compose v2, WSL 2 backend recommended)
- **Git**
- Optional for local (non-Docker) development and tests:
  - **Python 3.11**
  - **Node.js 22** (or 20+) & npm
- Optional for local free AI inference:
  - **Ollama** installed on Windows, listening on `0.0.0.0:11434` (e.g., `ollama pull qwen2.5:0.5b`)

---

## Quickstart — Docker Compose (Windows 11)

Run in **PowerShell**:

```powershell
# 1. Clone the repository
git clone <YOUR_GITHUB_REPO_URL> FinForge
Set-Location FinForge

# 2. Create local .env from template
Copy-Item .env.example .env

# 3. Generate strong local secrets (run once per required secret and paste into .env)
python -c "import secrets; print(secrets.token_hex(32))"

# Edit .env and replace CHANGE_ME_* values for:
#   POSTGRES_PASSWORD
#   MONGO_INITDB_ROOT_PASSWORD
#   JWT_SECRET_KEY (min 32 chars)
#   (Optional: configure AI_PROVIDER, SMTP_*, or GOOGLE_*/LINKEDIN_* credentials)

# 4. Build and start all 7 services (preserves existing volumes)
docker compose up -d --build

# 5. Verify container health (wait until all services show "(healthy)")
docker compose ps

# 6. Confirm database migration revision (backend runs `alembic upgrade head` automatically)
docker compose exec backend alembic current

# 7. Check recent logs (optional)
docker compose logs -f backend worker

# 8. Start optional local Ollama on Windows (see section below), then open:
#    Frontend:  http://localhost:8080
#    Health:    http://localhost:8080/health
```

To **stop** services while preserving PostgreSQL, MongoDB, uploads, and MLflow data:

```powershell
docker compose down
```

> Avoid `docker compose down -v` unless you intentionally want to wipe all local Docker volumes.

---

## Optional Local Ollama Setup (Windows 11)

Local Ollama is **optional**. Local Ollama binaries and model weights are **not** included in the GitHub repository (each team member installs Ollama locally if they want free local LLM synthesis).

1. **Install Ollama** on Windows using the official installer from https://ollama.com/download (or `winget install Ollama.Ollama`).
2. **Pull the lightweight development model:**
   ```powershell
   ollama pull qwen2.5:0.5b
   ```
3. **Configure host binding for Docker containers** so `backend` and `worker` can reach Ollama via `host.docker.internal:11434`:
   ```powershell
   $env:OLLAMA_HOST = "0.0.0.0:11434"
   ollama serve
   ```
   *(If you store models in a custom folder on your machine, set `OLLAMA_MODELS` to that folder in the same PowerShell session before `ollama serve`.)*
4. **Ensure `.env` matches:**
   ```dotenv
   AI_PROVIDER=ollama
   OLLAMA_BASE_URL=http://host.docker.internal:11434
   OLLAMA_MODEL=qwen2.5:0.5b
   ```
   *(For non-Docker local Python runs, use `OLLAMA_BASE_URL=http://127.0.0.1:11434`.)*
5. **Verify connectivity (host, backend, and worker):**
   ```powershell
   Invoke-RestMethod http://127.0.0.1:11434/api/tags
   docker compose exec backend python -c "import urllib.request; print(urllib.request.urlopen('http://host.docker.internal:11434/api/tags', timeout=5).read().decode())"
   docker compose exec worker python -c "import urllib.request; print(urllib.request.urlopen('http://host.docker.internal:11434/api/tags', timeout=5).read().decode())"
   ```
   Once signed in, the UI queries `GET /api/v1/ai/status?check_health=true` and displays **`Local Ollama · qwen2.5:0.5b (live)`** when reachable, or **`(offline · deterministic fallback active)`** when stopped.
6. **Restarting after a Windows reboot:** Re-run step 3 (or configure `OLLAMA_HOST=0.0.0.0:11434` in Windows User Environment Variables and start Ollama).
7. **When Ollama is offline:** FinForge continues operating with **deterministic grounded fallback** for uploaded-data metrics and structured checks; no fake AI health or fabricated responses are returned.

> **Lightweight Model Notice:** `qwen2.5:0.5b` is a tiny 0.5B-parameter CPU-friendly development model and may produce reasoning or arithmetic inaccuracies. Never rely on it for authoritative financial calculations (see [Known Limitations](#known-limitations)).

---

## Environment Configuration

Copy `.env.example` to `.env` (never commit `.env`).

| Category | Variables | Required? |
| :--- | :--- | :--- |
| **PostgreSQL** | `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` (`DATABASE_URL` for host-only dev) | **Required** |
| **MongoDB** | `MONGO_INITDB_ROOT_USERNAME`, `MONGO_INITDB_ROOT_PASSWORD`, `MONGODB_DATABASE` (`MONGODB_URI` for host-only dev) | **Required** |
| **Auth / Web** | `JWT_SECRET_KEY` (≥ 32 chars), `JWT_EXPIRY_MINUTES`, `CORS_ORIGINS`, `FRONTEND_PORT` | **Required** |
| **Storage / ML** | `UPLOAD_DIR`, `MAX_UPLOAD_BYTES`, `MAX_UNIVERSAL_UPLOAD_BYTES`, `MAX_PROFILE_IMAGE_BYTES`, `RETENTION_DAYS`, `MODEL_DIR`, `MODEL_VERSION`, `FX_API_URL`, `REDIS_URL`, `MLFLOW_TRACKING_URI` | Optional (safe defaults) |
| **AI Providers** | `AI_PROVIDER`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `AI_TIMEOUT_SECONDS`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GROQ_API_KEY`, `GROQ_BASE_URL`, `GROQ_MODEL`, `XAI_API_KEY`, `XAI_BASE_URL`, `XAI_MODEL` | Optional |
| **SMTP / Email** | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USE_SSL`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_SENDER_EMAIL`, `SMTP_SENDER_NAME`, `EMAIL_VERIFICATION_BASE_URL`, `REQUIRE_EMAIL_VERIFICATION` | Optional |
| **OAuth** | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `LINKEDIN_REDIRECT_URI` | Optional |
| **Frontend Dev Proxy** | `VITE_API_PROXY_TARGET` | Optional (host `npm run dev`) |

Never place API keys, SMTP credentials, or OAuth secrets in frontend code (`VITE_*`).

---

## Database Initialization & Migrations

The `backend` container automatically runs `alembic upgrade head` on startup. To inspect or run migrations manually:

```powershell
# Inside Docker Compose
docker compose exec backend alembic current
docker compose exec backend alembic history
docker compose exec backend alembic upgrade head

# Inspect PostgreSQL tables (48 tables at revision 0021_legal_document_vault)
docker compose exec postgres psql -U fundability -d fundability -c "\dt"
```

- **Migrations source of truth:** `backend/migrations/versions/` (`0001` → `0021_legal_document_vault`).
- **Schema snapshot:** `db/schema.sql` (synchronized with Alembic `0021`).
- **Database backups:** `python scripts/backup_databases.py` writes timestamped backups into gitignored `var/backups/`. See [docs/OPERATIONS_RUNBOOK.md](docs/OPERATIONS_RUNBOOK.md).

---

## Local Development Without Docker

```powershell
# Backend (from repository root; requires PostgreSQL/MongoDB/Redis or test SQLite adapter)
python -m pip install -r backend/requirements.txt -r ml/requirements.txt
Set-Location backend
$env:PYTHONPATH=".."
uvicorn app.main:app --reload --port 8000

# Frontend (separate terminal, proxies /api/v1 & /health to http://127.0.0.1:8000)
Set-Location frontend
npm ci
npm run dev
```

---

## API Documentation

Verified against `backend/app/main.py`, `docker-compose.yml`, and `frontend/nginx.conf`:

| Endpoint | Docker Compose (`:8080` Nginx Proxy) | Local FastAPI (`:8000` / direct container) |
| :--- | :--- | :--- |
| **Health check** | `http://localhost:8080/health` (`200 application/json`) | `http://localhost:8000/health` |
| **Versioned REST API** | `http://localhost:8080/api/v1/*` | `http://localhost:8000/api/v1/*` |
| **Swagger UI** | *Not proxied* (returns SPA `index.html`) | `http://localhost:8000/docs` |
| **ReDoc** | *Not proxied* (returns SPA `index.html`) | `http://localhost:8000/redoc` |
| **OpenAPI JSON** | *Not proxied* (`/api/v1/openapi.json` is `404`) | `http://localhost:8000/openapi.json` |

- `docker-compose.yml` exposes only port **`8080`** (`frontend` Nginx) to the host; `backend` listens internally on port **`8000`**. To browse Swagger UI, either run FastAPI locally without Docker (`uvicorn app.main:app --reload --port 8000`) or inspect it inside the container (`docker compose exec backend python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/openapi.json').status)"`).
- See [docs/api.md](docs/api.md) for endpoint details.

---

## Troubleshooting (Windows 11, Docker, DB & Ollama)

| Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| `docker compose up` complains about `POSTGRES_PASSWORD`, `MONGO_INITDB_ROOT_PASSWORD`, or `JWT_SECRET_KEY` | Missing `.env` or unset required variables | Run `Copy-Item .env.example .env` and set non-empty values for all 3 required secrets. |
| Port `8080` already in use | Another process bound to `8080` | Change `FRONTEND_PORT=8081` (and matching `CORS_ORIGINS=http://localhost:8081`) in `.env`, then restart `frontend`/`backend`. |
| `backend` restarts or Alembic fails | Database still initializing or wrong password for existing volume | Wait for `postgres` to report `(healthy)` (`docker compose ps`), check `docker compose logs backend`, and confirm `.env` passwords match the existing volume (do not use `down -v` unless you want to wipe data). |
| AI UI shows `(offline · deterministic fallback active)` | Host Ollama is stopped, bound only to `127.0.0.1`, or missing `qwen2.5:0.5b` | Run `ollama pull qwen2.5:0.5b`, start Ollama with `$env:OLLAMA_HOST='0.0.0.0:11434'; ollama serve`, and test `http://host.docker.internal:11434/api/tags` from `backend`. |
| `mlflow` logs occasional worker timeout on low-RAM PCs | Host RAM pressure (e.g., `~8 GB` total with Docker + Ollama) | Close unused apps, restart only `mlflow` if unhealthy (`docker compose restart mlflow`), and avoid larger LLMs than `qwen2.5:0.5b`. |
| `http://localhost:8080/docs` loads the FinForge web app | `frontend/nginx.conf` proxies only `/api/v1/` and `= /health` | Use local `uvicorn` on port `8000` (or temporarily forward `backend:8000`) to open `/docs`, `/redoc`, and `/openapi.json`. |

---

## Testing Commands

```powershell
# Backend & ML test suites (uses isolated temporary SQLite/fixtures)
python -m pytest backend/tests ml/tests -q

# Targeted backend suites (examples)
python -m pytest backend/tests/test_phase5_link_and_messaging.py -q
python -m pytest backend/tests/test_legal_vault_batch3.py -q
python -m pytest ml/tests/test_ml_integrity_batch3.py -q

# Frontend tests & production build
Set-Location frontend
npm ci
npm test
npm run build
```

---

## Current Implementation Status

| Category | Status | Notes |
| :--- | :--- | :--- |
| **Auth, Consent Center, RBAC, Privacy Export/Delete** | Implemented & internally tested | Append-only consents, token revocation (`token_version`), password-change invalidation. |
| **Founder Workspace (Dashboard, Profile, Photo, Docs, Legal Vault, Settings)** | Implemented & internally tested | Multi-FY charts, avatar upload/preview/remove, legal share/revoke audit trail, Light/Dark/System theme. |
| **Investor Workspace (Dashboard, Profile, Discover, Portfolio, Shared Vault, Settings)** | Implemented & internally tested | Portfolio Performance `Line/Bar/Area/Composed`, thesis matching, private diligence notes. |
| **Two-Way Founder–Investor Messaging & Notifications** | Implemented & internally tested | Sidebar links + unread badges, 3-pane inbox, consent-gated threads, SSE updates, block/report, `30/min` rate limit. |
| **Universal Data Ingestion & Data Explorer** | Implemented & internally tested | CSV, XLSX/XLS, JSON/JSONL, Parquet, ZIP child jobs, PDF extraction. |
| **AI Agents & Document OCR** | Implemented; LLM quality depends on provider | Works with local Ollama or optional Gemini/Groq/xAI keys; deterministic fallback when offline. |
| **SMTP Email Verification & Google/LinkedIn OAuth** | Optional (credentials required) | Disabled gracefully with honest UI states until credentials are configured in `.env`. |
| **Funding Probability ML Model** | **Synthetic development model only** | Local artifact `2.0.0-synthetic-dev` (`ml/src/training/run_train.py`) uses synthetic data; **not validated for real-world accuracy**. |
| **Investor Matching Evaluation & Fairness Audits** | Framework implemented; awaiting real data | Synthetic/demo calibration chart: [`docs/phase-reports/phase-2-calibration.png`](docs/phase-reports/phase-2-calibration.png) (**synthetic data, not real-world performance**). |
| **Public Production Deployment** | Future requirement | Requires real licensed datasets, TLS/reverse proxy hardening, secret manager, backups/monitoring, and legal DPDP review. |

---

## Known Limitations

- **AI financial accuracy disclaimer:** LLM-generated explanations (especially from lightweight local models such as `qwen2.5:0.5b`) may contain reasoning or arithmetic inaccuracies. All financial totals, margins, YoY growth, and derived metrics must come from validated deterministic backend calculations — AI explanations must never override canonical financial records. Small local models are development assistants, not independently validated financial decision systems.
- **No real-world funding probability accuracy:** Training uses synthetic fixtures until real, licensed, outcome-labeled Indian startup datasets are onboarded. See [docs/data-ecosystem/real-data-training-and-eval-checklist.md](docs/data-ecosystem/real-data-training-and-eval-checklist.md).
- **Email & OAuth unconfigured by default:** Without SMTP/OAuth keys, email verification and social sign-in remain unavailable.
- **Investor-entered portfolio values & investment claims:** Portfolio transactions, valuations, and `Record investment claim` actions are self-reported and unverified; no payment rails are connected.
- **Text-only messaging:** Direct messages support up to `2,000` characters per message without chat file attachments; threads open only after founder acceptance.
- **Cross-store operations:** Export/erasure span PostgreSQL, MongoDB, and file storage and are not globally atomic.
- **Model files excluded from Git:** `models/*` (except `.gitkeep`) are gitignored; generate local dev artifacts via `ml/src/training/run_train.py` or mount approved models privately.

---

## Security & Privacy

- **Consent-Gated Endpoints:** Purpose-specific consents are recorded append-only and enforced server-side.
- **Tenant Isolation:** Founder/investor records, profile photos, legal vault files, private diligence notes, and message threads (`403` for non-participants) are strictly scoped to authorized owners/participants.
- **Server-Controlled Trust:** Clients cannot set verification flags or bypass file-type/size validation (magic-byte checks on profile images, path-traversal checks on uploads/ZIPs).
- **Rate Limiting & Secret Hygiene:** Messaging enforces `30` messages/minute per user; `.env`, keys, dumps, backups, and runtime uploads are excluded via `.gitignore`.
- **Legal Notice:** Production deployment involving Indian user data requires independent legal review under India's **Digital Personal Data Protection Act, 2023 (DPDP Act)**. This codebase does not constitute legal advice or compliance certification.

---

## Documentation Index

- [docs/architecture.md](docs/architecture.md) · [docs/system-map.md](docs/system-map.md) · [docs/api.md](docs/api.md)
- [docs/data-dictionary.md](docs/data-dictionary.md) · [docs/data-pipeline.md](docs/data-pipeline.md)
- [docs/model-card.md](docs/model-card.md) · [docs/evaluation.md](docs/evaluation.md) · [docs/fairness-report.md](docs/fairness-report.md) · [docs/matching-evaluation.md](docs/matching-evaluation.md)
- [docs/OPERATIONS_RUNBOOK.md](docs/OPERATIONS_RUNBOOK.md) · [docs/SECURITY_FIXES.md](docs/SECURITY_FIXES.md) · [docs/privacy.md](docs/privacy.md)
- [docs/IMPLEMENTATION_MASTER_PLAN.md](docs/IMPLEMENTATION_MASTER_PLAN.md) · [docs/PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md)
- [docs/limitations-and-open-questions.md](docs/limitations-and-open-questions.md)

---

## Team Contributors

Contributors recorded in repository Git history:

- **Aditya Prajapati** (`adityaprajapati2003`) — *Role / focus area: [Add role]*
- **Sudhir Kumar** — *Role / focus area: [Add role]*
- **[Team Member Name]** (`@[github-username]`) — *Role / focus area: [Add role]*

*(Update this section with exact GitHub handles and agreed project roles before final submission.)*

---

## License

No license has been selected yet. All rights are reserved by the project authors pending group approval. Do not redistribute or deploy publicly without team agreement.
