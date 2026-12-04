# Architecture and data boundaries

## Application responsibilities

- **React/Vite frontend:** public introduction at `/`, session-scoped JWT auth, role-gated founder/investor pages, charts, upload forms, and API error states. The public demo contains only clearly labeled generated examples.
- **FastAPI:** validation, authentication, authorization, consent gates, request/response contracts, API documentation at `/docs`, and user-facing asynchronous job state.
- **PostgreSQL:** source of truth for users, roles, founder profiles, startup profiles, funding events, investor preferences and ranked match snapshots, consent history, prediction jobs/results, pitch-deck metadata, and notifications. SQLAlchemy 2 models and Alembic migrations manage schema and indexes. `db/schema.sql` records the relational shape for inspection; migrations are the deploy-time mechanism.
- **MongoDB:** document-shaped raw ingestions and extraction artifacts only. It is not authoritative for relational entities. The adapter creates indexes on artifact owner and market-series key; the development seed writes a small generated market-series fixture with an explicit synthetic-data notice.
- **Redis/Celery:** Redis transports asynchronous scoring tasks. Job state/result remains in PostgreSQL. The worker fails closed if a compatible model, explanation background, or provenance-valid feature set is unavailable.
- **File storage:** pitch-deck bytes live in a mounted file volume, outside PostgreSQL and MongoDB. PostgreSQL retains owner, type, status, size, and storage key.
- **MLflow:** local Compose tracking server stores experiment metadata/artifacts in its own volume. Model and calibrator files live in a separate shared model volume.

## Cross-store operations

No cross-database atomic transaction is claimed. Exports gather PostgreSQL rows, MongoDB artifacts, and uploaded files; if a dependent store fails, the API returns an explicit incomplete-export error. Erasure deletes Mongo documents and files before committing PostgreSQL deletion. If an earlier operation fails, the API reports incomplete erasure and logs the failure; operators must inspect and retry rather than treating it as success. A failure after a prior store deletion can leave a partial erasure and requires operational reconciliation.

Schema evolution is managed by Alembic (`backend/migrations`); relational indexes are declared in SQLAlchemy models and migrations. MongoDB indexes are created idempotently by the document-store adapter. `db/schema.sql` records the relational shape for inspection; Alembic is the deploy-time relational migration mechanism.

## API security

JWT tokens identify a user and role. Founder data is owner-only by default; investors see only startup fields explicitly made public with current `profile_discovery` consent. Investor matches use explicit preferences and do not expose private founder profiles. Every sensitive workflow has purpose-specific consent gates. Upload extension, MIME, size, and file signature are validated; bytes are stored under opaque generated keys. Secrets are environment-provided and must not be committed.

## Retention and rights

`RETENTION_DAYS` is documented as the retention target for future scheduled cleanup; current implementation exposes user-requested export/erasure but does not run an automatic purge scheduler. Export includes profile/consent/job/notification metadata, MongoDB owner documents, and base64-encoded uploaded files. Erasure covers those same stores. A privacy/legal review is required before real-world use. This is not legal advice or a compliance certification.
