# FinForge Internal Operations Runbook

**Updated:** 2026-12-20  
**Scope:** Internal Docker Compose stack (PostgreSQL 16, MongoDB 7, Redis 7.4, FastAPI, Celery worker, Nginx/React frontend, MLflow).

## 1. Safe Backup Procedure
Run from the repo root (non-destructive; writes timestamped dumps + SHA-256 `manifest.json` to gitignored `var/backups/<UTC_TIMESTAMP>/`):

```powershell
python scripts/backup_databases.py
```

Outputs:
- `postgres.dump` (`pg_dump -Fc`)
- `mongodb.archive.gz` (`mongodump --archive --gzip`)
- `manifest.json` (byte sizes + SHA-256 checksums)

## 2. Verified Disposable Restore Procedure (PostgreSQL)
Always test restoration into a **disposable** database first — never overwrite the live `fundability` DB during verification:

```powershell
docker compose exec -T postgres psql -U fundability -d postgres -c "CREATE DATABASE finforge_restore_test;"
Get-Content -Raw -Encoding Byte var/backups/<STAMP>/postgres.dump | ... # or mount/copy dump into container /tmp
docker compose cp var/backups/<STAMP>/postgres.dump postgres:/tmp/restore_test.dump
docker compose exec -T postgres pg_restore -U fundability -d finforge_restore_test --no-owner --no-privileges /tmp/restore_test.dump
docker compose exec -T postgres psql -U fundability -d finforge_restore_test -t -A -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';"
docker compose exec -T postgres rm -f /tmp/restore_test.dump
docker compose exec -T postgres psql -U fundability -d postgres -c "DROP DATABASE finforge_restore_test;"
```

MongoDB restore (into a separate temp database name via `--nsFrom/--nsTo` when testing):
```powershell
docker compose cp var/backups/<STAMP>/mongodb.archive.gz mongodb:/tmp/restore_test.archive.gz
docker compose exec -T mongodb sh -c 'mongorestore --username "${MONGO_INITDB_ROOT_USERNAME:-fundability}" --password "${MONGO_INITDB_ROOT_PASSWORD}" --authenticationDatabase admin --archive=/tmp/restore_test.archive.gz --gzip --nsFrom="fundability.*" --nsTo="fundability_restore_test.*"'
docker compose exec -T mongodb rm -f /tmp/restore_test.archive.gz
```

## 3. Worker Reliability & Job Recovery
- **Celery config:** `backend/app/workers/celery_app.py` (`worker_prefetch_multiplier=1`, `visibility_timeout=900`), Docker `healthcheck` (`celery inspect ping`), `restart: unless-stopped`, `--concurrency=2`.
- **Idempotency:** Universal Ingestion jobs delete prior rows scoped by `ingestion_job_id` before re-inserting, and failed jobs support `POST /api/v1/ingestion/jobs/{id}/retry`. Document analysis jobs support `POST /api/v1/investors/me/document-analyses/{id}/retry`.
- **Monitoring endpoints:**
  - Public liveness: `GET /health`
  - Authenticated internal diagnostics (no secrets): `GET /api/v1/health/details` (PostgreSQL, MongoDB, Redis, ML model metadata, AI provider status)
  - ML output separation snapshot: `GET /api/v1/ml/status`
  - AI provider probe: `GET /api/v1/ai/status?check_health=true`

## 4. Schema Source of Truth
- Alembic migrations under `backend/migrations/versions/` are the single source of truth (current head: `0021_legal_document_vault`, **48 tables**).
- `db/schema.sql` is a regenerated read-only snapshot of live PostgreSQL (`pg_dump --schema-only --no-owner --no-privileges`).
