# FinForge — AI Document Analysis Runtime Fix Report

**Verification Date:** 2026-12-12  
**Branch:** `stabilization/investor-workspace-2026-12-10`

---

## 1. Root Causes Identified

1. **Stale `backend` and `worker` Docker images missing PyMuPDF & Tesseract:**  
   Although `backend/Dockerfile` and `backend/requirements.txt` declared `tesseract-ocr`, `tesseract-ocr-eng`, `tesseract-ocr-hin`, and `pymupdf>=1.24,<2`, the running `finforge-backend-1` and `finforge-worker-1` containers were still built from an older image without them (`ModuleNotFoundError: No module named 'fitz'` and `tesseract: executable file not found in $PATH`). As a result, `extract_pdf_with_metadata` fell back to raw PDF stream regex extraction and failed with `"PyMuPDF and Tesseract OCR are unavailable in this runtime."` on scanned/compressed PDFs.
2. **Nginx 1 MB default upload body limit (`HTTP 413`):**  
   Testing an actual `3.02 MB` scanned pitch deck upload through `http://127.0.0.1:8080/investor/agents` revealed that `frontend/nginx.conf` had no `client_max_body_size` directive, causing Nginx's default `1m` limit to reject uploads with `HTTP 413` before they reached FastAPI or Celery (even though FastAPI and the UI allow up to `50 MB`).
3. **Missing failed-analysis retry endpoint & duplicate report guard:**  
   Failed `InvestorDocumentAnalysis` rows remained in `Recent Analyses` with no retry endpoint, and `POST /api/v1/investors/me/saved-reports` could create duplicate reports if clicked repeatedly for the same analysis. Additionally, `create_investor_document_analysis` ran PDF extraction synchronously during the HTTP upload in addition to the Celery worker (`process_document_analysis`), duplicating extraction/OCR work.
4. **Missing PDF page and OCR page caps:**  
   `extract_pdf_with_metadata` enforced the 50 MB size cap (`MAX_ANALYSIS_BYTES`), but had no page-count or OCR-page cap.

---

## 2. Files Changed

- `backend/app/services/document_analysis.py` — Added `MAX_ANALYSIS_PAGES = 200` and `MAX_OCR_PAGES = 30` with `DocumentValidationError` page-limit enforcement and OCR fallback cap while preserving PyMuPDF + Tesseract (`eng+hin`) extraction and `[Page X]` / `[Page X (OCR)]` markers.
- `backend/app/api/v1/router.py`:
  - Kept `validate_analysis_upload(filename, content)` synchronous and delegated extraction/OCR to `process_document_analysis` via Celery `fundability.run_investor_document_analysis`.
  - Added `POST /api/v1/investors/me/document-analyses/{analysis_id}/retry` (updates the same `InvestorDocumentAnalysis` row in place; returns idempotently for `completed`/`queued`/`processing`).
  - Updated `POST /api/v1/investors/me/saved-reports` to return an existing `InvestorSavedReport` idempotently when called multiple times for the same `analysis_id`.
- `frontend/src/pages/investor/InvestorAgentPage.jsx` — Added `retryAnalysis(analysisId)` calling `POST /investors/me/document-analyses/{id}/retry` with `Retry` / `Retry Analysis` buttons for `failed` items using existing `.ff-investor-inline-button` styling.
- `frontend/nginx.conf` — Added `client_max_body_size 52m;` so valid uploads up to `50 MB` reach FastAPI cleanly.
- `backend/tests/test_investor_workspace_features.py` — Added `test_failed_analysis_retry_and_no_duplicate_reports`.

---

## 3. Docker Dependency Verification (`finforge-backend-1` & `finforge-worker-1`)

Rebuilt and recreated `backend`, `worker`, and `frontend` without touching PostgreSQL/MongoDB/Redis volumes (`docker compose up -d --build --no-deps backend worker` and `docker compose up -d --build --no-deps frontend`):

- **Backend container (`finforge-backend-1` healthy):**
  - `import fitz; fitz.__doc__.splitlines()[0]` → `PyMuPDF 1.28.2: Python bindings for the MuPDF 1.28.2 library.`
  - `tesseract --version` → `tesseract 5.5.0`
  - `tesseract --list-langs` → `eng`, `hin`, `osd`
- **Celery worker container (`finforge-worker-1` ready):**
  - `import fitz; fitz.__doc__.splitlines()[0]` → `PyMuPDF 1.28.2: Python bindings for the MuPDF 1.28.2 library.`
  - `tesseract --version` → `tesseract 5.5.0`
  - `tesseract --list-langs` → `eng`, `hin`, `osd`

Existing PostgreSQL analysis history was preserved (`DB_ANALYSES_COUNT: 8` existing rows intact).

---

## 4. Test File Verification (All 7 Formats in Live `worker` Container)

Verified `extract_document_with_metadata` inside `finforge-worker-1`:
1. **Text PDF:** `pages_total=1`, `ocr_status='not_needed'`, `78` chars extracted with `[Page 1]`.
2. **Scanned Image-Only PDF:** `ocr_pages=[1]`, `ocr_status='applied'`, extracted `"[Page 1 (OCR)]\nSCANNED PITCH DECK REVENUE 42 CRORE ARR SERIE"`.
3. **Mixed PDF (Page 1 text + Page 2 scanned image):** `pages_total=2`, `ocr_pages=[2]`, `ocr_status='applied'`.
4. **DOCX:** `34` chars extracted cleanly (`FinForge DOCX Financials ARR 18 Cr`).
5. **PPTX:** `33` chars extracted cleanly (`Slide 1: FinForge PPTX Pitch Deck`).
6. **TXT:** `39` chars extracted cleanly.
7. **CSV:** `31` chars extracted cleanly.

---

## 5. Live Browser Upload, Celery Worker, Saved PDF Report & Retry Evidence

- **Live Browser Upload (`/investor/agents` at `http://127.0.0.1:8080`, `1600×900`):**
  - Uploaded `scanned_pitch_deck.pdf` (`3.02 MB`, single image-only scanned page) via `<input type="file">`.
  - Clicked **Analyze with AI**.
  - Celery worker log:
    - `Task fundability.run_investor_document_analysis[...] received`
    - `Task fundability.run_investor_document_analysis[...] succeeded in 3.10s: {'status': 'completed', 'id': '2be5b9a6-56f5-4004-af75-f706a82a5759'}`
  - Result panel displayed `Mode: Deterministic Evidence Extraction (AI Provider Offline)`, `OCR: applied (pages 1)`, and extracted OCR text `[Page 1 (OCR)] FINFORGE SCANNED PITCH DECK SERIES A ARR INR 18 CRORE YOY GROWTH 135 PERCENT`.
  - `Recent Analyses` showed `scanned_pitch_deck.pdf · completed`.
  - Clicked **Save PDF Report** and verified `GET /api/v1/investors/me/saved-reports/{id}/download` returned HTTP `200` with `1699` bytes starting with `%PDF`.
- **Failed-Job Retry Verification (Live Docker + Unit Test):**
  - Verified against live `http://localhost:8000/api/v1` + Celery worker: marked a completed analysis as `failed` (`"Simulated old runtime failure"`), called `POST /api/v1/investors/me/document-analyses/{id}/retry`, observed worker completion on the **same** `analysis_id` (`analyses_count: 1`, `error_message: None`), and verified two calls to `POST /api/v1/investors/me/saved-reports` returned the exact same `report_id`.

---

## 6. AI Provider Status (Separate from Deterministic Extraction)

Inspected `settings`, `get_ai_provider_status()`, and `check_ai_provider_health()` inside `finforge-worker-1` (no secret values logged):
- `ollama_base_url_set`: `False`, `ollama_model_set`: `False` → **Unavailable / Unconfigured**
- `gemini_key_set`: `False` (`gemini_model: 'gemini-2.0-flash'`) → **Unavailable / Unconfigured**
- `groq_key_set`: `False` (`groq_model: 'llama-3.3-70b-versatile'`) → **Unavailable / Unconfigured**
- `xai_key_set`: `False` (`xai_model: ''`) → **Unavailable / Unconfigured**
- `get_ai_provider_status()` honestly reports `configured: False`, `status: 'unavailable'`: `"AI answers are unavailable: no Ollama, Gemini, Groq, or xAI/Grok provider and model are configured."` Deterministic extraction + Tesseract OCR + PDF report generation continue operating independently.

---

## 7. Automated Test & Build Results (After Final Edits)

- **Backend & ML Pytest (`python -m pytest backend/tests ml/tests -q`):** **87 passed**, 4 warnings (includes `test_pdf_ocr_mixed_pptx_txt_csv_extraction` and `test_failed_analysis_retry_and_no_duplicate_reports`).
- **Frontend Unit Tests (`npm --prefix frontend test -- --run`):** **13 test files passed (33 tests passed)**.
- **Frontend Production Build (`npm --prefix frontend run build`):** **Succeeded** (`dist/` built in `9.44s`).
