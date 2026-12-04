"""Build a source-only ZIP while excluding secrets, data, environments, and generated files."""

from __future__ import annotations

import sys
import zipfile
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
EXCLUDED_DIRS = {
    ".git", ".venv", "venv", "node_modules", "__pycache__", ".pytest_cache",
    ".mypy_cache", ".ruff_cache", "dist", "build", "data", "models", "var",
    "mlruns", "mlflow-data", "coverage",
}
EXCLUDED_SUFFIXES = {".pyc", ".pyo", ".joblib", ".pkl", ".sqlite", ".db", ".zip", ".pem", ".key", ".p12"}


def excluded(path: Path) -> bool:
    relative = path.relative_to(PROJECT_ROOT)
    if any(part in EXCLUDED_DIRS for part in relative.parts[:-1]):
        return True
    if path.name == ".env" or (path.name.startswith(".env.") and path.name != ".env.example"):
        return True
    if path.suffix.lower() in EXCLUDED_SUFFIXES:
        return True
    if path.name.lower() in {"credentials.json", "secrets.json", "id_rsa"}:
        return True
    return False


def create_archive(destination: Path) -> tuple[int, int]:
    destination = destination.resolve()
    destination.parent.mkdir(parents=True, exist_ok=True)
    files = sorted(path for path in PROJECT_ROOT.rglob("*") if path.is_file() and not excluded(path))
    prefix = PROJECT_ROOT.name
    with zipfile.ZipFile(destination, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=8) as archive:
        for path in files:
            archive.write(path, Path(prefix) / path.relative_to(PROJECT_ROOT))
    with zipfile.ZipFile(destination) as archive:
        names = archive.namelist()
        forbidden = [
            name for name in names
            if any(part in EXCLUDED_DIRS for part in Path(name).parts[1:-1])
            or Path(name).suffix.lower() in EXCLUDED_SUFFIXES
            or Path(name).name == ".env"
        ]
        if forbidden:
            destination.unlink(missing_ok=True)
            raise RuntimeError(f"Archive contains excluded paths: {forbidden}")
    return len(files), destination.stat().st_size


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: python scripts/build_distribution.py <output.zip>")
    target = Path(sys.argv[1])
    if not target.is_absolute():
        target = PROJECT_ROOT / target
    file_count, size_bytes = create_archive(target)
    print(f"Created {target} with {file_count} source files ({size_bytes} bytes).")
