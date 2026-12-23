# FinForge Evaluation Report (Phase 6)

## 1. Funding Probability Model (Held-Out Test Split)
> **Data Notice:** `synthetic data, not real-world performance` (model version `2.0.0-synthetic-dev`).
> Candidate Indian dataset `fliarbi/indian-startup-funding` is `CC BY-NC 4.0` (academic only) and excluded from commercial training.

| Metric | Raw Logistic Regression | Isotonic Calibrated |
|---|---:|---:|
| PR-AUC | 0.3712 | 0.3835 |
| ROC-AUC | 0.4954 | 0.5444 |
| Brier Score | 0.2430 | 0.2336 |
| ECE | 0.1670 | 0.0851 |
| Accuracy @ 0.5 | — | 0.6471 |

- Base rate (test split): **0.3529**
- Right-censored snapshots excluded: **35** (5.56% of 629)
- Calibration plot: [phase-2-calibration.png](file:///D:/FinForge/docs/phase-reports/phase-2-calibration.png)
- Leakage audit: held-out accuracy `0.6471` (< 0.95 threshold); chronological startup-grouped split with zero overlap.

## 2. Investor Matching Evaluation
- Rule-based ranking weights: stage `0.20`, subsector `0.25`, geography `0.15`, ticket `0.25`, thesis `0.15`.
- Evaluation status: **Fixture-based (`5-pair` dev fixture)** — no labelled real-world investor feedback pilot dataset is available in the repository. Real-world ranking precision/NDCG is therefore **not computed**.

## 3. Fairness Audit
- Status: **Not computed** — protected demographic attributes (gender, religion, caste, age band, region) are strictly excluded from model features and no real labelled audit attribute dataset is present.

## 4. Known Limits
- Replace `data/processed/followon_snapshots_synthetic.csv` with a commercially licensed Indian startup funding rounds CSV and re-run `python -m ml.src.training.run_train --input <real.csv>` before treating probabilities as real-world forecasts.
- Configure SMTP and OAuth secrets in `.env` (never committed) to enable live email delivery and social login.
