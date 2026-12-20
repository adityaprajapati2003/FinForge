# Real-Data Training, Matching Evaluation & Fairness Checklist

**Status:** Internal readiness checklist (no real-world predictive accuracy claimed).  
**Currently deployed artifact:** `models/` → `2.0.0-synthetic-dev` (`synthetic data, not real-world performance`).

## 1. Funding Dataset Acquisition Requirements
- **Commercial licence required:** Source data must permit commercial/internal product use and redistribution as needed. `fliarbi/indian-startup-funding` is `CC BY-NC 4.0` (academic only) and is **excluded** from production deployment.
- **Required fields for `ml/src/ingestion/build_followon_dataset.py`:**
  - Stable company identifier (`company_id`)
  - Announced round date (`announced_at`, ISO UTC)
  - Round type / instrument (priced equity qualifying definition in `ml/configs/label_definition.yaml`)
  - Canonical amount in **INR** (explicit currency + FX date if originally USD/EUR/GBP; never silently treat foreign currency as INR)
  - Sector, subsector, geography, and founding/incorporation date (dated before cutoff)
  - Provenance (`source`, `licence`, `synthetic=false`)
- **Explicit synthetic guard:** Any synthetic/demo file must carry `synthetic=true` and remain labeled `"synthetic data, not real-world performance"`.

## 2. Temporal Validation & Zero-Leakage Protocol
- **Horizon:** Censoring-aware 12-month follow-on equity event label.
- **Splits:** Temporal cutoff splits **grouped by company** (no company appears in both train and validation/test across cutoff leakage).
- **Point-in-time features:** Every feature in `backend/app/services/feature_builder.py` must be strictly dated **before** prediction cutoff.
- **Leakage alarm:** If held-out accuracy/AUC exceeds 95%, halt deployment and audit for target leakage before reporting.
- **Required metrics:** PR-AUC, ROC-AUC, Brier score, Expected Calibration Error (ECE), and isotonic calibration curve — **never clamp probabilities**.
- **Training entrypoint:** `ml/src/training/run_train.py` (supports optional MLflow logging when `MLFLOW_TRACKING_URI` is reachable, with fast timeout fallback).

## 3. Investor Matching Evaluation Methodology
- **Separation rule:** Investor Compatibility is a **deterministic rule-based ranker** (`ml/src/matching/ranker.py`: stage `0.20`, subsector `0.25`, geography `0.15`, ticket `0.25`, thesis `0.15`). It is **not** a probability and must never be blended with Funding Probability or Founder Readiness.
- **Offline eval protocol:** Measure Recall@K / NDCG@K against real anonymized historical founder–investor acceptances once sufficient consented platform interactions exist. Until then, report `evaluation_status: "synthetic_fixture_only"`.

## 4. Fairness Audit Framework (No Fabricated Demographics)
- **Hard exclusion:** Protected demographic attributes (gender, religion, caste, etc.) must **never** enter model features.
- **Post-hoc audit only:** `ml/src/fairness/report.py::fairness_audit()` reports group-wise selection rate and true-positive rate, refusing small samples (`min_group_n=10`, `min_positive_n=5`) with `"not computable"` rather than noisy ratios.
- **Current status:** `not_computed` — FinForge does not collect or invent missing demographic attributes. Run audits only when voluntarily consented, legally permitted audit datasets exist.
