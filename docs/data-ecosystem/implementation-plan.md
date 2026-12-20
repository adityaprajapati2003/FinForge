# FinForge — Implementation Plan (Part A & Part B)

## Part A — Complete Remaining Platform Features
1. **A1: Multi-Provider AI Architecture** — Extend `ai_agent.py` & `config.py` to support `ollama` (primary local), `gemini` (Google AI Studio), `groq`, and `xai`, with health checks, retry/timeout handling, and token/request usage tracking.
2. **A4: Multi-Language Support (English & Hindi)** — Centralized i18n dictionary (`en`, `hi`), persistent account language preference, and global workspace translation helper.
3. **A5: Live Currency Conversion (INR canonical + USD/EUR/GBP display)** — Frankfurter API (`https://api.frankfurter.app/latest`) with in-memory/DB caching, timestamps, source attribution, and graceful fallback; never mutates canonical INR database records.
4. **A6 & A7: Email Delivery & OAuth Adapters** — Brevo/SMTP transactional email logging + safe dev sink testing; Google & LinkedIn OAuth authorization-code/PKCE endpoints with state validation and honest unconfigured status when credentials are absent.
5. **A8: Startup Milestones** — `startup_milestones` table + Alembic migration + Founder CRUD + Investor read-only visibility on Portfolio `Upcoming Milestones`.

## Part B — Complete Data Ecosystem
1. **B1: Data Source Catalog & Permitted Dataset Downloads** — Evaluate all 15 listed sources, verify live accessibility and licences, download permitted datasets (e.g. World Bank API, SEC EDGAR, open company datasets, Hugging Face if reachable), and document in `docs/data-ecosystem/data-source-catalog.md`.
2. **B2: Data Ingestion Engine** — Reusable CSV/JSON/Parquet + API connector pipeline with provenance (`source_id`, `licence`, `dataset_version`, `data_classification`), deduplication, quality scoring, and Celery background jobs.
3. **B3: Data Explorer** — Operator/authorized Data Explorer endpoint & UI showing dataset counts, quality scores, licence status, freshness, search/filter/pagination, and strict separation of real vs public vs synthetic demo vs training data.
4. **B4: Isolated Demo Workspace** — Clearly labelled `DEMO/SIMULATED` startups, funding rounds, and portfolio simulation endpoints isolated from real user accounts.
5. **B5: ML Model Audit, Evaluation & Training** — Evaluate existing `ml/src/` pipelines, benchmark matching (TF-IDF/cosine vs rule ranker), readiness/risk, forecasting, and sentiment with MLflow tracking; train only where licensed/labelled data justifies it.
6. **B6 & Part D/E: Integration, Regression Testing & Final Documentation** — Connect validated data, run full pytest/Vitest/Vite/Docker/browser verification, and publish all required `docs/data-ecosystem/` & `docs/platform-completion/` reports.
