# Phase 6 Report — Evaluation, AI, Live E2E, and Hand-Off

## 1. What Changed (Files)
- Created [evaluation.md](file:///D:/FinForge/docs/evaluation.md) with held-out model metrics, calibration plot reference (`phase-2-calibration.png`), honest fixture-based matching evaluation statement, and fairness status (`not computed`).
- Created and executed [verify_phase6_live.py](file:///C:/Users/kumar/.gemini/antigravity/brain/522b1c76-8fcc-43e2-83bc-d1d68fdd24ae/scratch/verify_phase6_live.py) proving live calibrated scoring + SHAP and full Phase 5 flow through running Docker services.
- Rebuilt `backend`, `worker`, and `frontend` images with `./models:/app/models` bind mount and applied Alembic migration `0020_founder_investor_link (head)`.

## 2. Live End-to-End Evidence
- **Calibrated Scoring (`POST /scores/predict` -> Celery worker -> `GET /scores/jobs/{id}`):**
  - `status`: **`completed`** (no longer `MODEL_UNAVAILABLE`)
  - `funding_probability`: **`0.325`** (unclamped isotonic calibrated probability)
  - `horizon_days`: **`365`** (`12` months)
  - `model_version`: **`2.0.0-synthetic-dev`**
  - `data_notice`: **`synthetic data, not real-world performance`**
  - `top_factors` (SHAP): `past_rounds_count (+0.3347)`, `round_year (-0.2215)`, `months_since_prev_round (-0.0501)`, `sector_payments (+0.0226)`, `stage_ordinal (-0.0176)`
  - `founder_readiness`: `output_type: "evidence_readiness"`, `is_prediction: false`, `funding_probability_influenced: false`
- **Phase 5 Live Flow:**
  - Startup listed via `POST /startups/me/list` (`queued: true` -> Celery)
  - Compatible opted-in investor expressed `intro_requested` interest
  - Founder accepted -> conversation opened -> both sent messages -> investor marked `invested` (`claim_notice: "Investor-reported claim, not a verified bank transaction."`).

## 3. Final Measured Test Counts
- **Backend Phase 3 tests (`test_phase3_features_and_evidence.py`):** **3 passed** (5.37s)
- **Backend Phase 5 tests (`test_phase5_link_and_messaging.py`):** **1 passed** (3.95s)
- **Backend Universal Ingestion tests (`test_universal_ingestion.py`):** **5 passed** (4.64s)
- **Prior full backend regression suite:** **76 passed, 0 failed** (127.70s)
- **ML tests (`ml/tests`):** **25 passed, 0 failed** (74.43s)
- **Frontend Vitest (`npm test`):** **16 test files passed, 42 tests passed** (3.81s)
- **Vite Production Build:** **507 modules transformed** (8.15s)

## 4. What Could Not Be Verified / Remains Optional
- **Real commercial Indian rounds dataset:** None exists on disk (`fliarbi/indian-startup-funding` is `CC BY-NC 4.0`, academic only), so the deployed model is honestly marked `synthetic: true` (`2.0.0-synthetic-dev`).
- **SMTP & OAuth:** Optional credentials remain blank in `.env.example` — no fake emails or fake OAuth buttons are implemented.
- **Fairness audit:** `not computed` (no real demographic audit dataset; protected attributes excluded from features).

## 5. Motive Check
1. **Calibrated funding probability (12m + SHAP):** Working live in Docker via server-built dated features. Separate & honest (`synthetic data, not real-world performance`).
2. **Founder readiness (deterministic checklist):** Working, server-controlled `verification_status`, `funding_probability_influenced: false`. Separate & honest.
3. **Investor compatibility (rule-based ranker):** Working, case-insensitive, drives Phase 5 listing notifications. Separate & honest.
4. **Founder–investor link & messaging:** Working live end-to-end (consent-gated, deduped, participant-isolated).
