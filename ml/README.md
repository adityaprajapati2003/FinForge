# ML and data pipeline

No supplied raw dataset or project PDF was available in the workspace or session Library during implementation. Consequently, no real-data schema, permitted-use basis, model performance, or market finding is claimed. The deterministic generator under `src/synthetic/` is for pipeline development only. Any metrics or demos derived from it must carry the exact label **“synthetic data, not real-world performance”**.

The JSON converter (`src/ingestion/json_to_csv.py`) preserves the input and writes a CSV plus a JSON report with flattened schema, missingness, duplicate rows, date ranges, and conversion errors. It reports parse errors and does not infer missing values or silently discard invalid rows. Run it from the project root:

```powershell
python -m ml.src.ingestion.json_to_csv path\to\input.json data\processed
```

The qualifying event and 365-day horizon are defined only in `configs/label_definition.yaml`. Label construction returns separate `funded`, `not_funded`, `censored_window`, and `unknown_coverage` outcomes; the latter two must be excluded from training and reported separately. Every model feature carries unit, period, source, collection date, verification status, and prediction cutoff. Protected attributes are audit-only. Splits are chronological.
