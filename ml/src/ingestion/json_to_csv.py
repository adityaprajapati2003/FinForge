"""Convert supplied JSON records to CSV and emit a non-destructive validation report."""

from __future__ import annotations

import json
import argparse
from pathlib import Path
from typing import Any

import pandas as pd


def _records(value: Any) -> list[dict[str, Any]]:
    if isinstance(value, list) and all(isinstance(item, dict) for item in value):
        return value
    if isinstance(value, dict):
        for key in ("records", "data", "items"):
            nested = value.get(key)
            if isinstance(nested, list) and all(isinstance(item, dict) for item in nested):
                return nested
        return [value]
    raise ValueError("JSON root must be an object or an array of objects")


def convert_json_to_csv(source: Path, output_dir: Path) -> dict[str, Any]:
    """Write one CSV and a JSON report; never modify or remove the source file."""
    source = source.resolve()
    output_dir = output_dir.resolve()
    if not source.is_file() or source.suffix.lower() != ".json":
        raise ValueError("source must be an existing JSON file")
    output_dir.mkdir(parents=True, exist_ok=True)

    try:
        with source.open("r", encoding="utf-8") as handle:
            data = json.load(handle)
        records = _records(data)
        frame = pd.json_normalize(records, sep=".")
        if frame.empty:
            raise ValueError("JSON contains no records")
        date_columns = [
            column for column in frame.columns
            if column.lower() in {"date", "created_at", "updated_at", "funding_date", "collected_at"}
            or column.lower().endswith(("_date", "_at"))
        ]
        date_ranges: dict[str, dict[str, str | None]] = {}
        conversion_errors: dict[str, int] = {}
        for column in date_columns:
            parsed = pd.to_datetime(frame[column], errors="coerce", utc=True)
            conversion_errors[column] = int((frame[column].notna() & parsed.isna()).sum())
            valid = parsed.dropna()
            date_ranges[column] = {
                "min": valid.min().isoformat() if not valid.empty else None,
                "max": valid.max().isoformat() if not valid.empty else None,
            }
        csv_path = output_dir / f"{source.stem}.csv"
        report_path = output_dir / f"{source.stem}.validation.json"
        frame.to_csv(csv_path, index=False)
        report = {
            "source_file": source.name,
            "source_preserved": source.exists(),
            "record_count": int(len(frame)),
            "columns": list(frame.columns),
            "missingness": {
                column: {
                    "missing_count": int(frame[column].isna().sum()),
                    "missing_fraction": float(frame[column].isna().mean()),
                }
                for column in frame.columns
            },
            "duplicate_rows": int(frame.duplicated().sum()),
            "date_ranges_utc": date_ranges,
            "date_conversion_errors": conversion_errors,
            "conversion_errors": [],
            "csv_file": csv_path.name,
        }
        report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
        return report
    except (OSError, json.JSONDecodeError, ValueError, TypeError) as error:
        report = {
            "source_file": source.name,
            "source_preserved": source.exists(),
            "conversion_errors": [str(error)],
        }
        output_dir.mkdir(parents=True, exist_ok=True)
        (output_dir / f"{source.stem}.validation.json").write_text(
            json.dumps(report, indent=2), encoding="utf-8"
        )
        raise ValueError(f"JSON conversion failed; see validation report: {error}") from error


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output_dir", type=Path)
    args = parser.parse_args()
    print(json.dumps(convert_json_to_csv(args.source, args.output_dir), indent=2))
