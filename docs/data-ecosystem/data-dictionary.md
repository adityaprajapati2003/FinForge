# FinForge — Data Dictionary & Provenance Contract

All external and demo records are stored in `external_datasets` and `external_records` (migration `0016_data_ecosystem`), strictly separated from real user tables (`users`, `startups`, `investor_investment_transactions`, `investor_valuations`).

## Provenance Fields on `external_records`
- `source_id`, `source_name`, `source_url`: Origin identifier and attribution URL.
- `external_record_id`: Source-native identifier for idempotent deduplication (`uq_ext_record_ver`).
- `licence`: Explicit licence string (e.g. `CC BY 4.0`, `US Public Domain`, `Synthetic Demo (FinForge)`).
- `dataset_version`: Version tag for reproducibility.
- `record_type`: Entity type (`macro_indicator`, `public_company`, `demo_startup`, `demo_investor`, `demo_funding_round`).
- `data_classification`: `public_external` | `synthetic_demo` | `research_training`.
- `amount_inr`, `original_amount`, `original_currency`: Normalized INR amount alongside original currency.
- `imported_at`, `last_updated_at`: UTC timestamps.
