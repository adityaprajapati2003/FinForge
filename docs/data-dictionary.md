# Data dictionary

## PostgreSQL transactional entities

| Entity | Important fields | Notes |
|---|---|---|
| User | id, email, password_hash, role, created_at | Password is PBKDF2-derived; API never returns the hash. Role is founder or investor. |
| FounderProfile | user_id, display_name, contact_data | Owner-only profile data. |
| Startup | founder_id, stage, subsector, geography, raise_amount, thesis, profile_visibility, evidence | Private by default. Sharing requires public visibility and current profile-discovery consent. |
| FundingEvent | startup_id, amount, currency, instrument, announced_at, source, verification_status | Historical funding facts with source and verification state; not a prediction label by itself. |
| InvestorPreference | stages, subsectors, geographies, ticket_min/max, thesis_terms | Explicit matching constraints; no probability semantics. |
| InvestorMatch | investor_id, startup_id, compatibility_score, criteria, reasons, computed_at | Persisted compatibility-ranking snapshot, not probability of investment. |
| Consent | user_id, purpose, granted, recorded_at | Append-only grant/withdrawal events; latest purpose-specific state gates processing. |
| PredictionJob | user_id, startup_id, status, result, error_code, created_at | Queue/job source of truth. Result separates probability and readiness. |
| PitchDeck | user_id, filename, storage_key, content_type, size_bytes, status | File bytes are in file storage, not in either database. |
| Notification | user_id, title, body, read, created_at | Per-user notification and read state. |

## MongoDB document-shaped data

`artifacts` stores flexible extraction artifacts/raw documents and includes `owner_user_id` for export/erasure. The seeded `market_series` collection is demo-only and records its generated-data provenance. Relational account, preference, consent, job, match, and notification entities are never duplicated as MongoDB sources of truth.

## ML feature contract

Each feature has a model-facing `name` and `value`, plus unit, period, source, collection date, verification status, and prediction cutoff. Numeric encoding and source-specific transformation must be documented before training. Protected audit attributes are kept outside the model feature matrix.

## Input data quality

The JSON converter's validation report defines each actual incoming schema; no supplied data was present to describe. Nulls remain null. Duplicates are reported and retained in the CSV; conversion errors are emitted in the report and cause a visible failure.
