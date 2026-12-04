# Funding probability model card

## Intended use and output separation

The output is a calibrated estimate of a qualifying external equity funding event within the fixed horizon configured in `ml/configs/label_definition.yaml` (12 months by default). It is not a guarantee or investment recommendation. Founder readiness separately measures evidence completeness/verifiability and never changes the probability. Investor compatibility separately ranks preference fit and is not the chance of receiving investment.

## Data and current status

No real-world training data was provided or established. The expected project PDF, supplied JSON data, and reference screenshot were also absent from the workspace and session Library. Therefore there are no real-data model metrics, calibration results, market findings, or fairness findings to report. The synthetic generator is development-only; all synthetic results must be labeled **“synthetic data, not real-world performance”**.

## Method

The training pipeline compares a class-weighted logistic-regression baseline with XGBoost when the chronological training window is large enough and the dependency is available. The best validation PR-AUC selects a candidate. Isotonic calibration is fit only on the later calibration window; the later test window is reserved for reporting. Censored and unknown-coverage observations are excluded and counted separately. Protected attributes are excluded from model features.

Metrics include PR-AUC, ROC-AUC, Brier score, expected calibration error, base rate, train/calibration/test counts, and excluded/censored counts. A calibration plot, model, calibrator, metadata, and aggregate explanation background are saved under `models/`; MLflow logs experiments when configured. Per-prediction SHAP output is required; the worker refuses to emit a probability if explanation generation or feature provenance fails.

## Limitations and safeguards

No model should be trained or deployed until source provenance, permitted use, coverage, label validity, temporal leakage, sample sufficiency, and fairness have been reviewed. The API returns an explicit failed job rather than a fabricated estimate when compatible artifacts or dated features are unavailable. A point probability is not presented as a confidence interval; no validated interval method is available in this implementation.
