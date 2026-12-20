# FinForge — Data Display, AI/OCR & Security Root-Cause Report

**Branch:** `stabilization/investor-workspace-2026-12-10`  
**HEAD:** `372a15891c4693fb126ad76cb8ee131ff58656d4`  
**Verification Date:** 2026-12-12

---

## Executive Summary

| Issue | Status | Summary |
|---|---|---|
| 1. Gemini / Groq Docker Environment | Fixed (Config) / Unconfigured Keys | Passed `GEMINI_*`, `GROQ_*`, and OAuth vars in `docker-compose.yml`; added `?check_health=true` to `GET /api/v1/ai/status`. No API keys are set in `.env`, so status honestly reports `unavailable`. |
| 2. Scanned PDF OCR | Fixed in Code | Implemented PyMuPDF + Tesseract (`eng+hin`) OCR fallback in `document_analysis.py` and honest `failed` handling in `tasks.py`. Host lacks `tesseract` binary; container rebuild blocked by proxy TLS. |
| 3. Dataset Import & Display | Fixed & Verified | Ingested `worldbank_india_macro` (45) and `sec_edgar_companies` (50) into PostgreSQL; `/data-explorer` displays 4 datasets and 112 records. |
| 4. Demo Data Integration | Fixed & Verified | Expanded `seed_isolated_demo_workspace` to 12 records (`v1.1.0`: 6 startups, 3 investors, 3 rounds) and wired `Demo Startups (9)` tab in Discover. |
| 5. Discover Startups Empty State | Verified & Improved | Verified 1 registered startup (`Nagirto Premier`, `public`, `series_a`, `Payment`, `profile_discovery=True`) and exposed `Demo Startups (9)` + `/data-explorer` link. |
| 6. Currency Normalization | Fixed | Replaced hardcoded `FX_TO_INR_APPROX` in `data_ingestion.py` with `_convert_to_inr_with_policy` using Frankfurter ECB historical/latest lookup (`api.frankfurter.dev/v1/{date}`). |
| 7. AI Analysis UI | Fixed & Verified | Clearly distinguishes `AI Synthesized (...)` vs `Deterministic Evidence Extraction (AI Provider Offline)` and surfaces `ocr_status` / `ocr_pages`. |
| 8. Layout Clipping | Fixed & Verified | Added `min-width: 0; overflow-wrap: anywhere; word-break: break-word` on workspace split/result containers in `global.css`; verified at `1600×1040` with zero overflow. |
| 9. Security (`.env`) | Audited | `.env` is not tracked in Git (`git ls-files .env` empty). Non-empty keys in `.env` needing rotation if archive was shared: `POSTGRES_PASSWORD`, `MONGO_INITDB_ROOT_PASSWORD`, `JWT_SECRET_KEY`. |

---

## Issue-by-Issue Root Cause & Verification

### Issue 1 — Gemini / Groq Docker Environment
- **Root Cause:** `backend/app/core/config.py` supported Gemini and Groq settings, but `docker-compose.yml` (`*app-environment`) did not forward `GEMINI_API_KEY`, `GEMINI_MODEL`, `GROQ_API_KEY`, `GROQ_BASE_URL`, `GROQ_MODEL`, or OAuth variables (`GOOGLE_*`, `LINKEDIN_*`) to `backend` and `worker`.
- **Files Changed:**
  - `docker-compose.yml`
  - `backend/app/services/ai_agent.py`
  - `backend/app/api/v1/router.py`
- **Actual Fix:** Added all `GEMINI_*`, `GROQ_*`, `GOOGLE_*`, and `LINKEDIN_*` environment mappings to `*app-environment` in `docker-compose.yml`. Added `check_ai_provider_health()` in `backend/app/services/ai_agent.py` and `check_health: bool = Query(default=False)` on `GET /api/v1/ai/status` in `backend/app/api/v1/router.py`.
- **Verification Evidence:** Authenticated live call `GET http://127.0.0.1:8080/api/v1/ai/status?check_health=true` returned HTTP `200`:
  ```json
  {"configured":false,"status":"unavailable","provider":null,"model":null,"message":"AI answers are unavailable: no Ollama, Gemini, Groq, or xAI/Grok provider and model are configured.","health_ok":false,"health_message":"AI answers are unavailable: no Ollama, Gemini, Groq, or xAI/Grok provider and model are configured."}
  ```
- **Remaining Blocker:** No Ollama host or Gemini/Groq/xAI API key is configured in `.env`, so live generative inference cannot run until credentials or a local Ollama endpoint are provided.

### Issue 2 — Scanned PDF OCR
- **Root Cause:** `backend/app/services/document_analysis.py` relied on custom PDF stream parsing without PyMuPDF rendering or Tesseract OCR fallback, and blank/scanned PDFs produced no extractable text.
- **Files Changed:**
  - `backend/requirements.txt`
  - `backend/Dockerfile`
  - `backend/app/services/document_analysis.py`
  - `backend/app/workers/tasks.py`
  - `backend/tests/test_investor_workspace_features.py`
- **Actual Fix:**
  - Added `pymupdf>=1.24,<2`, `python-docx>=1.1,<2`, `python-pptx>=1.0,<2`, and `reportlab>=4.2,<5` to `backend/requirements.txt`.
  - Added `tesseract-ocr`, `tesseract-ocr-eng`, and `tesseract-ocr-hin` to `backend/Dockerfile`.
  - Implemented `extract_pdf_with_metadata` and `_ocr_png_bytes` (auto-detecting `eng+hin`) in `document_analysis.py`, preserving `[Page X]` markers and reporting `ocr_status: "unavailable"` when `tesseract` is absent.
  - Updated `process_document_analysis` in `backend/app/workers/tasks.py` to record `status="failed"` honestly when no extractable text exists.
- **Test Evidence:** `test_pdf_ocr_mixed_pptx_txt_csv_extraction` in `backend/tests/test_investor_workspace_features.py` passed as part of `python -m pytest backend/tests ml/tests -q` (**86 passed, 4 warnings**).
- **Remaining Blockers:**
  - Host Windows lacks the `tesseract` binary (`ocr_status: "unavailable"`).
  - `docker compose build backend` fails in this environment due to corporate proxy TLS (`x509: certificate signed by unknown authority`) on Docker Hub pulls, so `backend/Dockerfile` OCR packages will take effect once built in an unrestricted Docker environment.

### Issue 3 & Issue 4 — Dataset Import, Display & Expanded Demo Workspace
- **Root Cause:** PostgreSQL `external_datasets` only contained `finforge_demo_workspace` (`v1.0.0`, 5 records), while `var/datasets/worldbank_india_macro.json` and `var/datasets/sec_edgar_companies_sample.json` had not been ingested.
- **Files Changed:**
  - `backend/app/services/data_ingestion.py`
  - `frontend/src/pages/investor/InvestorDiscoverPage.jsx`
  - `frontend/src/components/InvestorWorkspaceLayout.jsx`
- **Actual Fix:**
  - Expanded `seed_isolated_demo_workspace` to 12 records (`v1.1.0`: 6 `[DEMO]` startups, 3 `[DEMO]` investors, 3 `[DEMO]` funding rounds).
  - Added `seed_public_external_datasets` ingesting `worldbank_india_macro` (45 records, `CC BY 4.0`) and `sec_edgar_companies` (50 records, `US Public Domain`).
  - Added `/data-explorer` navigation in `InvestorDiscoverPage.jsx` and `Ctrl+K` command search in `InvestorWorkspaceLayout.jsx`.
- **Database & Browser Evidence:**
  - Live PostgreSQL `external_datasets` (4 datasets) and `external_records` (**112 total records**: `demo_funding_round: 4`, `demo_investor: 4`, `demo_startup: 9`, `macro_indicator: 45`, `public_company: 50`).
  - Authenticated `GET /api/v1/data-ecosystem/explorer` returned HTTP `200` with `datasets: 4`.
  - Browser screenshot of `/data-explorer` (`1600×1040`) confirmed `Datasets (4) · Matching Records (112)` and populated `Imported Records Preview` table.

### Issue 5 — Discover Startups Empty State & Eligibility
- **Root Cause / Eligibility Breakdown:** PostgreSQL contains `1` registered startup (`Nagirto Premier`, `public`, `series_a`, `Payment`, `consents.profile_discovery=True`). When an investor has no saved preferences, matching shows a notice (`Investor preferences are required before matching`) while consented public startups still list under `Discover Startups`.
- **Files Changed:** `frontend/src/pages/investor/InvestorDiscoverPage.jsx`.
- **Actual Fix:** Added `Demo Startups (9)` tab and `/data-explorer` link while preserving consent checks and keeping demo data strictly separated from real portfolios.
- **Browser Evidence:** Browser screenshot of `/investor/discover` (`1600×1040`, `scrollW: 1600`) confirmed `1 Total Startups`, `Demo Startups (9)`, and `Nagirto Premier` rendered.

### Issue 6 — Currency Normalization Policy
- **Root Cause:** `backend/app/services/data_ingestion.py` used hardcoded `FX_TO_INR_APPROX` conversion constants.
- **Files Changed:** `backend/app/services/data_ingestion.py`.
- **Actual Fix:** Replaced hardcoded multipliers with `_convert_to_inr_with_policy` querying `https://api.frankfurter.dev/v1/{date}` (preserving `original_currency`, `original_amount`, `fx_rate_date`, `fx_source`, and `amount_inr`, returning `None` when offline or unsupported).

### Issue 7 & Issue 8 — AI Analysis UI & Layout Clipping
- **Root Cause:** Analysis result panels lacked `min-width: 0` and word-breaking rules inside the two-column workspace split next to the AI Assistant panel.
- **Files Changed:**
  - `frontend/src/pages/investor/InvestorAgentPage.jsx`
  - `frontend/src/styles/global.css`
- **Actual Fix:** Distinguished `AI Synthesized (provider · model)` vs `Deterministic Evidence Extraction (AI Provider Offline)` and surfaced `extraction.ocr_status` / `ocr_pages`. Added `min-width: 0; overflow-wrap: anywhere; word-break: break-word` on `.ff-investor-workspace-card`, `.ff-investor-workspace-split`, `.ff-investor-workspace-input-col`, `.ff-investor-what-you-get`, and `.ff-investor-analysis-result` plus scrollable `.ff-investor-analysis-summary` (`max-height: 160px; overflow-y: auto`) in `frontend/src/styles/global.css`.
- **Browser Evidence:** Browser screenshot of `/investor/agents` (`1600×1040`, `scrollW: 1600`) confirmed `AI Provider Offline`, honest offline notice, and zero horizontal overflow or clipping.

### Issue 9 — Security (`.env` Exposure Audit)
- **Verification:** `git ls-files .env` returned empty (`.env` is not tracked in Git).
- **Non-Empty Credential Keys in `.env` (values omitted):**
  - `POSTGRES_PASSWORD`
  - `MONGO_INITDB_ROOT_PASSWORD`
  - `JWT_SECRET_KEY`
- **Action Required:** If the `.env` file was included in an externally shared source ZIP, rotate all three credentials immediately.

---

## Test, Build & Docker Verification Summary
- **Backend & ML Test Suite:** `python -m pytest backend/tests ml/tests -q` → **86 passed, 4 warnings** (in 270.13s).
- **Frontend Test Suite:** `npm test` → **13 test files, 33 tests passed**.
- **Frontend Production Build:** `npm run build` (and Docker `docker compose up -d --build --no-deps frontend`) → **succeeded**.
- **Authenticated Browser Verification (`http://127.0.0.1:8080`):**
  - `/investor/discover`: `1600×1040`, `scrollW: 1600`
  - `/investor/agents`: `1600×1040`, `scrollW: 1600`
  - `/data-explorer`: `1600×1669`, `scrollW: 1585`
