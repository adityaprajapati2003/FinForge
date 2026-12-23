# FinForge — Current State Audit (Phase 0)

Generated: 2026-12-13  
Branch: `stabilization/investor-workspace-2026-12-10`  
Base HEAD: `372a15891c4693fb126ad76cb8ee131ff58656d4`

## 1. Security & Database Stability Baseline
- **Alembic Head:** `0015_investor_workspace` (upgraded from `0014_user_token_version`, applied cleanly in PostgreSQL 16).
- **Security Fixes Verified:**
  - P0 mass-assignment & path-traversal protection on Founder & Investor profile photo keys (`RESERVED_FOUNDER_CONTACT_KEYS`, `resolve_upload_path`, allowlisted `contact_data`).
  - Module-level SQLAlchemy Engine & `MongoClient` lifecycle.
  - Complete `/privacy/export` and `/privacy/account` erasure across ORM tables, MongoDB, and local file storage.
  - Rate limiting and JWT `token_version` invalidation on password change.
  - Upload size validation (`413`) on company details, profile photos, and 50 MB analysis uploads.
- **Baseline Tests:**
  - `python -m pytest backend/tests ml/tests -q`: **84 passed**.
  - `npm test` (frontend Vitest): **13 files, 33 tests passed**.
  - `npm run build` (Vite 6): **succeeded**.

## 2. Database & Storage State
- **PostgreSQL 16:** Operational in Docker (`finforge-postgres-1`). Core user/startup/portfolio tables are intact; `investor_investment_transactions` and `investor_valuations` are empty (`0` rows) for clean accounts until real transactions are entered.
- **MongoDB 7:** Operational in Docker (`finforge-mongodb-1`) for flexible company sales/testimonial datasets.
- **Redis 7.4 + Celery 5.4:** Operational (`finforge-redis-1`, `finforge-worker-1`), running `fundability.score_startup`, `fundability.send_notification_email`, and `fundability.run_investor_document_analysis`.

## 3. ML & AI State
- **Models Directory (`models/`):** Contains only `.gitkeep`; no trained `.joblib` production artifacts exist yet (`MODEL_UNAVAILABLE` gating is active).
- **ML Modules (`ml/src/`):** Existing `readiness`, `matching/ranker.py`, `training/pipeline.py`, `explainability/shap_explainer.py`, `labels/build_labels.py`, `synthetic/generate.py`.
- **MLflow:** Running in Docker (`finforge-mlflow-1`, v2.17.2).
- **AI Providers:** Supports Ollama and xAI/Grok via `AI_PROVIDER`; currently unconfigured in `.env` (no Ollama host service running, no API keys set). Document text extraction (PDF/DOCX/PPTX/TXT/CSV) and ReportLab/pure-Python PDF report export work deterministically offline.

## 4. Backup & Preservation Plan
- Never run `git reset --hard`, `git clean`, `docker compose down -v`, or drop tables.
- All schema changes use additive, backward-compatible Alembic migrations (`0016+`).
- Public/demo datasets will be strictly isolated (`data_classification` = `public_external` / `synthetic_demo`) and never mixed with real user portfolios.
