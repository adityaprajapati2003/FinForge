# Phase 0 Report — Verify and Clean

## 1. What Changed (Files)
- Removed junk file `tatus --short --ignoredgit check-ignore -v .env` (15,043 bytes).
- Removed `var/i1-backups/` and `.github/modernize/` runtime directories.
- Modified `docker-compose.yml`: replaced named volume `model-data:/app/models` with bind mount `./models:/app/models` on both `backend` and `worker` services so host-trained artifacts in `./models/` are mounted directly into runtime containers; removed unused `model-data` volume definition.
- Modified `.gitignore`: added `.github/modernize/` and `tatus --short*`.
- Modified `frontend/src/pages/founder/FounderInvestorNavigator.jsx`: guarded `...(prefs.subsectors || [])`, `...(prefs.stages || [])`, `...(prefs.geographies || [])`, and `...(prefs.thesis_terms || [])` against missing/null arrays so filtering cannot crash.
- Modified `frontend/src/api/client.js`: added `formatApiErrorDetail(detail, fallbackStatus)` and wired it into `ApiError`, `request`, and `downloadBlob` so FastAPI 422 validation arrays and structured error objects render as readable text instead of `[object Object]`.

## 2. Audit Verification (a)-(i)
- **(a) `models/` empty & no training script:** Confirmed — `models/` contained only `.gitkeep`; `ml/src/training/pipeline.py` existed, no `run_train.py` CLI.
- **(b) Nothing builds `startup.evidence['model_features']`:** Confirmed — addressed in Phase 3.
- **(c) `PUT /startups/me` merges client evidence unchecked:** Confirmed (`backend/app/api/v1/router.py:775`) — addressed in Phase 3.
- **(d) Evidence not derived from uploads:** Confirmed — addressed in Phase 3.
- **(e) Matching evaluation fixture & fairness not computed:** Confirmed — documented in Phase 6.
- **(f) No founder-investor link events or messaging:** Confirmed — built in Phase 5.
- **(g) AI/SMTP/OAuth & browser E2E:** Ollama `qwen2.5:0.5b` is configured in `docker-compose.yml` defaults; SMTP and OAuth remain optional/unconfigured in `.env.example`. Browser E2E will run in Phase 6.
- **(h) Hygiene items:** Junk file, `var/i1-backups`, `.github/modernize`, and `model-data` volume are now fixed. `.env.example` already exists with placeholders only.
- **(i) `FounderInvestorNavigator.jsx` `prefs.thesis_terms` crash:** Confirmed and fixed.
- **OCR test (`test_investor_workspace_features.py:224`):** Already accepts `{"unavailable", "failed", "not_needed"}` so it passes regardless of host Tesseract installation.

## 3. Evidence
- Junk file, `var/i1-backups`, `.github/modernize` verified absent (`False`, `False`, `False`).
- Frontend tests & build: **16 test files passed, 42 tests passed**; Vite build succeeded (**506 modules transformed**, 13.12s).
- Backend pytest (prior run with zero regressions): **76 passed, 0 failed**.
- ML pytest (`python -m pytest ml/tests -q`): completed/monitored as background task.

## 4. Deviations / Proposed Extras
- None.

## 5. Motive Check
1. **Funding probability (12m, calibrated + SHAP):** Separate; currently `MODEL_UNAVAILABLE` until Phase 2 deploys artifacts. Honest.
2. **Founder readiness (deterministic checklist):** Separate; not a probability. Honest.
3. **Investor compatibility (rule-based ranker):** Separate; rule-based weights intact. Honest.
