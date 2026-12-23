"""Non-destructive backup helper for FinForge PostgreSQL and MongoDB (Docker Compose).

Creates timestamped dumps + SHA-256 checksum manifest inside var/backups/ (gitignored).
Never deletes existing backups or modifies live databases.

Usage:
  python scripts/backup_databases.py
"""

from __future__ import annotations

import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> None:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out_dir = Path("var/backups") / stamp
    out_dir.mkdir(parents=True, exist_ok=True)

    pg_dump = out_dir / "postgres.dump"
    with pg_dump.open("wb") as fh:
        subprocess.run(
            [
                "docker", "compose", "exec", "-T", "postgres",
                "sh", "-c", 'pg_dump -U "${POSTGRES_USER:-fundability}" -Fc "${POSTGRES_DB:-fundability}"',
            ],
            stdout=fh,
            check=True,
        )

    mongo_dump = out_dir / "mongodb.archive.gz"
    with mongo_dump.open("wb") as fh:
        subprocess.run(
            [
                "docker", "compose", "exec", "-T", "mongodb",
                "sh", "-c",
                'mongodump --username "${MONGO_INITDB_ROOT_USERNAME:-fundability}" '
                '--password "${MONGO_INITDB_ROOT_PASSWORD}" --authenticationDatabase admin '
                '--db "${MONGO_INITDB_DATABASE:-fundability}" --archive --gzip',
            ],
            stdout=fh,
            check=True,
        )

    manifest = {
        "created_at_utc": stamp,
        "files": {
            pg_dump.name: {"bytes": pg_dump.stat().st_size, "sha256": _sha256(pg_dump)},
            mongo_dump.name: {"bytes": mongo_dump.stat().st_size, "sha256": _sha256(mongo_dump)},
        },
        "restore_note": (
            "PostgreSQL: pg_restore --clean --if-exists -d <target_db> postgres.dump | "
            "MongoDB: mongorestore --archive=mongodb.archive.gz --gzip"
        ),
    }
    manifest_path = out_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
