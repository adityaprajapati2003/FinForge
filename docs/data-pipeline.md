# Data pipeline

## Inputs and provenance status

At implementation time, the workspace and session Library had no starter project, `Predictive_Analytics_and_Capital_Formation.pdf`, supplied JSON dataset, or reference screenshot. No external market facts, real-data schema, permitted-use basis, or model findings are claimed. Place any future authorized JSON source under `data/raw/`; this directory is ignored by Git and excluded from the distributable archive.

## Repeatable JSON-to-CSV conversion

From the project root:

```powershell
python -m pip install -r ml/requirements.txt
python -m ml.src.ingestion.json_to_csv data\raw\input.json data\processed
```

The converter supports a top-level array of objects, an object containing a `records`, `data`, or `items` array, or a single object. Nested fields are flattened with dot separators. It preserves the input, writes a CSV and a companion `.validation.json` report, and reports record count, field schema, per-column missingness, duplicate rows, detected date ranges, date parsing errors, and conversion errors. It does not silently drop records or impute fields. Invalid JSON produces a report and a non-zero failure.

## Labels and censoring

The only funding-event label specification is `ml/configs/label_definition.yaml`. It identifies qualifying external equity types, the observation cutoff, coverage bounds, fixed horizon, and output classes. Label construction returns the positive/negative outcomes only when full horizon coverage is known; censored windows and unknown coverage have separate exclusion values, are reported independently, and are never converted to negative examples.

## Feature provenance and leakage controls

Feature descriptors require `unit`, `period`, `source`, `collected_date`, `verification_status`, and `prediction_cutoff`. A feature collected after its prediction cutoff is rejected. Protected attributes including gender, age band, and region are audit-only and blocked from model feature names. Train, calibration, and test windows are ordered chronologically; isotonic calibration uses only the later validation window.

## Synthetic development data

`ml/src/synthetic/generate.py` creates founders, startups, funding rounds, and market series with deterministic seed, missing values, short/censored coverage windows, unknown coverage, and a deliberately imbalanced funding-event rate. Generated data is for engineering tests and demos only. Every metric, report, chart, and demo outcome derived from it must visibly include the exact text **“synthetic data, not real-world performance”**. It is not an estimate of actual Indian market rates.
