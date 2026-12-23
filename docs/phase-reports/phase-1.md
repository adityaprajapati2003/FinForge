# Phase 1 Report — Real Dataset and Label

## 1. What Changed (Files)
- Updated [label_definition.yaml](file:///D:/FinForge/ml/configs/label_definition.yaml) to v2 (`qualifying_next_round_within_horizon`, 365-day horizon, censoring-aware).
- Created [build_followon_dataset.py](file:///D:/FinForge/ml/src/ingestion/build_followon_dataset.py):
  - Accepts any real rounds CSV (`--input`) or generates a reproducible synthetic dev rounds dataset (`--synthetic-dev`).
  - Produces one snapshot per `(startup_id, round_date t)` using only features known at or before `t`.
  - Labels rows with `1` if a qualifying next equity round occurs in `(t, t + 365d]`, `0` otherwise when fully observed, and marks/excludes right-censored rows whose window extends past `dataset_end`.
- Generated `data/processed/followon_snapshots_synthetic.csv` and [phase-1-data-report.json](file:///D:/FinForge/docs/phase-reports/phase-1-data-report.json).

## 2. Candidate Indian Datasets & Licence Review
Reviewed from [data-source-catalog.md](file:///D:/FinForge/docs/data-ecosystem/data-source-catalog.md):
- `fliarbi/indian-startup-funding` (Hugging Face): **`cc-by-nc-4.0` (Non-Commercial — academic only)**. Excluded from commercial training/import per licence rules.
- `fliarbi/global-startup-funding` (Hugging Face): **`cc-by-nc-4.0` (Non-Commercial — academic only)**. Excluded.
- `IIT Madras CREST`: portal registration required; not bulk-downloaded.
- `World Bank India Macro` (45 rows) & `SEC EDGAR sample` (50 rows): explicitly excluded as training data (too small / wrong unit of observation).

## 3. Evidence (Reproducible Snapshot Stats — Synthetic Dev Only)
> **Notice:** `synthetic data, not real-world performance`.
- Total snapshots: **629** (320 startups, 2019–2025)
- Usable snapshots: **594** (`163` positive, `431` negative, positive rate **27.44%**)
- Right-censored excluded: **35** (**5.56%**)
- Sectors: `b2b_saas` (130), `insurtech` (121), `lending` (116), `payments` (117), `wealth` (145)
- Years: `2019` (66), `2020` (106), `2021` (115), `2022` (118), `2023` (113), `2024` (77), `2025` (34)

## 4. Deviations / Proposed Extras
- No commercially licensed real-world Indian startup rounds CSV is present on disk, so the pipeline was executed on a clearly labelled synthetic rounds dataset (`synthetic: true`) rather than misrepresenting CC BY-NC or sample datasets. Dropping in a commercially licensed rounds CSV runs cleanly via `--input <path>`.

## 5. Motive Check
1. **Funding probability (12m):** Label & snapshot builder ready (synthetic dev only). Separate & honest.
2. **Founder readiness:** Separate deterministic checklist. Honest.
3. **Investor compatibility:** Separate rule-based ranker. Honest.
