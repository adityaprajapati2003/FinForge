"""Universal Data Processing, Intelligent Profiling, Semantic Mapping & Multi-Module Routing Engine.

Supports:
- CSV (.csv) — streaming with delimiter sniffing & encoding fallback
- Excel (.xlsx, .xls) — multi-sheet discovery & streaming read_only mode (.xlsx)
- JSON (.json) — array of objects, wrapped collections, single objects
- JSONL / NDJSON (.jsonl, .ndjson) — true line-by-line streaming
- Parquet (.parquet) — chunked streaming via PyArrow iter_batches
- ZIP (.zip) — safe archive inspection (path-traversal & zip-bomb guards) with multi-file entity breakdown
- PDF (.pdf) — reuses PyMuPDF + Tesseract OCR extraction to classify pitch decks, business plans, or financial summaries

Format-specific row limits replace the legacy blanket 5,000-row monthly CSV cap:
- Monthly/aggregated sales summaries: up to 50,000 rows
- Transaction-level logs (CSV/JSONL/Parquet): up to 2,000,000 rows (streaming + Celery background job)
- Excel sheets (.xlsx/.xls): up to 500,000 rows per sheet
- JSON array files: up to 500,000 rows
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import re
import zipfile
from collections import Counter
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Callable, Iterator

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models import (
    DataIngestionJob,
    FounderDataEntity,
    FounderTransaction,
    FounderTransactionAggregate,
    StartupMilestone,
)
from app.services.document_analysis import extract_document_with_metadata
from app.services.sales_csv import (
    _detect_date_format,
    inspect_sales_csv,
    parse_period_value,
)

UNIT_MULTIPLIERS: dict[str, Decimal] = {
    "INR": Decimal("1"),
    "AS_REPORTED": Decimal("1"),
    "USD": Decimal("1"),
    "INR_THOUSAND": Decimal("1000"),
    "INR_LAKH": Decimal("100000"),
    "INR_CRORE": Decimal("10000000"),
}
from app.services.storage import resolve_upload_path

SUPPORTED_EXTENSIONS = {".csv", ".xlsx", ".xls", ".json", ".jsonl", ".ndjson", ".parquet", ".zip", ".pdf"}

FORMAT_ROW_LIMITS: dict[str, int] = {
    "csv": 2_000_000,
    "jsonl": 2_000_000,
    "ndjson": 2_000_000,
    "parquet": 2_000_000,
    "xlsx": 500_000,
    "xls": 500_000,
    "json": 500_000,
    "zip": 2_000_000,
    "pdf": 1_000,
}

MAX_ZIP_ENTRIES = 50
MAX_ZIP_UNCOMPRESSED_BYTES = 500 * 1024 * 1024  # 500 MB safety cap
MAX_ZIP_COMPRESSION_RATIO = 100.0
ASYNC_ROW_THRESHOLD = 25_000
ASYNC_BYTE_THRESHOLD = 5 * 1024 * 1024  # 5 MB
PROFILE_SAMPLE_ROWS = 2_000
PREVIEW_DISPLAY_ROWS = 10
INSERT_BATCH_SIZE = 20_000

DESTINATION_CATALOG: dict[str, dict[str, str]] = {
    "monthly_sales_summary": {
        "destination": "Company Sales / Financial Analytics",
        "route": "/founder/dashboard",
        "description": "Aggregated monthly/quarterly/yearly financial summary feeding Dashboard KPIs and AI Financial Analyst.",
    },
    "sales_transactions": {
        "destination": "Transaction Data / Sales Analytics",
        "route": "/founder/documents",
        "description": "Individual transaction records stored separately from monthly Sales CSV with precomputed monthly/FY aggregates.",
    },
    "customer_records": {
        "destination": "Customer Analytics",
        "route": "/founder/documents",
        "description": "Customer directory and account records stored in structured founder data entities.",
    },
    "customer_activity": {
        "destination": "Customer Growth & Retention",
        "route": "/founder/documents",
        "description": "Customer activity, churn, cohort, and retention records.",
    },
    "expenses_costs": {
        "destination": "Financial Analytics (Expenses)",
        "route": "/founder/documents",
        "description": "Operating expenses, payroll, vendor bills, and cost breakdown records.",
    },
    "milestones": {
        "destination": "Founder Workspace / Milestones",
        "route": "/founder/profile",
        "description": "Company milestones and progress updates synced to the existing Startup Milestones module.",
    },
    "pitch_deck": {
        "destination": "Documents / Pitch Deck Reviewer",
        "route": "/founder/agent",
        "description": "PDF pitch deck routed for Pitch Deck Reviewer analysis.",
    },
    "business_plan": {
        "destination": "Documents / Business Analysis",
        "route": "/founder/documents",
        "description": "Startup idea or business plan document routed for structured analysis.",
    },
    "market_research": {
        "destination": "Market Research",
        "route": "/founder/agent",
        "description": "Market sizing, benchmarks, and competitor research records.",
    },
    "investor_info": {
        "destination": "Investor Navigator (Consent Review Staging)",
        "route": "/founder/investors",
        "description": "Investor reference records staged for review without bypassing platform consent rules.",
    },
    "unknown": {
        "destination": "Review / Mapping Required",
        "route": "/founder/documents",
        "description": "Unrecognized or ambiguous schema staged for manual classification and mapping.",
    },
}

# Semantic field aliases used for intelligent column mapping
SEMANTIC_ALIASES: dict[str, set[str]] = {
    "tx_ref": {
        "transaction_id", "tx_id", "txn_id", "order_id", "invoice_id", "payment_id",
        "receipt_id", "reference_id", "txn_ref", "trans_id", "bill_id",
    },
    "date": {
        "date", "period", "month", "period_date", "period_month", "reporting_period",
        "transaction_date", "tx_date", "txn_date", "order_date", "payment_date",
        "created_at", "timestamp", "invoice_date", "activity_date", "expense_date",
        "bill_date", "target_date", "milestone_date", "as_of_date", "quarter", "year",
    },
    "amount": {
        "revenue", "total_revenue", "sales", "total_sales", "monthly_sales",
        "gross_revenue", "net_sales", "amount", "amount_inr", "total_amount",
        "revenue_amount", "turnover", "income", "gmv", "arr", "mrr", "price",
        "order_value", "payment_amount", "tx_amount", "expense_amount", "cost",
        "operating_cost", "total_cost", "spend", "value", "check_size",
    },
    "operating_revenue": {"operating_revenue", "op_revenue", "core_revenue"},
    "operating_cost": {"operating_cost", "op_cost", "opex", "operating_expenses", "total_expense", "expenses"},
    "profit_after_tax": {"profit_after_tax", "pat", "net_profit", "net_income", "profit"},
    "profit_margin": {"profit_margin", "net_margin", "pat_margin", "margin_pct"},
    "gross_revenue": {"gross_revenue", "gross_sales"},
    "net_sales": {"net_sales", "net_revenue"},
    "retention_rate": {"retention_rate", "customer_retention", "retention_pct", "retention", "cohort_retention"},
    "churn_rate": {"churn_rate", "churn_pct", "churn"},
    "transactions_count": {"transactions", "transaction_count", "monthly_transactions", "orders_count", "tx_count"},
    "customers_count": {"customers", "active_customers", "customers_served", "customer_count", "total_customers"},
    "customer_ref": {
        "customer_id", "customer_name", "client_id", "client_name", "user_id",
        "account_id", "buyer_id", "email", "customer_email", "company",
    },
    "category": {
        "category", "expense_category", "segment", "product", "sku", "channel",
        "sector", "industry", "vertical", "department", "type", "subsector",
    },
    "currency": {"currency", "ccy", "curr", "currency_code"},
    "status": {"status", "tx_status", "payment_status", "state", "stage"},
    "title": {"title", "milestone", "milestone_title", "name", "investor_name", "firm_name", "fund_name", "name_of_company"},
    "description": {"description", "notes", "summary", "details", "comment", "thesis"},
    "is_synthetic": {"is_synthetic", "synthetic", "is_demo", "demo_flag", "data_classification"},
}

TX_INDICATOR_HEADERS = {
    "transaction_id", "tx_id", "txn_id", "order_id", "invoice_id",
    "payment_id", "receipt_id", "trans_id", "transaction_date", "order_date", "payment_date",
}
EXPENSE_INDICATOR_HEADERS = {
    "expense_id", "expense_category", "expense_amount", "expense_date", "vendor",
    "vendor_name", "bill_id", "bill_date", "cost_center", "payroll", "spend", "opex",
}
CUSTOMER_INDICATOR_HEADERS = {
    "customer_id", "customer_name", "customer_email", "signup_date", "plan",
    "ltv", "mrr", "subscription_status", "client_id", "client_name",
}
ACTIVITY_INDICATOR_HEADERS = {
    "retention_rate", "churn_rate", "cohort", "cohort_month", "active_users",
    "dau", "mau", "sessions", "activity_date", "login_count", "repeat_rate",
}
MILESTONE_INDICATOR_HEADERS = {
    "milestone", "milestone_title", "milestone_date", "target_date", "deliverable",
    "kpi_target", "completion_status", "progress_pct",
}
MARKET_INDICATOR_HEADERS = {
    "market_size", "tam", "sam", "som", "competitor", "benchmark", "cagr",
    "market_share", "region", "growth_rate", "source_url", "survey_score",
}
INVESTOR_INDICATOR_HEADERS = {
    "investor_name", "fund_name", "firm_name", "check_size", "min_check",
    "max_check", "investment_stage", "thesis", "portfolio_count", "lp_type", "partner_name",
}
MONTHLY_SUMMARY_HEADERS = {
    "period", "month", "gross_revenue", "net_sales", "operating_revenue",
    "operating_cost", "profit_after_tax", "profit_margin", "customers_served",
    "monthly_transactions", "retention_rate", "revenue",
}

SYNTHETIC_TRUE_VALUES = {"true", "1", "yes", "synthetic", "demo", "synthetic_demo", "mock", "sample"}
AMBIGUOUS_REVENUE_HEADERS = {"amount", "value", "total", "metric"}


class IngestionError(ValueError):
    """Structured user-facing ingestion error with safe alternative suggestion."""

    def __init__(self, message: str, *, error_code: str = "INGESTION_ERROR", suggestion: str = ""):
        super().__init__(message)
        self.error_code = error_code
        self.suggestion = suggestion


def _norm_header(name: Any) -> str:
    text = str(name or "").replace("\ufeff", "").strip().lower()
    text = re.sub(r"[^a-z0-9]+", "_", text).strip("_")
    return text


def detect_file_format(filename: str) -> str:
    ext = Path(filename or "").suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise IngestionError(
            f"Unsupported file format '{ext or 'unknown'}'.",
            error_code="UNSUPPORTED_FORMAT",
            suggestion="Upload CSV, Excel (.xlsx/.xls), JSON, JSONL, Parquet, ZIP (containing supported data files), or PDF.",
        )
    return ext.lstrip(".")


def compute_sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def fiscal_year_for_period(period_month: str) -> str:
    """Return Indian FY label (Apr-Mar), e.g., 2025-04 -> FY26, 2026-03 -> FY26."""
    year = int(period_month[:4])
    month = int(period_month[5:7])
    fy_end = year + 1 if month >= 4 else year
    return f"FY{fy_end % 100:02d}"


def parse_number_decimal(raw: Any, *, unit: str = "INR") -> tuple[Decimal | None, str | None]:
    """Parse monetary/numeric strings preserving Decimal precision.

    Handles:
    - Indian grouping: ₹12,50,000.50
    - US/UK grouping: $1,234.56
    - European grouping: 1.234,56
    - Parentheses negatives: (1,250.00)
    - Inline unit suffixes: Cr / Crore / L / Lakh / K / Thousand
    """
    if raw is None:
        return None, None
    if isinstance(raw, Decimal):
        return (raw * UNIT_MULTIPLIERS.get(unit, Decimal("1"))).quantize(Decimal("0.01")), None
    if isinstance(raw, (int, float)) and not isinstance(raw, bool):
        if raw != raw:  # NaN
            return None, None
        return (Decimal(str(raw)) * UNIT_MULTIPLIERS.get(unit, Decimal("1"))).quantize(Decimal("0.01")), None

    text = str(raw).strip()
    if not text or text.lower() in {"na", "n/a", "null", "none", "-", "--"}:
        return None, None

    negative = False
    if text.startswith("(") and text.endswith(")"):
        negative = True
        text = text[1:-1].strip()

    inline_currency = None
    lower = text.lower()
    if "₹" in text or re.search(r"\b(rs\.?|inr)\b", lower):
        inline_currency = "INR"
    elif "$" in text or re.search(r"\busd\b", lower):
        inline_currency = "USD"
    elif "€" in text or re.search(r"\beur\b", lower):
        inline_currency = "EUR"
    elif "£" in text or re.search(r"\bgbp\b", lower):
        inline_currency = "GBP"

    multiplier = UNIT_MULTIPLIERS.get(unit, Decimal("1"))
    if re.search(r"\b(cr|crore|crores)\b", lower):
        multiplier = Decimal("10000000")
    elif re.search(r"\b(lakh|lakhs|lac|lacs)\b", lower):
        multiplier = Decimal("100000")
    elif re.search(r"\b(k|thousand|thousands)\b", lower):
        multiplier = Decimal("1000")

    cleaned = re.sub(r"[₹$€£]|(?i:\b(rs\.?|inr|usd|eur|gbp|cr|crore|crores|lakh|lakhs|lac|lacs|thousand|thousands|k)\b)", "", text)
    cleaned = cleaned.replace(" ", "").strip()
    if not cleaned:
        return None, inline_currency

    # Handle European decimal separator: e.g. 1.234,56 or 123,45
    if "," in cleaned and "." in cleaned:
        if cleaned.rfind(",") > cleaned.rfind("."):
            cleaned = cleaned.replace(".", "").replace(",", ".")
        else:
            cleaned = cleaned.replace(",", "")
    elif "," in cleaned:
        parts = cleaned.split(",")
        if len(parts) == 2 and len(parts[1]) in {1, 2}:
            cleaned = cleaned.replace(",", ".")
        else:
            cleaned = cleaned.replace(",", "")

    try:
        dec = Decimal(cleaned)
    except InvalidOperation:
        return None, inline_currency
    if negative:
        dec = -dec
    return (dec * multiplier).quantize(Decimal("0.01")), inline_currency


def parse_tx_datetime(raw: Any, *, date_format: str = "") -> datetime:
    """Parse date/datetime string into a UTC-aware datetime."""
    if isinstance(raw, datetime):
        return raw if raw.tzinfo else raw.replace(tzinfo=timezone.utc)
    if hasattr(raw, "year") and hasattr(raw, "month") and hasattr(raw, "day"):
        return datetime(raw.year, raw.month, raw.day, tzinfo=timezone.utc)
    text = str(raw or "").strip()
    if not text:
        raise ValueError("Missing date")

    # Fast ISO path for large transaction streams
    if len(text) >= 10 and text[4] == "-" and text[7] == "-":
        try:
            iso = text.replace("Z", "+00:00")
            if "T" in iso or " " in iso:
                dt = datetime.fromisoformat(iso)
                return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
            return datetime(int(text[0:4]), int(text[5:7]), int(text[8:10]), tzinfo=timezone.utc)
        except ValueError:
            pass

    period = parse_period_value(text, date_format=date_format)
    return datetime(int(period[:4]), int(period[5:7]), 1, tzinfo=timezone.utc)


def _list_excel_sheets(path: Path, file_format: str) -> list[str]:
    if file_format == "xlsx":
        try:
            import openpyxl
        except ImportError as exc:
            raise IngestionError(
                "Excel (.xlsx) support library is not installed.",
                error_code="DEPENDENCY_MISSING",
                suggestion="Convert the sheet to CSV or install openpyxl.",
            ) from exc
        try:
            wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
            names = list(wb.sheetnames)
            wb.close()
            return names
        except Exception as exc:
            raise IngestionError(
                f"Could not open Excel workbook: {exc}",
                error_code="CORRUPTED_FILE",
                suggestion="Verify the .xlsx file is not password-protected or corrupted, or export it as CSV.",
            ) from exc
    if file_format == "xls":
        try:
            import xlrd
        except ImportError as exc:
            raise IngestionError(
                "Legacy Excel (.xls) support library is not installed.",
                error_code="DEPENDENCY_MISSING",
                suggestion="Save the file as .xlsx or CSV and upload again.",
            ) from exc
        try:
            book = xlrd.open_workbook(str(path), on_demand=True)
            names = list(book.sheet_names())
            book.release_resources()
            return names
        except Exception as exc:
            raise IngestionError(
                f"Could not open legacy .xls workbook: {exc}",
                error_code="CORRUPTED_FILE",
                suggestion="Check whether the file is encrypted or corrupted, or re-save as .xlsx/CSV.",
            ) from exc
    return []


def inspect_zip_archive(path: Path) -> dict[str, Any]:
    """Safely inspect a ZIP file with zip-bomb and path-traversal guards."""
    try:
        zf = zipfile.ZipFile(path, "r")
    except zipfile.BadZipFile as exc:
        raise IngestionError(
            "The uploaded ZIP archive is corrupted or unreadable.",
            error_code="CORRUPTED_FILE",
            suggestion="Re-create the ZIP archive or upload individual CSV/Excel/Parquet files.",
        ) from exc

    entries: list[dict[str, Any]] = []
    total_uncompressed = 0
    total_compressed = 0
    with zf:
        infos = [info for info in zf.infolist() if not info.is_dir()]
        if len(infos) > MAX_ZIP_ENTRIES:
            raise IngestionError(
                f"ZIP archive contains {len(infos)} files (maximum {MAX_ZIP_ENTRIES}).",
                error_code="ZIP_LIMIT_EXCEEDED",
                suggestion="Split the archive into smaller ZIP files or upload datasets individually.",
            )
        for info in infos:
            # Guard against path traversal & encrypted entries
            if info.flag_bits & 0x1:
                raise IngestionError(
                    f"ZIP entry '{info.filename}' is password-protected/encrypted.",
                    error_code="ENCRYPTED_FILE",
                    suggestion="Decrypt the archive before uploading.",
                )
            norm_path = info.filename.replace("\\", "/")
            if norm_path.startswith("/") or ".." in norm_path.split("/"):
                raise IngestionError(
                    "ZIP archive contains unsafe relative paths.",
                    error_code="UNSAFE_ARCHIVE",
                    suggestion="Create a flat ZIP archive without parent directory paths.",
                )
            total_uncompressed += info.file_size
            total_compressed += max(info.compress_size, 1)
            if total_uncompressed > MAX_ZIP_UNCOMPRESSED_BYTES:
                raise IngestionError(
                    "ZIP archive uncompressed size exceeds the 500 MB safety limit.",
                    error_code="ZIP_BOMB_GUARD",
                    suggestion="Upload smaller archives or split the dataset files.",
                )
            ext = Path(info.filename).suffix.lower()
            entries.append({
                "filename": Path(info.filename).name,
                "path": norm_path,
                "format": ext.lstrip(".") or "unknown",
                "supported": ext in SUPPORTED_EXTENSIONS and ext != ".zip",
                "size_bytes": info.file_size,
            })
        if total_compressed > 0 and (total_uncompressed / total_compressed) > MAX_ZIP_COMPRESSION_RATIO and total_uncompressed > 10 * 1024 * 1024:
            raise IngestionError(
                "ZIP archive compression ratio exceeds the safety threshold.",
                error_code="ZIP_BOMB_GUARD",
                suggestion="Upload the uncompressed data files directly.",
            )
    return {
        "entry_count": len(entries),
        "supported_count": sum(1 for e in entries if e["supported"]),
        "total_uncompressed_bytes": total_uncompressed,
        "entries": entries,
    }


def _open_csv_text(path: Path) -> tuple[io.TextIOWrapper, str]:
    raw_sample = path.read_bytes()[:65536]
    if b"\x00" in raw_sample:
        raise IngestionError(
            "File contains binary null bytes and does not appear to be a valid text CSV.",
            error_code="CORRUPTED_FILE",
            suggestion="If this is an Excel or Parquet file, ensure it has the correct file extension.",
        )
    encoding = "utf-8-sig"
    try:
        raw_sample.decode("utf-8-sig")
    except UnicodeDecodeError:
        encoding = "latin-1"
    fh = path.open("r", encoding=encoding, newline="")
    return fh, encoding


def iter_records(
    path: Path,
    file_format: str,
    *,
    sheet_name: str | None = None,
    max_rows: int | None = None,
) -> tuple[list[str], Iterator[dict[str, Any]]]:
    """Return (headers, streaming_row_iterator) for any supported tabular format."""
    limit = max_rows if max_rows is not None else FORMAT_ROW_LIMITS.get(file_format, 500_000)

    if file_format == "csv":
        fh, _ = _open_csv_text(path)
        sample = fh.read(8192)
        fh.seek(0)
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
        except csv.Error:
            dialect = csv.excel
        reader = csv.DictReader(fh, dialect=dialect)
        headers = [str(h) for h in (reader.fieldnames or []) if h is not None]
        if not headers:
            fh.close()
            raise IngestionError(
                "CSV file is empty or missing a header row.",
                error_code="EMPTY_FILE",
                suggestion="Ensure the first row contains column names.",
            )

        def _gen_csv() -> Iterator[dict[str, Any]]:
            count = 0
            try:
                for row in reader:
                    count += 1
                    if count > limit:
                        break
                    yield row
            finally:
                fh.close()

        return headers, _gen_csv()

    if file_format in {"jsonl", "ndjson"}:
        headers: list[str] = []
        with path.open("r", encoding="utf-8-sig") as peek:
            for _ in range(50):
                line = peek.readline()
                if not line:
                    break
                line = line.strip()
                if not line:
                    continue
                try:
                    obj = json.loads(line)
                except json.JSONDecodeError as exc:
                    raise IngestionError(
                        f"Invalid JSONL syntax: {exc}",
                        error_code="CORRUPTED_FILE",
                        suggestion="Ensure each line is a valid JSON object.",
                    ) from exc
                if isinstance(obj, dict):
                    for key in obj.keys():
                        if key not in headers:
                            headers.append(str(key))
        if not headers:
            raise IngestionError(
                "JSONL file contains no valid JSON object lines.",
                error_code="EMPTY_FILE",
                suggestion="Provide one JSON object per line.",
            )

        def _gen_jsonl() -> Iterator[dict[str, Any]]:
            count = 0
            with path.open("r", encoding="utf-8-sig") as fh:
                for line in fh:
                    stripped = line.strip()
                    if not stripped:
                        continue
                    count += 1
                    if count > limit:
                        break
                    obj = json.loads(stripped)
                    if isinstance(obj, dict):
                        yield obj

        return headers, _gen_jsonl()

    if file_format == "json":
        try:
            payload = json.loads(path.read_text(encoding="utf-8-sig"))
        except Exception as exc:
            raise IngestionError(
                f"Invalid JSON file: {exc}",
                error_code="CORRUPTED_FILE",
                suggestion="Check JSON syntax or convert large datasets to JSONL/CSV/Parquet.",
            ) from exc
        records: list[dict[str, Any]]
        if isinstance(payload, list):
            records = [r for r in payload if isinstance(r, dict)]
        elif isinstance(payload, dict):
            for key in ("data", "records", "rows", "items", "results", "transactions"):
                if isinstance(payload.get(key), list):
                    records = [r for r in payload[key] if isinstance(r, dict)]
                    break
            else:
                records = [payload]
        else:
            raise IngestionError(
                "JSON root must be an array of objects or an object containing a records array.",
                error_code="UNSUPPORTED_SCHEMA",
                suggestion="Wrap records as [{...}, {...}] or {'data': [{...}]}.",
            )
        if not records:
            raise IngestionError("JSON file contains no object records.", error_code="EMPTY_FILE")
        headers = []
        for row in records[:100]:
            for key in row.keys():
                if key not in headers:
                    headers.append(str(key))

        def _gen_json() -> Iterator[dict[str, Any]]:
            for row in records[:limit]:
                yield row

        return headers, _gen_json()

    if file_format == "parquet":
        try:
            import pyarrow.parquet as pq
        except ImportError as exc:
            raise IngestionError(
                "Parquet support (pyarrow) is unavailable in this runtime.",
                error_code="DEPENDENCY_MISSING",
                suggestion="Export the Parquet file to CSV or JSONL.",
            ) from exc
        try:
            pf = pq.ParquetFile(path)
            headers = list(pf.schema_arrow.names)
        except Exception as exc:
            raise IngestionError(
                f"Could not read Parquet file: {exc}",
                error_code="CORRUPTED_FILE",
                suggestion="Verify the file is a valid Apache Parquet dataset.",
            ) from exc

        def _gen_parquet() -> Iterator[dict[str, Any]]:
            count = 0
            for batch in pf.iter_batches(batch_size=25_000):
                for row in batch.to_pylist():
                    count += 1
                    if count > limit:
                        return
                    yield row

        return headers, _gen_parquet()

    if file_format == "xlsx":
        try:
            import openpyxl
        except ImportError as exc:
            raise IngestionError(
                "Excel (.xlsx) support library (openpyxl) is not installed.",
                error_code="DEPENDENCY_MISSING",
                suggestion="Convert the Excel sheet to CSV or install openpyxl.",
            ) from exc
        try:
            wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
            target_sheet = sheet_name if sheet_name and sheet_name in wb.sheetnames else wb.sheetnames[0]
            ws = wb[target_sheet]
            row_iter = ws.iter_rows(values_only=True)
            raw_headers = next(row_iter, None)
        except Exception as exc:
            raise IngestionError(
                f"Could not read Excel sheet: {exc}",
                error_code="CORRUPTED_FILE",
                suggestion="Verify the workbook is not encrypted or corrupted.",
            ) from exc
        if not raw_headers:
            wb.close()
            raise IngestionError("Excel sheet is empty.", error_code="EMPTY_FILE")
        headers = [str(h) if h is not None else f"column_{i+1}" for i, h in enumerate(raw_headers)]

        def _gen_xlsx() -> Iterator[dict[str, Any]]:
            count = 0
            try:
                for vals in row_iter:
                    if vals is None or all(v is None or str(v).strip() == "" for v in vals):
                        continue
                    count += 1
                    if count > limit:
                        break
                    yield {headers[i]: (vals[i] if i < len(vals) else None) for i in range(len(headers))}
            finally:
                wb.close()

        return headers, _gen_xlsx()

    if file_format == "xls":
        try:
            import xlrd
        except ImportError as exc:
            raise IngestionError(
                "Legacy Excel (.xls) support library (xlrd) is not installed.",
                error_code="DEPENDENCY_MISSING",
                suggestion="Save the file as .xlsx or CSV and upload again.",
            ) from exc
        try:
            book = xlrd.open_workbook(str(path), on_demand=True)
            names = book.sheet_names()
            target_sheet = sheet_name if sheet_name and sheet_name in names else names[0]
            sheet = book.sheet_by_name(target_sheet)
        except Exception as exc:
            raise IngestionError(
                f"Could not read legacy .xls file: {exc}",
                error_code="CORRUPTED_FILE",
                suggestion="Re-save as .xlsx or CSV and upload again.",
            ) from exc
        if sheet.nrows < 1:
            book.release_resources()
            raise IngestionError("Excel sheet is empty.", error_code="EMPTY_FILE")
        headers = [str(sheet.cell_value(0, c)) or f"column_{c+1}" for c in range(sheet.ncols)]

        def _gen_xls() -> Iterator[dict[str, Any]]:
            try:
                for r in range(1, min(sheet.nrows, limit + 1)):
                    yield {headers[c]: sheet.cell_value(r, c) for c in range(len(headers))}
            finally:
                book.release_resources()

        return headers, _gen_xls()

    raise IngestionError(f"Tabular iterator is not supported for '{file_format}'.", error_code="UNSUPPORTED_FORMAT")


def infer_column_mapping(headers: list[str], override: dict[str, str] | None = None) -> tuple[dict[str, str], list[str]]:
    """Infer semantic field -> source header mapping and report ambiguous columns."""
    norm_to_raw = {_norm_header(h): h for h in headers}
    mapping: dict[str, str] = {}
    ambiguous: list[str] = []

    for semantic_field, aliases in SEMANTIC_ALIASES.items():
        matches = [norm_to_raw[n] for n in norm_to_raw if n in aliases]
        if len(matches) == 1:
            mapping[semantic_field] = matches[0]
        elif len(matches) > 1:
            # Prefer exact canonical name match if present, otherwise flag ambiguity
            if semantic_field in norm_to_raw:
                mapping[semantic_field] = norm_to_raw[semantic_field]
            else:
                mapping[semantic_field] = matches[0]
                ambiguous.append(f"Multiple columns match '{semantic_field}': {', '.join(matches)}.")

    # Apply explicit manual overrides
    for field, source_col in (override or {}).items():
        if source_col and source_col in headers:
            mapping[field] = source_col
        elif source_col == "":
            mapping.pop(field, None)

    return mapping, ambiguous


def detect_dataset_type(
    headers: list[str],
    row_count_estimate: int,
    sample_rows: list[dict[str, Any]],
) -> tuple[str, float, list[str]]:
    """Classify the dataset using headers, volume, and date granularity."""
    norm_headers = {_norm_header(h) for h in headers}
    reasons: list[str] = []

    if norm_headers & TX_INDICATOR_HEADERS:
        reasons.append(f"Found transaction identifier/date columns: {sorted(norm_headers & TX_INDICATOR_HEADERS)}")
        return "sales_transactions", 0.94, reasons
    if norm_headers & EXPENSE_INDICATOR_HEADERS:
        reasons.append(f"Found expense/cost columns: {sorted(norm_headers & EXPENSE_INDICATOR_HEADERS)}")
        return "expenses_costs", 0.88, reasons
    if norm_headers & MILESTONE_INDICATOR_HEADERS:
        reasons.append(f"Found milestone columns: {sorted(norm_headers & MILESTONE_INDICATOR_HEADERS)}")
        return "milestones", 0.88, reasons
    if norm_headers & INVESTOR_INDICATOR_HEADERS:
        reasons.append(f"Found investor profile/fund columns: {sorted(norm_headers & INVESTOR_INDICATOR_HEADERS)}")
        return "investor_info", 0.86, reasons
    if norm_headers & MARKET_INDICATOR_HEADERS:
        reasons.append(f"Found market research columns: {sorted(norm_headers & MARKET_INDICATOR_HEADERS)}")
        return "market_research", 0.85, reasons
    if norm_headers & ACTIVITY_INDICATOR_HEADERS and not (norm_headers & {"gross_revenue", "operating_revenue", "profit_after_tax"}):
        reasons.append(f"Found retention/activity columns: {sorted(norm_headers & ACTIVITY_INDICATOR_HEADERS)}")
        return "customer_activity", 0.84, reasons
    if norm_headers & CUSTOMER_INDICATOR_HEADERS and not (norm_headers & {"revenue", "total_revenue", "sales", "gross_revenue"}):
        reasons.append(f"Found customer directory columns: {sorted(norm_headers & CUSTOMER_INDICATOR_HEADERS)}")
        return "customer_records", 0.84, reasons
    if norm_headers & MONTHLY_SUMMARY_HEADERS:
        reasons.append(f"Found financial summary columns: {sorted(norm_headers & MONTHLY_SUMMARY_HEADERS)}")
        if row_count_estimate > 5_000 and "period" not in norm_headers:
            reasons.append("High row count without monthly period column suggests transaction-level records.")
            return "sales_transactions", 0.72, reasons
        return "monthly_sales_summary", 0.90, reasons

    # Fallback check on generic ambiguous names
    if norm_headers & AMBIGUOUS_REVENUE_HEADERS:
        reasons.append("Only generic amount/value columns found; manual classification required.")
    else:
        reasons.append("Headers did not strongly match a known FinForge dataset schema.")
    return "unknown", 0.35, reasons


def infer_frequency(date_values: list[str]) -> str:
    parsed_dates: list[datetime] = []
    for v in date_values[:200]:
        try:
            parsed_dates.append(parse_tx_datetime(v))
        except Exception:
            continue
    if len(parsed_dates) < 2:
        return "unknown"
    parsed_dates.sort()
    gaps = [(parsed_dates[i] - parsed_dates[i - 1]).days for i in range(1, len(parsed_dates)) if parsed_dates[i] > parsed_dates[i - 1]]
    if not gaps:
        return "intraday_or_transactional"
    median_gap = sorted(gaps)[len(gaps) // 2]
    if median_gap <= 2:
        return "daily"
    if median_gap <= 10:
        return "weekly"
    if median_gap <= 45:
        return "monthly"
    if median_gap <= 120:
        return "quarterly"
    return "yearly"


def _infer_column_type(values: list[Any]) -> str:
    non_empty = [v for v in values if v is not None and str(v).strip() != ""]
    if not non_empty:
        return "empty"
    sample = non_empty[:50]
    num_hits = 0
    date_hits = 0
    for v in sample:
        if isinstance(v, (int, float, Decimal)) and not isinstance(v, bool):
            num_hits += 1
            continue
        if isinstance(v, datetime):
            date_hits += 1
            continue
        s = str(v).strip()
        dec, _ = parse_number_decimal(s)
        if dec is not None:
            num_hits += 1
            continue
        try:
            parse_tx_datetime(s)
            date_hits += 1
        except Exception:
            pass
    if num_hits / len(sample) >= 0.8:
        return "number"
    if date_hits / len(sample) >= 0.8:
        return "date"
    return "text"


def _count_rows_fast(path: Path, file_format: str, sheet_name: str | None = None) -> int:
    if file_format == "parquet":
        import pyarrow.parquet as pq
        return int(pq.ParquetFile(path).metadata.num_rows)
    if file_format == "csv":
        count = 0
        with path.open("rb") as fh:
            for chunk in iter(lambda: fh.read(1024 * 1024), b""):
                count += chunk.count(b"\n")
        return max(0, count - 1)
    if file_format in {"jsonl", "ndjson"}:
        count = 0
        with path.open("rb") as fh:
            for chunk in iter(lambda: fh.read(1024 * 1024), b""):
                count += chunk.count(b"\n")
        return count
    return 0


def analyze_uploaded_file(
    path: Path,
    filename: str,
    file_format: str,
    *,
    selected_sheet: str | None = None,
    mapping_override: dict[str, str] | None = None,
    date_format: str = "",
    currency: str = "",
    revenue_unit: str = "",
    selected_dataset_type: str = "",
) -> dict[str, Any]:
    """Profile any supported uploaded file without persisting business records."""
    file_size = path.stat().st_size

    # --- PDF Branch ---
    if file_format == "pdf":
        raw = path.read_bytes()
        meta = extract_document_with_metadata(filename, raw)
        text = meta.get("text") or ""
        lower = text.lower()
        if any(k in lower for k in ("pitch deck", "tam", "sam", "som", "the ask", "seed round", "series a", "valuation")):
            ds_type = "pitch_deck"
            conf = 0.86
            reasons = ["PDF text contains pitch deck keywords (market sizing, ask, or funding round)."]
        elif any(k in lower for k in ("business plan", "executive summary", "problem statement", "go-to-market")):
            ds_type = "business_plan"
            conf = 0.82
            reasons = ["PDF text contains business plan / executive summary sections."]
        else:
            ds_type = "unknown"
            conf = 0.45
            reasons = ["PDF extracted successfully; please confirm whether it is a pitch deck or business plan."]
        if selected_dataset_type in DESTINATION_CATALOG:
            ds_type = selected_dataset_type
        dest = DESTINATION_CATALOG[ds_type]
        return {
            "file_format": "pdf",
            "file_size_bytes": file_size,
            "sheet_names": [],
            "selected_sheet": None,
            "row_count": int(meta.get("page_count") or 0),
            "valid_row_count": int(meta.get("page_count") or 0),
            "invalid_row_count": 0,
            "duplicate_row_count": 0,
            "detected_dataset_type": ds_type,
            "confidence": conf,
            "classification_reasons": reasons,
            "recommended_destination": dest["destination"],
            "destination_route": dest["route"],
            "headers": [],
            "column_profiles": [],
            "mapping": {},
            "ambiguities": [] if text.strip() else ["No extractable text found (PDF may be scanned/encrypted)."],
            "date_format_detected": "",
            "date_ambiguous": False,
            "currency_detected": currency or "",
            "unit_detected": revenue_unit or "",
            "reporting_frequency": "document",
            "is_transactional": False,
            "data_classification": "user_uploaded_unverified",
            "synthetic_detected": False,
            "sample_rows": [{"page_count": meta.get("page_count"), "ocr_used": meta.get("ocr_used"), "excerpt": text[:400]}],
            "validation_errors": [],
            "needs_clarification": not bool(text.strip()) or ds_type == "unknown",
            "async_recommended": False,
        }

    # --- ZIP Branch ---
    if file_format == "zip":
        zip_info = inspect_zip_archive(path)
        supported_entries = [e for e in zip_info["entries"] if e["supported"]]
        needs_clarification = len(supported_entries) == 0
        return {
            "file_format": "zip",
            "file_size_bytes": file_size,
            "sheet_names": [e["path"] for e in supported_entries],
            "selected_sheet": supported_entries[0]["path"] if supported_entries else None,
            "row_count": zip_info["entry_count"],
            "valid_row_count": zip_info["supported_count"],
            "invalid_row_count": zip_info["entry_count"] - zip_info["supported_count"],
            "duplicate_row_count": 0,
            "detected_dataset_type": "multi_entity_archive" if supported_entries else "unknown",
            "confidence": 0.9 if supported_entries else 0.2,
            "classification_reasons": [
                f"ZIP contains {zip_info['supported_count']} supported data file(s) out of {zip_info['entry_count']} total entries."
            ],
            "recommended_destination": "Multi-Module Routing (per inner file)",
            "destination_route": "/founder/documents",
            "zip_entries": zip_info["entries"],
            "headers": [],
            "column_profiles": [],
            "mapping": {},
            "ambiguities": [] if supported_entries else ["No supported data files found inside this ZIP archive."],
            "date_format_detected": "",
            "date_ambiguous": False,
            "currency_detected": "",
            "unit_detected": "",
            "reporting_frequency": "multi",
            "is_transactional": False,
            "data_classification": "user_uploaded_unverified",
            "synthetic_detected": False,
            "sample_rows": supported_entries[:PREVIEW_DISPLAY_ROWS],
            "validation_errors": [],
            "needs_clarification": needs_clarification,
            "async_recommended": zip_info["total_uncompressed_bytes"] > ASYNC_BYTE_THRESHOLD,
        }

    # --- Tabular Branch (CSV, XLSX, XLS, JSON, JSONL, Parquet) ---
    sheet_names = _list_excel_sheets(path, file_format) if file_format in {"xlsx", "xls"} else []
    eff_sheet = selected_sheet if selected_sheet and selected_sheet in sheet_names else (sheet_names[0] if sheet_names else None)

    headers, row_gen = iter_records(path, file_format, sheet_name=eff_sheet, max_rows=PROFILE_SAMPLE_ROWS)
    sample_rows = list(row_gen)
    if not sample_rows:
        raise IngestionError("File contains headers but zero data rows.", error_code="EMPTY_FILE")

    fast_count = _count_rows_fast(path, file_format, sheet_name=eff_sheet)
    estimated_rows = max(fast_count, len(sample_rows))

    # Column profiling
    column_profiles: list[dict[str, Any]] = []
    for h in headers:
        vals = [r.get(h) for r in sample_rows]
        missing = sum(1 for v in vals if v is None or str(v).strip() == "")
        non_empty = [str(v).strip() for v in vals if v is not None and str(v).strip() != ""]
        column_profiles.append({
            "column": h,
            "normalized": _norm_header(h),
            "inferred_type": _infer_column_type(vals),
            "missing_in_sample": missing,
            "unique_in_sample": len(set(non_empty)),
            "sample_values": non_empty[:3],
        })

    mapping, mapping_ambiguities = infer_column_mapping(headers, override=mapping_override)
    ds_type, conf, reasons = detect_dataset_type(headers, estimated_rows, sample_rows)
    if selected_dataset_type and selected_dataset_type in DESTINATION_CATALOG:
        ds_type = selected_dataset_type
        reasons.append(f"Manually selected destination type: {ds_type}.")

    # Date & ambiguity detection
    date_col = mapping.get("date")
    date_values = [str(r.get(date_col)).strip() for r in sample_rows if date_col and r.get(date_col) is not None and str(r.get(date_col)).strip()]
    if date_values:
        eff_fmt, is_ambig, _ = _detect_date_format(date_values, explicit_format=date_format or None)
        date_info = {"effective_format": eff_fmt, "ambiguous": is_ambig}
    else:
        date_info = {"effective_format": None, "ambiguous": False}
    date_ambiguous = bool(date_info.get("ambiguous")) and not bool(date_format)

    # Currency & unit inference
    detected_currencies: Counter[str] = Counter()
    currency_col = mapping.get("currency")
    if currency_col:
        for r in sample_rows:
            val = str(r.get(currency_col) or "").strip().upper()
            if val:
                detected_currencies[val] += 1
    amount_col = mapping.get("amount")
    if amount_col:
        for r in sample_rows[:100]:
            _, c = parse_number_decimal(r.get(amount_col))
            if c:
                detected_currencies[c] += 1
    inferred_currency = currency or (detected_currencies.most_common(1)[0][0] if detected_currencies else "INR")
    inferred_unit = revenue_unit or ("INR" if inferred_currency == "INR" else "AS_REPORTED")

    # Synthetic / demo detection
    synthetic_detected = "demo" in filename.lower() or "synthetic" in filename.lower()
    syn_col = mapping.get("is_synthetic")
    if syn_col:
        for r in sample_rows:
            if str(r.get(syn_col) or "").strip().lower() in SYNTHETIC_TRUE_VALUES:
                synthetic_detected = True
                break
    data_classification = "synthetic_demo" if synthetic_detected else "user_uploaded_unverified"

    # Duplicate check on sample
    tx_ref_col = mapping.get("tx_ref")
    dup_count = 0
    if tx_ref_col:
        refs = [str(r.get(tx_ref_col) or "").strip() for r in sample_rows if str(r.get(tx_ref_col) or "").strip()]
        dup_count = len(refs) - len(set(refs))
    else:
        fingerprints = [json.dumps({k: str(v) for k, v in sorted(r.items())}, sort_keys=True) for r in sample_rows]
        dup_count = len(fingerprints) - len(set(fingerprints))

    freq = infer_frequency(date_values)
    ambiguities = list(mapping_ambiguities)
    if date_ambiguous:
        ambiguities.append("Date column appears ambiguous between DD/MM/YYYY and MM/DD/YYYY. Please confirm the date format.")
    if ds_type == "unknown":
        ambiguities.append("Dataset type could not be determined confidently. Please choose a destination module.")
    if ds_type == "sales_transactions" and (not mapping.get("date") or not mapping.get("amount")):
        missing_req = [f for f in ("date", "amount") if not mapping.get(f)]
        ambiguities.append(f"Transaction import requires mapping for: {', '.join(missing_req)}.")

    # Reuse existing Phase C monthly Sales CSV preview when it's a CSV monthly summary
    sales_preview = None
    if file_format == "csv" and ds_type == "monthly_sales_summary" and estimated_rows <= 50_000:
        try:
            raw_bytes = path.read_bytes()
            sales_preview = inspect_sales_csv(
                raw_bytes,
                mapping_override=mapping_override,
                date_format=date_format,
                revenue_unit=revenue_unit or inferred_unit,
                allow_synthetic=True,
                filename=filename,
            )
            if sales_preview.get("synthetic_detected"):
                synthetic_detected = True
                data_classification = "synthetic_demo"
        except Exception:
            sales_preview = None

    dest = DESTINATION_CATALOG.get(ds_type, DESTINATION_CATALOG["unknown"])
    invalid_in_sample = 0
    validation_errors: list[dict[str, Any]] = []
    if sales_preview:
        invalid_in_sample = sales_preview.get("invalid_row_count", 0)
        validation_errors = sales_preview.get("errors", [])[:25]
        dup_count = sales_preview.get("duplicate_count", dup_count)

    async_recommended = estimated_rows > ASYNC_ROW_THRESHOLD or file_size > ASYNC_BYTE_THRESHOLD
    return {
        "file_format": file_format,
        "file_size_bytes": file_size,
        "sheet_names": sheet_names,
        "selected_sheet": eff_sheet,
        "row_count": estimated_rows,
        "row_count_is_estimate": file_format not in {"parquet"} and fast_count > len(sample_rows),
        "sample_size": len(sample_rows),
        "valid_row_count": max(0, (len(sample_rows) - invalid_in_sample) if estimated_rows == len(sample_rows) else estimated_rows),
        "invalid_row_count": invalid_in_sample,
        "duplicate_row_count": dup_count,
        "detected_dataset_type": ds_type,
        "confidence": conf,
        "classification_reasons": reasons,
        "recommended_destination": dest["destination"],
        "destination_route": dest["route"],
        "headers": headers,
        "column_profiles": column_profiles,
        "mapping": mapping,
        "ambiguities": ambiguities,
        "date_format_detected": date_format or (date_info.get("effective_format") or ""),
        "date_ambiguous": date_ambiguous,
        "currency_detected": inferred_currency,
        "unit_detected": inferred_unit,
        "reporting_frequency": freq,
        "is_transactional": ds_type == "sales_transactions",
        "data_classification": data_classification,
        "synthetic_detected": synthetic_detected,
        "sample_rows": [
            {str(k): (v.isoformat() if isinstance(v, datetime) else (str(v) if isinstance(v, Decimal) else v)) for k, v in r.items()}
            for r in sample_rows[:PREVIEW_DISPLAY_ROWS]
        ],
        "validation_errors": validation_errors,
        "needs_clarification": bool(ambiguities) or ds_type == "unknown",
        "async_recommended": async_recommended,
        "sales_preview": {
            "fiscal_years": sales_preview.get("fiscal_years", []),
            "missing_month_count": sales_preview.get("missing_month_count", 0),
        } if sales_preview else None,
    }


def _recompute_tx_aggregates_from_dict(
    db: Session,
    founder_id: str,
    job_id: str,
    agg_map: dict[str, dict[str, Any]],
    data_classification: str,
) -> list[dict[str, Any]]:
    """Persist monthly aggregates computed during streaming transaction import."""
    now = datetime.now(timezone.utc)
    records = []
    summary = []
    for period_month in sorted(agg_map.keys()):
        bucket = agg_map[period_month]
        tx_count = int(bucket["count"])
        total_amt: Decimal = bucket["total"].quantize(Decimal("0.01"))
        avg_amt = (total_amt / Decimal(tx_count)).quantize(Decimal("0.01")) if tx_count > 0 else Decimal("0.00")
        unique_cust = len(bucket["customers"])
        fy = fiscal_year_for_period(period_month)
        records.append({
            "founder_id": founder_id,
            "ingestion_job_id": job_id,
            "period_month": period_month,
            "fiscal_year": fy,
            "transaction_count": tx_count,
            "total_amount_inr": total_amt,
            "avg_amount_inr": avg_amt,
            "unique_customers": unique_cust,
            "data_classification": data_classification,
            "updated_at": now,
        })
        summary.append({
            "period_month": period_month,
            "fiscal_year": fy,
            "transaction_count": tx_count,
            "total_amount_inr": float(total_amt),
            "avg_amount_inr": float(avg_amt),
            "unique_customers": unique_cust,
        })
    if records:
        from uuid import uuid4
        for rec in records:
            rec["id"] = str(uuid4())
        db.execute(FounderTransactionAggregate.__table__.insert(), records)
    return summary


def execute_ingestion_job(
    db: Session,
    job: DataIngestionJob,
    *,
    progress_callback: Callable[[int, int], None] | None = None,
) -> dict[str, Any]:
    """Execute a confirmed DataIngestionJob atomically and idempotently.

    - Cleans prior rows tied to this job_id before inserting so retries never duplicate data.
    - Rolls back on any error so failed imports never leave partially imported business records.
    - Handles 1,000,000+ transaction rows using chunked streaming and batched Core inserts.
    """
    from uuid import uuid4

    path = resolve_upload_path(job.storage_key)
    if not path.is_file():
        raise IngestionError("Uploaded source file could not be found on disk.", error_code="FILE_MISSING")

    options = job.import_options or {}
    mapping = {**(job.analysis_report.get("mapping") or {}), **(job.mapping_override or {})}
    dataset_type = job.selected_dataset_type or job.detected_dataset_type or "unknown"
    date_format = str(options.get("date_format") or "")
    revenue_unit = str(options.get("revenue_unit") or "INR")
    default_currency = str(options.get("currency") or "INR").strip().upper() or "INR"
    allow_synthetic = bool(options.get("allow_synthetic", False))
    sheet_name = options.get("sheet_name") or job.selected_sheet

    data_classification = job.data_classification or "user_uploaded_unverified"
    if data_classification == "synthetic_demo" and not allow_synthetic:
        raise IngestionError(
            "Dataset contains synthetic/demo markers. Please confirm synthetic/demo acknowledgement before importing.",
            error_code="SYNTHETIC_CONFIRMATION_REQUIRED",
        )

    job.status = "processing"
    job.progress_pct = 5
    job.error_message = None
    db.commit()

    try:
        # Clean previous records from this job (idempotent retry safety)
        db.execute(delete(FounderTransaction).where(FounderTransaction.ingestion_job_id == job.id))
        db.execute(delete(FounderTransactionAggregate).where(FounderTransactionAggregate.ingestion_job_id == job.id))
        db.execute(delete(FounderDataEntity).where(FounderDataEntity.ingestion_job_id == job.id))
        db.flush()

        # --- Route 1: Transaction-Level Dataset (streaming up to 2,000,000 rows) ---
        if dataset_type == "sales_transactions":
            headers, row_gen = iter_records(
                path,
                job.file_format,
                sheet_name=sheet_name,
                max_rows=FORMAT_ROW_LIMITS.get(job.file_format, 2_000_000),
            )
            date_col = mapping.get("date")
            amount_col = mapping.get("amount")
            tx_ref_col = mapping.get("tx_ref")
            cust_col = mapping.get("customer_ref")
            cat_col = mapping.get("category")
            curr_col = mapping.get("currency")
            status_col = mapping.get("status")
            if not date_col or not amount_col:
                raise IngestionError(
                    "Transaction imports require mapped 'date' and 'amount' columns.",
                    error_code="MISSING_REQUIRED_MAPPING",
                    suggestion="Use the manual mapping controls to select your date and amount columns.",
                )

            now = datetime.now(timezone.utc)
            batch: list[dict[str, Any]] = []
            agg_map: dict[str, dict[str, Any]] = {}
            seen_refs: set[str] = set()
            processed = 0
            valid = 0
            invalid = 0
            duplicates = 0
            fx_cache_payload: dict[str, Any] | None = None
            est_total = max(job.row_count or 1, 1)

            for row_num, row in enumerate(row_gen, start=1):
                processed += 1
                raw_date = row.get(date_col)
                raw_amt = row.get(amount_col)
                try:
                    tx_dt = parse_tx_datetime(raw_date, date_format=date_format)
                except Exception:
                    invalid += 1
                    continue

                amt_dec, inline_ccy = parse_number_decimal(raw_amt, unit=revenue_unit)
                if amt_dec is None:
                    invalid += 1
                    continue

                tx_ref = str(row.get(tx_ref_col)).strip()[:160] if tx_ref_col and row.get(tx_ref_col) is not None else None
                if tx_ref:
                    if tx_ref in seen_refs:
                        duplicates += 1
                        continue
                    # Cap seen_refs memory safely at 2M strings (~150MB worst-case) or skip above 1.2M
                    if len(seen_refs) < 1_200_000:
                        seen_refs.add(tx_ref)

                period_month = f"{tx_dt.year:04d}-{tx_dt.month:02d}"
                fy = fiscal_year_for_period(period_month)
                orig_ccy = (str(row.get(curr_col)).strip().upper()[:12] if curr_col and row.get(curr_col) else (inline_ccy or default_currency))
                source_meta = None
                if orig_ccy != "INR":
                    from app.services.fx import convert_to_inr, get_inr_fx_rates
                    if fx_cache_payload is None:
                        fx_cache_payload = get_inr_fx_rates()
                    try:
                        amount_inr_val, source_meta = convert_to_inr(amt_dec, orig_ccy, fx_cache_payload)
                    except ValueError as fx_err:
                        raise IngestionError(
                            str(fx_err),
                            error_code="FX_CONVERSION_UNAVAILABLE",
                            suggestion="Convert non-INR rows to INR before upload, or retry when FX lookup is reachable.",
                        ) from fx_err
                else:
                    amount_inr_val = amt_dec
                cust_ref = str(row.get(cust_col)).strip()[:160] if cust_col and row.get(cust_col) is not None else None
                cat = str(row.get(cat_col)).strip()[:80] if cat_col and row.get(cat_col) is not None else None
                st = str(row.get(status_col)).strip()[:40] if status_col and row.get(status_col) is not None else None

                batch.append({
                    "id": str(uuid4()),
                    "founder_id": job.user_id,
                    "ingestion_job_id": job.id,
                    "source_row_number": row_num,
                    "tx_ref": tx_ref,
                    "tx_date": tx_dt,
                    "period_month": period_month,
                    "fiscal_year": fy,
                    "amount_inr": amount_inr_val,
                    "original_amount": amt_dec,
                    "original_currency": orig_ccy,
                    "customer_ref": cust_ref,
                    "category": cat,
                    "tx_status": st,
                    "data_classification": data_classification,
                    "source_metadata": source_meta,
                    "created_at": now,
                })
                valid += 1

                bucket = agg_map.get(period_month)
                if bucket is None:
                    bucket = {"count": 0, "total": Decimal("0"), "customers": set()}
                    agg_map[period_month] = bucket
                bucket["count"] += 1
                bucket["total"] += amount_inr_val
                if cust_ref and len(bucket["customers"]) < 100_000:
                    bucket["customers"].add(cust_ref)

                if len(batch) >= INSERT_BATCH_SIZE:
                    db.execute(FounderTransaction.__table__.insert(), batch)
                    batch.clear()
                    pct = min(90, int((processed / est_total) * 85) + 5)
                    job.processed_rows = processed
                    job.progress_pct = pct
                    if progress_callback:
                        progress_callback(pct, processed)

            if batch:
                db.execute(FounderTransaction.__table__.insert(), batch)
                batch.clear()

            monthly_summary = _recompute_tx_aggregates_from_dict(db, job.user_id, job.id, agg_map, data_classification)
            fy_totals: dict[str, dict[str, Any]] = {}
            for m in monthly_summary:
                fy = m["fiscal_year"]
                b = fy_totals.setdefault(fy, {"fiscal_year": fy, "months": 0, "transaction_count": 0, "total_amount_inr": 0.0})
                b["months"] += 1
                b["transaction_count"] += m["transaction_count"]
                b["total_amount_inr"] = round(b["total_amount_inr"] + m["total_amount_inr"], 2)

            job.row_count = processed
            job.processed_rows = processed
            job.valid_row_count = valid
            job.invalid_row_count = invalid
            job.duplicate_row_count = duplicates
            job.progress_pct = 100
            job.status = "completed"
            job.completed_at = datetime.now(timezone.utc)
            job.result_summary = {
                "destination": DESTINATION_CATALOG["sales_transactions"]["destination"],
                "destination_route": DESTINATION_CATALOG["sales_transactions"]["route"],
                "dataset_type": "sales_transactions",
                "imported_rows": valid,
                "invalid_rows": invalid,
                "duplicate_rows": duplicates,
                "months_covered": len(monthly_summary),
                "fiscal_years": list(fy_totals.values()),
                "data_classification": data_classification,
            }
            db.commit()
            return job.result_summary

        # --- Route 2: Structured Entity Datasets (customers, expenses, milestones, market_research, investor_info, unknown) ---
        if job.file_format in {"csv", "xlsx", "xls", "json", "jsonl", "ndjson", "parquet"} and dataset_type != "monthly_sales_summary":
            headers, row_gen = iter_records(path, job.file_format, sheet_name=sheet_name, max_rows=500_000)
            date_col = mapping.get("date")
            amount_col = mapping.get("amount")
            title_col = mapping.get("title")
            desc_col = mapping.get("description")
            status_col = mapping.get("status")
            curr_col = mapping.get("currency")
            key_col = mapping.get("customer_ref") or mapping.get("tx_ref") or title_col
            dest_meta = DESTINATION_CATALOG.get(dataset_type, DESTINATION_CATALOG["unknown"])

            now = datetime.now(timezone.utc)
            entity_batch: list[dict[str, Any]] = []
            milestones_created = 0
            valid = 0
            invalid = 0

            for row_num, row in enumerate(row_gen, start=1):
                safe_orig = {
                    str(k): (v.isoformat() if isinstance(v, datetime) else (str(v) if isinstance(v, Decimal) else v))
                    for k, v in row.items()
                }
                rec_date = str(row.get(date_col)).strip()[:32] if date_col and row.get(date_col) is not None else None
                period_month = None
                if rec_date:
                    try:
                        dt = parse_tx_datetime(rec_date, date_format=date_format)
                        period_month = f"{dt.year:04d}-{dt.month:02d}"
                    except Exception:
                        period_month = None

                amt_dec = None
                orig_ccy = str(row.get(curr_col)).strip().upper()[:12] if curr_col and row.get(curr_col) else "INR"
                if amount_col and row.get(amount_col) is not None:
                    amt_dec, inline_ccy = parse_number_decimal(row.get(amount_col), unit=revenue_unit)
                    if inline_ccy:
                        orig_ccy = inline_ccy

                rec_key = str(row.get(key_col)).strip()[:160] if key_col and row.get(key_col) is not None else None
                normalized = {
                    "date": rec_date,
                    "period_month": period_month,
                    "key": rec_key,
                    "amount_inr": str(amt_dec) if amt_dec is not None else None,
                    "currency": orig_ccy,
                }
                for field, src in mapping.items():
                    if src in safe_orig and field not in normalized:
                        normalized[field] = safe_orig[src]

                entity_batch.append({
                    "id": str(uuid4()),
                    "founder_id": job.user_id,
                    "ingestion_job_id": job.id,
                    "entity_type": dataset_type,
                    "destination_module": dest_meta["destination"],
                    "source_row_number": row_num,
                    "record_date": rec_date,
                    "period_month": period_month,
                    "record_key": rec_key,
                    "amount_inr": amt_dec,
                    "original_currency": orig_ccy,
                    "normalized_data": normalized,
                    "original_data": safe_orig,
                    "data_classification": data_classification,
                    "created_at": now,
                })
                valid += 1

                # Mirror milestones to the existing StartupMilestone table when the founder has a Startup profile
                if dataset_type == "milestones" and title_col and row.get(title_col):
                    from app.models import Startup

                    founder_startup = db.scalar(select(Startup).where(Startup.founder_id == job.user_id))
                    if founder_startup is not None:
                        m_title = str(row.get(title_col)).strip()[:160]
                        m_desc = str(row.get(desc_col)).strip()[:2000] if desc_col and row.get(desc_col) else ""
                        m_status = str(row.get(status_col)).strip()[:24] if status_col and row.get(status_col) else "completed"
                        m_date = None
                        if rec_date:
                            try:
                                m_date = parse_tx_datetime(rec_date, date_format=date_format)
                            except Exception:
                                m_date = None
                        db.add(StartupMilestone(
                            startup_id=founder_startup.id,
                            founder_id=job.user_id,
                            title=m_title,
                            description=m_desc,
                            category="imported",
                            status=m_status if m_status in {"planned", "in_progress", "completed"} else "completed",
                            due_date=m_date,
                        ))
                        milestones_created += 1

                if len(entity_batch) >= 5_000:
                    db.execute(FounderDataEntity.__table__.insert(), entity_batch)
                    entity_batch.clear()

            if entity_batch:
                db.execute(FounderDataEntity.__table__.insert(), entity_batch)
                entity_batch.clear()

            job.row_count = valid + invalid
            job.processed_rows = valid
            job.valid_row_count = valid
            job.invalid_row_count = invalid
            job.progress_pct = 100
            job.status = "completed"
            job.completed_at = datetime.now(timezone.utc)
            job.result_summary = {
                "destination": dest_meta["destination"],
                "destination_route": dest_meta["route"],
                "dataset_type": dataset_type,
                "imported_rows": valid,
                "invalid_rows": invalid,
                "milestones_synced": milestones_created,
                "data_classification": data_classification,
                "note": (
                    "Investor records were staged for review and do not bypass platform consent rules."
                    if dataset_type == "investor_info"
                    else None
                ),
            }
            db.commit()
            return job.result_summary

        # --- Route 3: ZIP Multi-File Child-Job Processing ---
        if job.file_format == "zip":
            from app.services.storage import save_bytes, delete_upload as _del_upload

            zip_info = inspect_zip_archive(path)
            children_summary: list[dict[str, Any]] = []
            imported_total = 0
            completed_children = 0
            failed_children = 0
            skipped_children = 0

            with zipfile.ZipFile(path, "r") as zf:
                for entry in zip_info["entries"]:
                    if not entry["supported"]:
                        skipped_children += 1
                        children_summary.append({
                            "path": entry["path"],
                            "filename": entry["filename"],
                            "format": entry["format"],
                            "status": "skipped_unsupported",
                            "reason": f"Unsupported inner format '.{entry['format']}'",
                        })
                        continue

                    raw_bytes = zf.read(entry["path"])
                    if not raw_bytes:
                        skipped_children += 1
                        children_summary.append({
                            "path": entry["path"],
                            "filename": entry["filename"],
                            "format": entry["format"],
                            "status": "skipped_empty",
                        })
                        continue

                    entry_hash = hashlib.sha256(raw_bytes).hexdigest()
                    # Duplicate check against already completed jobs for this founder
                    existing_child = db.scalar(
                        select(DataIngestionJob).where(
                            DataIngestionJob.user_id == job.user_id,
                            DataIngestionJob.sha256_hash == entry_hash,
                            DataIngestionJob.status == "completed",
                            DataIngestionJob.id != job.id,
                        )
                    )
                    if existing_child is not None:
                        skipped_children += 1
                        children_summary.append({
                            "path": entry["path"],
                            "filename": entry["filename"],
                            "format": entry["format"],
                            "status": "skipped_duplicate",
                            "duplicate_of_job_id": existing_child.id,
                        })
                        continue

                    child_key = save_bytes(f".{entry['format']}", raw_bytes)
                    child_path = resolve_upload_path(child_key)
                    child_job: DataIngestionJob | None = None
                    try:
                        child_report = analyze_uploaded_file(
                            child_path,
                            entry["filename"],
                            entry["format"],
                            date_format=date_format,
                            revenue_unit=revenue_unit,
                        )
                        c_type = child_report.get("detected_dataset_type") or "unknown"
                        c_dest = DESTINATION_CATALOG.get(c_type, DESTINATION_CATALOG["unknown"])
                        child_job = DataIngestionJob(
                            user_id=job.user_id,
                            filename=entry["filename"],
                            file_format=entry["format"],
                            file_size_bytes=len(raw_bytes),
                            sha256_hash=entry_hash,
                            storage_key=child_key,
                            status="preview_ready",
                            detected_dataset_type=c_type,
                            recommended_destination=c_dest["destination"],
                            selected_dataset_type=c_type,
                            selected_destination=c_dest["destination"],
                            sheet_names=child_report.get("sheet_names") or [],
                            selected_sheet=child_report.get("selected_sheet"),
                            row_count=int(child_report.get("row_count") or 0),
                            valid_row_count=int(child_report.get("valid_row_count") or 0),
                            invalid_row_count=int(child_report.get("invalid_row_count") or 0),
                            duplicate_row_count=int(child_report.get("duplicate_row_count") or 0),
                            data_classification=child_report.get("data_classification") or "user_uploaded_unverified",
                            analysis_report=child_report,
                            mapping_override={},
                            import_options={
                                "parent_job_id": job.id,
                                "zip_entry_path": entry["path"],
                                "date_format": date_format or child_report.get("date_format_detected") or "",
                                "revenue_unit": revenue_unit or child_report.get("unit_detected") or "INR",
                                "allow_synthetic": allow_synthetic,
                            },
                        )
                        db.add(child_job)
                        db.commit()
                        db.refresh(child_job)
                        c_res = execute_ingestion_job(db, child_job)
                        imported_total += int(c_res.get("imported_rows") or 0)
                        completed_children += 1
                        children_summary.append({
                            "child_job_id": child_job.id,
                            "path": entry["path"],
                            "filename": entry["filename"],
                            "format": entry["format"],
                            "dataset_type": c_type,
                            "destination": c_dest["destination"],
                            "status": "completed",
                            "imported_rows": int(c_res.get("imported_rows") or 0),
                        })
                    except Exception as child_exc:
                        failed_children += 1
                        if child_job is None:
                            try:
                                _del_upload(child_key)
                            except Exception:
                                pass
                        children_summary.append({
                            "child_job_id": child_job.id if child_job else None,
                            "path": entry["path"],
                            "filename": entry["filename"],
                            "format": entry["format"],
                            "status": "failed",
                            "error": str(child_exc)[:300],
                        })

            job.row_count = len(children_summary)
            job.processed_rows = completed_children + failed_children + skipped_children
            job.valid_row_count = imported_total
            job.invalid_row_count = failed_children
            job.progress_pct = 100
            job.status = "completed" if (completed_children > 0 or failed_children == 0) else "failed"
            job.completed_at = datetime.now(timezone.utc)
            job.result_summary = {
                "destination": "Multi-Module Routing (ZIP child jobs)",
                "destination_route": "/founder/documents",
                "dataset_type": "multi_entity_archive",
                "imported_rows": imported_total,
                "completed_children": completed_children,
                "failed_children": failed_children,
                "skipped_children": skipped_children,
                "children": children_summary,
                "data_classification": data_classification,
            }
            db.commit()
            return job.result_summary

        # --- Route 4: Monthly Sales Summary / PDF metadata completion ---
        dest_meta = DESTINATION_CATALOG.get(dataset_type, DESTINATION_CATALOG["unknown"])
        job.progress_pct = 100
        job.status = "completed"
        job.completed_at = datetime.now(timezone.utc)
        job.result_summary = {
            "destination": dest_meta["destination"],
            "destination_route": dest_meta["route"],
            "dataset_type": dataset_type,
            "imported_rows": job.valid_row_count,
            "data_classification": data_classification,
            "message": (
                "For monthly Sales CSV summaries, confirm directly into your Company Sales dataset from the Sales CSV panel."
                if dataset_type == "monthly_sales_summary"
                else "Document analyzed and staged for its target FinForge module."
            ),
        }
        db.commit()
        return job.result_summary

    except Exception as exc:
        db.rollback()
        job_row = db.get(DataIngestionJob, job.id)
        if job_row is not None:
            job_row.status = "failed"
            job_row.error_message = str(exc)[:500]
            job_row.progress_pct = 0
            db.commit()
        raise


def get_transaction_aggregates_summary(db: Session, founder_id: str) -> dict[str, Any]:
    """Return monthly, quarterly, and fiscal-year rollups from precomputed transaction aggregates."""
    rows = db.scalars(
        select(FounderTransactionAggregate)
        .where(FounderTransactionAggregate.founder_id == founder_id)
        .order_by(FounderTransactionAggregate.period_month.asc())
    ).all()
    if not rows:
        return {"has_data": False, "total_transactions": 0, "total_amount_inr": 0.0, "monthly": [], "quarterly": [], "fiscal_years": []}

    monthly_map: dict[str, dict[str, Any]] = {}
    quarterly_map: dict[str, dict[str, Any]] = {}
    fy_map: dict[str, dict[str, Any]] = {}
    total_tx = 0
    total_amt = Decimal("0.00")

    for r in rows:
        total_tx += r.transaction_count
        total_amt += r.total_amount_inr

        mb = monthly_map.setdefault(r.period_month, {
            "period_month": r.period_month,
            "fiscal_year": r.fiscal_year,
            "transaction_count": 0,
            "total_amount_inr": Decimal("0.00"),
            "unique_customers": 0,
            "data_classification": r.data_classification,
        })
        mb["transaction_count"] += r.transaction_count
        mb["total_amount_inr"] += r.total_amount_inr
        mb["unique_customers"] += r.unique_customers

        year = int(r.period_month[:4])
        month = int(r.period_month[5:7])
        q_num = ((month - 1) // 3) + 1
        q_key = f"{year}-Q{q_num}"
        qb = quarterly_map.setdefault(q_key, {
            "quarter": q_key,
            "transaction_count": 0,
            "total_amount_inr": Decimal("0.00"),
        })
        qb["transaction_count"] += r.transaction_count
        qb["total_amount_inr"] += r.total_amount_inr

        fb = fy_map.setdefault(r.fiscal_year, {
            "fiscal_year": r.fiscal_year,
            "months": 0,
            "transaction_count": 0,
            "total_amount_inr": Decimal("0.00"),
        })
        fb["months"] += 1
        fb["transaction_count"] += r.transaction_count
        fb["total_amount_inr"] += r.total_amount_inr

    return {
        "has_data": True,
        "total_transactions": total_tx,
        "total_amount_inr": float(total_amt.quantize(Decimal("0.01"))),
        "monthly": [
            {**v, "total_amount_inr": float(v["total_amount_inr"].quantize(Decimal("0.01")))}
            for _, v in sorted(monthly_map.items())
        ],
        "quarterly": [
            {**v, "total_amount_inr": float(v["total_amount_inr"].quantize(Decimal("0.01")))}
            for _, v in sorted(quarterly_map.items())
        ],
        "fiscal_years": [
            {**v, "total_amount_inr": float(v["total_amount_inr"].quantize(Decimal("0.01")))}
            for _, v in sorted(fy_map.items())
        ],
    }
