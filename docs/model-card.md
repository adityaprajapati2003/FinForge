# Funding Probability Model Card

## Intended Use & Three-Output Separation
FinForge produces **three strictly separate outputs**:
1. **Calibrated Funding Probability (12-month horizon)** with per-prediction SHAP top factors — comes solely from the trained, isotonically calibrated model in `models/`. Never clamped or fabricated.
2. **Founder Readiness** — deterministic checklist over evidence (`incorporation_document`, `cap_table`, `financial_statements`, `revenue_evidence`, `customer_evidence`, `compliance_status`, `pitch_deck`). Not a probability.
3. **Investor Compatibility** — rule-based ranking (stage 0.20, subsector 0.25, geography 0.15, ticket 0.25, thesis 0.15). Separate from 1 and 2.

## Data Status & Licence Note
- **Current deployed artifacts (`2.0.0-synthetic-dev`):** Trained on `data/processed/followon_snapshots_synthetic.csv` (**`synthetic: true`** — **“synthetic data, not real-world performance”**).
- Candidate public Indian startup funding dataset `fliarbi/indian-startup-funding` carries a **`CC BY-NC 4.0` (Non-Commercial)** licence and is excluded from commercial training/deployment.
- World Bank (45 rows) and SEC EDGAR (50 rows) samples are excluded as training data.

## Label & Training Method
- **Label (`v2`):** `qualifying_next_round_within_horizon` (365 days). For rounds-only datasets, snapshot at startup round date `t` is positive if a subsequent qualifying equity round occurs in `(t, t + 365d]`. Rows with `t + 365d > dataset_end` are right-censored and excluded (`35` excluded in synthetic dev build).
- **Splits:** Chronological, grouped by `startup_id` (zero startup overlap): 60% train / 20% calibration / 20% test.
- **Model & Calibration:** Class-weighted Logistic Regression with `StandardScaler`, calibrated via `IsotonicRegression` on the calibration window.
- **Protected attributes:** Excluded from model features.

## Held-Out Test Metrics (Synthetic Dev Only)
| Metric | Raw | Isotonic Calibrated |
|---|---:|---:|
| PR-AUC | 0.3712 | 0.3835 |
| ROC-AUC | 0.4954 | 0.5444 |
| Brier Score | 0.2430 | 0.2336 |
| ECE | 0.1670 | 0.0851 |
| Accuracy @ 0.5 | — | 0.6471 |

Calibration plot: `docs/phase-reports/phase-2-calibration.png`.

## Limitations & Safeguards
- Do not present synthetic dev probabilities as real-world market forecasts.
- If `models/` artifacts or dated provenance-validated features are missing, the worker fails explicitly with `MODEL_UNAVAILABLE` or `SCORING_FEATURES_UNAVAILABLE`.
- No protected attributes (gender, religion, caste, age band, region) are used as features.
