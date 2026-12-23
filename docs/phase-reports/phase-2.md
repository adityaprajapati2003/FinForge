# Phase 2 Report — Train, Calibrate, Deploy the Model

## 1. What Changed (Files)
- Created [run_train.py](file:///D:/FinForge/ml/src/training/run_train.py) — chronological startup-grouped training, isotonic calibration, leakage guard (>95% accuracy aborts), SHAP background export, and calibration plot generator.
- Deployed 4 artifacts to `models/`:
  - `models/funding_probability_model.joblib`
  - `models/funding_probability_calibrator.joblib`
  - `models/explanation_background.json`
  - `models/model_metadata.json` (`model_version: "2.0.0-synthetic-dev"`, `synthetic: true`)
- Generated [phase-2-metrics.json](file:///D:/FinForge/docs/phase-reports/phase-2-metrics.json) and [phase-2-calibration.png](file:///D:/FinForge/docs/phase-reports/phase-2-calibration.png).
- Updated [model-card.md](file:///D:/FinForge/docs/model-card.md).

## 2. Evidence (Held-Out Test Split — Synthetic Dev Only)
> **Notice:** `synthetic data, not real-world performance`.
- Model: `logistic_regression_balanced` with `isotonic` calibration (never clamped).
- Label: `qualifying_next_round_within_horizon` (365-day horizon; 35 censored excluded).
- Splits (grouped by `startup_id`, zero overlap): Train `370` rows (`192` startups), Calibration `122` rows (`64` startups), Test `102` rows (`64` startups).
- Base rate (test): **0.3529**
- PR-AUC: Raw `0.3712` -> Calibrated **`0.3835`**
- ROC-AUC: Raw `0.4954` -> Calibrated **`0.5444`**
- Brier Score: Raw `0.2430` -> Calibrated **`0.2336`**
- ECE: Raw `0.1670` -> Calibrated **`0.0851`**
- Accuracy @ 0.5: **`0.6471`** (leakage check passed; well under 0.95).

## 3. Deviations / Proposed Extras
- Artifacts were trained on the clearly flagged synthetic dev snapshot dataset (`synthetic: true`) because no commercially licensed Indian rounds CSV is currently present on disk. `metadata.synthetic` is `true` and every API score includes `data_notice: "synthetic data, not real-world performance"`.

## 4. Motive Check
1. **Funding probability (12m, calibrated + SHAP):** Artifacts deployed in `./models/` and bind-mounted to `backend`/`worker`. Separate & honest.
2. **Founder readiness:** Separate deterministic checklist. Honest.
3. **Investor compatibility:** Separate rule-based ranker. Honest.
