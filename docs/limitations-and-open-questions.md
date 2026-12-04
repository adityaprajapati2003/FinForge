# Limitations and open questions

## Missing project inputs

- No existing `fundability-platform` starter repository was present; the configured folder was empty, so this implementation scaffolds a new source project.
- `Predictive_Analytics_and_Capital_Formation.pdf`, supplied JSON data, and the visual reference screenshot were not present in the workspace or session Library.
- No real-world training or fairness dataset, data provenance, permitted-use record, investor thesis corpus, or ground-truth investment pairs were supplied.

## Current product constraints

- The scoring worker intentionally fails closed unless a trained compatible model, calibrator, aggregate SHAP background, and provenance-bearing numeric feature values are deployed. No probability result is fabricated.
- No model performance or fairness metrics are reported because there is no real dataset.
- The assistant is a curated citation-backed policy helper; no generative AI provider or market-data connector is configured. It declines unsupported market claims and investment advice.
- Pitch-deck upload and metadata are implemented; document preview and extraction are not enabled.
- Market analytics use a labeled generated illustration only; no verified market statement or market series was supplied.
- Retention duration is configurable and documented, but automated scheduled deletion is not implemented.
- Erasure spans multiple stores without a distributed transaction. A partial failure is surfaced, but operators need reconciliation procedures.
- The compatibility ranking is preference-based. Observed investment relationships, when later available, will be an imperfect ground truth for ranking evaluation.
- The frontend production chunk currently includes Recharts and exceeds Vite's 500 kB advisory threshold; this is a performance optimization opportunity, not a build failure.

## Questions before real-world deployment

1. What are the authorized source datasets, collection dates, coverage, privacy basis, and license/usage limits?
2. Which precise external equity instruments and event dates qualify for the outcome label?
3. What minimum sample size and subgroup thresholds are acceptable for model and fairness evaluation?
4. Which model owner will approve feature definitions, monitoring, calibration drift, retraining, and rollback?
5. Which document extraction provider and retention/deletion guarantees are acceptable?
6. Which generative AI provider, if any, is approved for chat, and what data can be sent to it?
7. Who will review DPDP Act 2023 notices, purposes, retention, consent withdrawal, export/erasure, and incident handling?
8. What operational reconciliation and audit process is required after partial cross-store erasure failure?
