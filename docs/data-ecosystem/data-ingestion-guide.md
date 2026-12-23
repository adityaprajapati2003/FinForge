# FinForge — Data Ingestion Guide

## Supported Formats
- CSV (`.csv`), JSON (`.json`), Parquet (`.parquet` when `pyarrow`/`fastparquet` is installed).
- Operator/Admin upload endpoint: `POST /api/v1/data-ecosystem/import`.

## Quality & Deduplication
- Quality score is computed as percentage completeness of required provenance fields.
- Deduplication enforces uniqueness on `(source_id, external_record_id, dataset_version)`.
- Non-commercial (`NC`) licences are blocked from commercial export (`GET /api/v1/data-ecosystem/datasets/{id}/export` returns HTTP 403).
