"""Flexible monthly Sales CSV parsing, alias detection, validation, and preview service.

Supports:
- Multiple date/period formats with explicit ambiguity detection (DD/MM/YYYY vs MM/DD/YYYY)
- Automatic column alias detection and manual column-mapping overrides
- Currency/unit recognition preserving Decimal precision
- Row-level validation, duplicate period detection, and missing-month reporting
- Explicit synthetic/demo data disclosure gating
- Rejection of transaction-level CSV logs uploaded to the monthly sales pipeline
"""

from __future__ import annotations

import csv
import io
import math
import re
from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Any

MAX_SALES_CSV_ROWS = 5000
MAX_PREVIEW_ERRORS = 100
MAX_MISSING_MONTHS = 48

SYNTHETIC_DISCLOSURE_TERMS = (
    "synthetic",
    "fictional",
    "illustrative",
    "sample data",
    "simulated",
    "placeholder",
    "demo data",
)

TRANSACTION_LEVEL_HEADERS = frozenset({
    "transaction_id",
    "tx_id",
    "txn_id",
    "order_id",
    "invoice_id",
    "payment_id",
    "utr",
    "customer_email",
    "receipt_id",
})

CANONICAL_ALIASES: dict[str, tuple[str, ...]] = {
    "period": (
        "month",
        "period",
        "date",
        "reporting_month",
        "reporting_period",
        "period_date",
        "billing_month",
        "year_month",
        "month_year",
        "fy_month",
    ),
    "revenue": (
        "sales",
        "revenue",
        "sales_inr",
        "revenue_inr",
        "monthly_sales_inr",
        "monthly_sales",
        "monthly_revenue",
        "monthly_revenue_inr",
        "total_sales",
        "total_revenue",
        "total_sales_inr",
        "total_revenue_inr",
        "revenue_cr",
        "revenue_crore",
        "sales_cr",
        "sales_crore",
        "revenue_lakh",
        "revenue_lakhs",
        "sales_lakh",
        "sales_lakhs",
        "revenue_k",
        "revenue_thousand",
        "sales_k",
        "sales_thousand",
        "mrr",
        "gmv",
    ),
    "gross_revenue": ("gross_revenue", "gross_revenue_inr", "gross_sales", "gross_sales_inr"),
    "net_sales": ("net_sales", "net_sales_inr", "net_revenue", "net_revenue_inr"),
    "fiscal_year": ("fiscal_year", "financial_year", "fy"),
    "transactions": ("transactions", "tx", "tx_count", "paid_purchase_transactions", "transaction_count", "orders"),
    "revenue_per_transaction": (
        "revenue_per_transaction",
        "avg_revenue_per_paid_transaction_inr",
        "arpu_tx",
        "aov",
    ),
    "active_customers_start": ("active_customers_start", "opening_customers", "customers_start"),
    "new_customers": ("new_customers", "acquired_customers", "customers_added"),
    "churned_customers": ("churned_customers", "churn_customers", "lost_customers"),
    "active_customers_end": ("active_customers_end", "active_customers", "total_customers", "closing_customers", "customers"),
    "monthly_churn_rate": ("monthly_customer_churn_rate", "monthly_churn_rate", "churn_rate", "churn_percent"),
    "retention_rate": ("customer_retention_rate", "retention_rate", "retention_percent", "monthly_retention_rate"),
    "revenue_per_active_customer": ("revenue_per_active_customer_inr", "arpu", "revenue_per_customer"),
    "operating_revenue": ("operating_revenue", "operating_revenue_inr", "op_revenue"),
    "operating_cost": ("operating_cost", "operating_costs", "operating_expenses", "operating_cost_inr", "opex"),
    "gross_profit": ("gross_profit", "gross_profit_inr"),
    "net_profit": ("net_profit", "net_profit_inr"),
    "profit_after_tax": ("profit_after_tax", "profit_after_tax_inr", "pat", "pat_inr"),
    "tax": ("tax", "tax_expense", "tax_inr"),
    "profit_margin": ("profit_margin", "profit_margin_percent", "net_margin", "net_margin_percent", "pat_margin"),
    "financial_unit": ("financial_unit", "financials_unit", "amount_unit"),
    "revenue_unit": ("revenue_unit", "sales_unit", "unit"),
    "currency": ("currency", "curr"),
    "data_classification": ("data_classification", "classification"),
    "revenue_status": ("revenue_status", "status"),
    "disclosure": ("disclosure",),
    "notes": ("notes", "note", "comments"),
    "source": ("source",),
}

VALID_UNITS = frozenset({"INR", "INR_THOUSAND", "INR_LAKH", "INR_CRORE", "USD", "AS_REPORTED"})

UNIT_ALIASES: dict[str, str] = {
    "inr": "INR",
    "rs": "INR",
    "rs.": "INR",
    "rupee": "INR",
    "rupees": "INR",
    "₹": "INR",
    "inr_thousand": "INR_THOUSAND",
    "thousand": "INR_THOUSAND",
    "thousands": "INR_THOUSAND",
    "k": "INR_THOUSAND",
    "inr_k": "INR_THOUSAND",
    "inr_lakh": "INR_LAKH",
    "lakh": "INR_LAKH",
    "lakhs": "INR_LAKH",
    "lac": "INR_LAKH",
    "lacs": "INR_LAKH",
    "l": "INR_LAKH",
    "inr_cr": "INR_CRORE",
    "inr_crore": "INR_CRORE",
    "crore": "INR_CRORE",
    "crores": "INR_CRORE",
    "cr": "INR_CRORE",
    "usd": "USD",
    "$": "USD",
    "as_reported": "AS_REPORTED",
    "as reported": "AS_REPORTED",
}

OPTIONAL_NUMERIC_FIELDS = (
    "gross_revenue",
    "net_sales",
    "transactions",
    "revenue_per_transaction",
    "active_customers_start",
    "new_customers",
    "churned_customers",
    "active_customers_end",
    "monthly_churn_rate",
    "retention_rate",
    "revenue_per_active_customer",
)

INTEGER_FIELDS = frozenset({
    "transactions",
    "active_customers_start",
    "new_customers",
    "churned_customers",
    "active_customers_end",
})

FINANCIAL_FIELDS = (
    "operating_revenue",
    "operating_cost",
    "gross_profit",
    "net_profit",
    "profit_after_tax",
    "tax",
    "profit_margin",
)


def normalize_unit(raw: str | None) -> str | None:
    if raw is None:
        return None
    cleaned = re.sub(r"\s+", " ", str(raw).strip().casefold())
    if not cleaned:
        return None
    if cleaned in UNIT_ALIASES:
        return UNIT_ALIASES[cleaned]
    upper = cleaned.upper().replace(" ", "_")
    if upper in VALID_UNITS:
        return upper
    return None


def _infer_unit_from_header(header: str | None) -> str | None:
    if not header:
        return None
    h = header.strip().casefold()
    if h.endswith("_cr") or h.endswith("_crore") or h.endswith("_crores") or "(cr)" in h or "crore" in h:
        return "INR_CRORE"
    if h.endswith("_lakh") or h.endswith("_lakhs") or "(lakh)" in h or "lakh" in h or h.endswith("_lac"):
        return "INR_LAKH"
    if h.endswith("_k") or h.endswith("_thousand") or "thousand" in h:
        return "INR_THOUSAND"
    if h.endswith("_usd") or "(usd)" in h or "($)" in h:
        return "USD"
    if h.endswith("_inr") or "(inr)" in h or "(₹)" in h:
        return "INR"
    return None


def _has_synthetic_disclosure(text: str) -> bool:
    lowered = (text or "").casefold()
    return any(term in lowered for term in SYNTHETIC_DISCLOSURE_TERMS)


def _normalize_header_key(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", name.strip().casefold()).strip("_")


def _detect_column_mapping(raw_headers: list[str], overrides: dict[str, str] | None = None) -> dict[str, str | None]:
    by_exact = {h.strip().casefold(): h for h in raw_headers if h}
    by_norm = {_normalize_header_key(h): h for h in raw_headers if h}
    mapping: dict[str, str | None] = {}
    for canonical, aliases in CANONICAL_ALIASES.items():
        found = next((by_exact[a] for a in aliases if a in by_exact), None)
        if found is None:
            found = next((by_norm[_normalize_header_key(a)] for a in aliases if _normalize_header_key(a) in by_norm), None)
        mapping[canonical] = found
    if overrides:
        valid_header_set = set(raw_headers)
        for canonical, header_name in overrides.items():
            if canonical not in CANONICAL_ALIASES:
                continue
            if header_name in (None, ""):
                mapping[canonical] = None
            elif header_name in valid_header_set:
                mapping[canonical] = header_name
    return mapping


def _detect_date_format(raw_values: list[str], explicit_format: str | None = None) -> tuple[str | None, bool, list[str]]:
    """Inspect date values to determine format and detect DD/MM vs MM/DD ambiguity."""
    if explicit_format:
        cleaned = explicit_format.strip().upper()
        if cleaned in {"YYYY-MM", "YYYY-MM-DD", "YYYY/MM", "YYYY/MM/DD", "DD/MM/YYYY", "MM/DD/YYYY", "DD-MM-YYYY", "MM-DD-YYYY", "MMM YYYY", "AUTO"}:
            if cleaned != "AUTO":
                return cleaned, False, []

    non_empty = [v.strip() for v in raw_values if v and v.strip()]
    if not non_empty:
        return None, False, []

    if all(re.fullmatch(r"\d{4}-\d{2}", v) for v in non_empty):
        return "YYYY-MM", False, []
    if all(re.fullmatch(r"\d{4}-\d{2}-\d{2}", v) for v in non_empty):
        return "YYYY-MM-DD", False, []
    if all(re.fullmatch(r"\d{4}/\d{2}", v) for v in non_empty):
        return "YYYY/MM", False, []
    if all(re.fullmatch(r"\d{4}/\d{2}/\d{2}", v) for v in non_empty):
        return "YYYY/MM/DD", False, []
    if all(re.fullmatch(r"\d{4}-\d{2}(?:-\d{2})?", v) for v in non_empty):
        return "YYYY-MM", False, []

    slash_pattern = re.compile(r"^(\d{1,2})([/-])(\d{1,2})\2(\d{4})$")
    slash_matches = [slash_pattern.match(v) for v in non_empty]
    if all(m is not None for m in slash_matches):
        sep = slash_matches[0].group(2)
        firsts = [int(m.group(1)) for m in slash_matches]  # type: ignore[union-attr]
        seconds = [int(m.group(3)) for m in slash_matches]  # type: ignore[union-attr]
        has_first_gt_12 = any(x > 12 for x in firsts)
        has_second_gt_12 = any(x > 12 for x in seconds)
        if has_first_gt_12 and not has_second_gt_12:
            return f"DD{sep}MM{sep}YYYY", False, []
        if has_second_gt_12 and not has_first_gt_12:
            return f"MM{sep}DD{sep}YYYY", False, []
        if not has_first_gt_12 and not has_second_gt_12:
            return None, True, [f"DD{sep}MM{sep}YYYY", f"MM{sep}DD{sep}YYYY"]

    month_name_re = re.compile(r"^[A-Za-z]{3,9}[\s\-/]+\d{2,4}$|^\d{4}[\s\-/]+[A-Za-z]{3,9}$|^\d{1,2}[\s\-/]+[A-Za-z]{3,9}[\s\-/]+\d{2,4}$")
    if all(month_name_re.match(v) for v in non_empty):
        return "MMM YYYY", False, []

    return "AUTO", False, []


def parse_period_value(raw: str, date_format: str | None = None) -> str:
    """Parse a period/date string into canonical YYYY-MM or YYYY-MM-DD."""
    value = (raw or "").strip()
    if not value:
        raise ValueError("Period value is empty")

    fmt_hint = (date_format or "").strip().upper()

    if re.fullmatch(r"\d{4}-\d{2}", value):
        try:
            datetime.strptime(value, "%Y-%m")
        except ValueError as error:
            raise ValueError(f"Invalid calendar date in period: {value}") from error
        return value
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        try:
            datetime.strptime(value, "%Y-%m-%d")
        except ValueError as error:
            raise ValueError(f"Invalid calendar date in period: {value}") from error
        return value
    if re.fullmatch(r"\d{4}/\d{2}", value):
        try:
            dt = datetime.strptime(value, "%Y/%m")
        except ValueError as error:
            raise ValueError(f"Invalid calendar date in period: {value}") from error
        return dt.strftime("%Y-%m")
    if re.fullmatch(r"\d{4}/\d{2}/\d{2}", value):
        try:
            dt = datetime.strptime(value, "%Y/%m/%d")
        except ValueError as error:
            raise ValueError(f"Invalid calendar date in period: {value}") from error
        return dt.strftime("%Y-%m-%d")

    slash_m = re.fullmatch(r"(\d{1,2})([/-])(\d{1,2})\2(\d{4})", value)
    if slash_m:
        a, sep, b, year = int(slash_m.group(1)), slash_m.group(2), int(slash_m.group(3)), int(slash_m.group(4))
        if fmt_hint in {f"DD{sep}MM{sep}YYYY", "DMY", "DD/MM/YYYY", "DD-MM-YYYY"}:
            dt = datetime(year, b, a)
            return dt.strftime("%Y-%m-%d")
        if fmt_hint in {f"MM{sep}DD{sep}YYYY", "MDY", "MM/DD/YYYY", "MM-DD-YYYY"}:
            dt = datetime(year, a, b)
            return dt.strftime("%Y-%m-%d")
        if a > 12 and b <= 12:
            return datetime(year, b, a).strftime("%Y-%m-%d")
        if b > 12 and a <= 12:
            return datetime(year, a, b).strftime("%Y-%m-%d")
        raise ValueError(f"Ambiguous date '{value}': confirm whether format is DD{sep}MM{sep}YYYY or MM{sep}DD{sep}YYYY")

    # Month-name patterns (e.g., Apr 2024, April 2024, Apr-24, 01-Apr-2024, 2024 Apr)
    normalized = re.sub(r"[\s/\-]+", " ", value).strip()
    for py_fmt, out_fmt in (
        ("%b %Y", "%Y-%m"),
        ("%B %Y", "%Y-%m"),
        ("%b %y", "%Y-%m"),
        ("%B %y", "%Y-%m"),
        ("%Y %b", "%Y-%m"),
        ("%Y %B", "%Y-%m"),
        ("%d %b %Y", "%Y-%m-%d"),
        ("%d %B %Y", "%Y-%m-%d"),
        ("%d %b %y", "%Y-%m-%d"),
    ):
        try:
            return datetime.strptime(normalized, py_fmt).strftime(out_fmt)
        except ValueError:
            continue

    raise ValueError(f"Invalid calendar date or unsupported period format: {value}")


def _parse_decimal_amount(raw: str) -> tuple[Decimal, str | None]:
    """Parse formatted monetary string into (Decimal, inline_unit_hint)."""
    text = (raw or "").strip()
    if not text:
        raise ValueError("Value is empty")
    unit_hint: str | None = None
    lower = text.casefold()
    if "₹" in text or lower.startswith("rs.") or lower.startswith("rs ") or lower.startswith("inr"):
        unit_hint = "INR"
        text = re.sub(r"^(?:₹|rs\.?|inr)\s*", "", text, flags=re.IGNORECASE).strip()
    elif "$" in text or lower.startswith("usd"):
        unit_hint = "USD"
        text = re.sub(r"^(?:\$|usd)\s*", "", text, flags=re.IGNORECASE).strip()

    suffix_match = re.search(r"\s*(crores?|cr|lakhs?|lacs?|thousands?|k|l)\.?$", text, flags=re.IGNORECASE)
    if suffix_match:
        suf = suffix_match.group(1).casefold()
        if suf.startswith("cr"):
            unit_hint = "INR_CRORE"
        elif suf.startswith("l"):
            unit_hint = "INR_LAKH"
        elif suf.startswith("k") or suf.startswith("thousand"):
            unit_hint = "INR_THOUSAND"
        text = text[: suffix_match.start()].strip()

    text = text.replace(",", "").rstrip("%").strip()
    try:
        num = Decimal(text)
    except InvalidOperation as error:
        raise ValueError(f"Must be a valid decimal number (got '{raw}')") from error
    if not num.is_finite():
        raise ValueError("Value must be finite")
    return num, unit_hint


def _missing_months_between(periods: list[str], limit: int = MAX_MISSING_MONTHS) -> tuple[list[str], int]:
    if len(periods) < 2:
        return [], 0
    month_keys = sorted({p[:7] for p in periods if len(p) >= 7})
    if len(month_keys) < 2:
        return [], 0
    start_year, start_month = map(int, month_keys[0].split("-"))
    end_year, end_month = map(int, month_keys[-1].split("-"))
    present = set(month_keys)
    missing: list[str] = []
    total_missing = 0
    year, month = start_year, start_month
    while (year, month) <= (end_year, end_month):
        key = f"{year:04d}-{month:02d}"
        if key not in present:
            total_missing += 1
            if len(missing) < limit:
                missing.append(key)
        month += 1
        if month > 12:
            month = 1
            year += 1
    return missing, total_missing


def _fiscal_year_label(row: dict[str, Any]) -> str:
    explicit = row.get("fiscal_year")
    if explicit:
        return str(explicit).strip().upper()
    period = str(row.get("period") or "")
    parts = period[:7].split("-")
    if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
        year, month = int(parts[0]), int(parts[1])
        end_year = year + 1 if month >= 4 else year
        return f"FY{str(end_year)[-2:]}"
    return "Reported"


def _summarize_fiscal_years(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    groups: dict[str, list[dict[str, Any]]] = {}
    for row in sorted(rows, key=lambda r: r["period"]):
        groups.setdefault(_fiscal_year_label(row), []).append(row)
    summary: list[dict[str, Any]] = []
    for fy, fy_rows in groups.items():
        rev_sum = sum((Decimal(str(r["revenue"])) for r in fy_rows), Decimal("0"))
        summary.append({
            "fiscal_year": fy,
            "start_period": fy_rows[0]["period"],
            "end_period": fy_rows[-1]["period"],
            "period_count": len(fy_rows),
            "revenue_total": float(round(rev_sum, 2)),
        })
    return summary


def inspect_sales_csv(
    content: bytes,
    *,
    column_mapping: dict[str, str] | None = None,
    date_format: str | None = None,
    revenue_unit: str | None = None,
    financial_unit: str | None = None,
    allow_synthetic: bool = False,
    require_confirmed_ambiguous: bool = False,
) -> dict[str, Any]:
    """Parse and inspect a monthly sales CSV, returning normalized rows, errors, and preview metadata."""
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise ValueError("Sales CSV must use UTF-8 encoding") from error
    if not text.strip():
        raise ValueError("Sales CSV is empty")
    try:
        dialect = csv.Sniffer().sniff(text[:8192], delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    reader = csv.DictReader(io.StringIO(text), dialect=dialect)
    raw_headers = [h for h in (reader.fieldnames or []) if h and h.strip()]
    if not raw_headers:
        raise ValueError("Sales CSV must include a header row")

    normalized_header_set = {_normalize_header_key(h) for h in raw_headers}
    tx_headers = sorted(normalized_header_set & TRANSACTION_LEVEL_HEADERS)
    detected_mapping = _detect_column_mapping(raw_headers, overrides=None)
    applied_mapping = _detect_column_mapping(raw_headers, overrides=column_mapping)

    if tx_headers and not (applied_mapping.get("period") and applied_mapping.get("revenue")):
        raise ValueError(
            f"This file appears to contain transaction-level records ({', '.join(tx_headers[:4])}). "
            "Upload aggregated monthly summary data (period + monthly revenue) to the Sales CSV pipeline."
        )
    if tx_headers:
        raise ValueError(
            f"Transaction-level columns ({', '.join(tx_headers[:4])}) are not supported in the monthly Sales CSV pipeline. "
            "Please aggregate records to one row per month before uploading."
        )

    all_raw_rows = list(reader)
    if len(all_raw_rows) > MAX_SALES_CSV_ROWS:
        raise ValueError(f"Sales CSV has {len(all_raw_rows)} rows, exceeding the maximum of {MAX_SALES_CSV_ROWS} rows.")

    period_col = applied_mapping.get("period")
    revenue_col = applied_mapping.get("revenue")
    mapped_headers = {v for v in applied_mapping.values() if v}
    unmapped_headers = [h for h in raw_headers if h not in mapped_headers]

    errors: list[dict[str, Any]] = []
    def add_error(row_num: int, field: str, value: Any, message: str) -> None:
        if len(errors) < MAX_PREVIEW_ERRORS:
            errors.append({"row_number": row_num, "field": field, "value": str(value)[:120], "message": message})

    if not period_col:
        add_error(1, "period", "", "No period/month/date column detected; map it manually.")
    if not revenue_col:
        add_error(1, "revenue", "", "No sales/revenue column detected; map it manually.")

    raw_period_values = [(r.get(period_col) or "") for r in all_raw_rows] if period_col else []
    detected_date_fmt, ambiguous_date_fmt, candidate_date_fmts = _detect_date_format(raw_period_values, date_format)
    effective_date_fmt = date_format if (date_format and date_format.upper() != "AUTO") else detected_date_fmt

    explicit_rev_unit = normalize_unit(revenue_unit) if revenue_unit else None
    header_rev_unit = _infer_unit_from_header(revenue_col)
    effective_rev_unit = explicit_rev_unit or header_rev_unit

    explicit_fin_unit = normalize_unit(financial_unit) if financial_unit else None
    fin_header_unit = next(
        (_infer_unit_from_header(applied_mapping.get(f)) for f in FINANCIAL_FIELDS if _infer_unit_from_header(applied_mapping.get(f))),
        None,
    )
    effective_fin_unit = explicit_fin_unit or fin_header_unit

    ambiguous_unit = False
    if revenue_col and effective_rev_unit is None:
        rev_unit_col = applied_mapping.get("revenue_unit")
        curr_col = applied_mapping.get("currency")
        if not rev_unit_col and not curr_col:
            ambiguous_unit = True

    parsed_rows: list[dict[str, Any]] = []
    seen_periods: dict[str, int] = {}
    duplicate_periods: list[str] = []
    synthetic_rows_count = 0
    classification_cols = [
        applied_mapping[c] for c in ("data_classification", "revenue_status", "disclosure", "notes", "source")
        if applied_mapping.get(c)
    ]

    if period_col and revenue_col:
        for row_idx, row in enumerate(all_raw_rows, start=2):
            raw_period = (row.get(period_col) or "").strip()
            raw_rev = (row.get(revenue_col) or "").strip()
            if not raw_period and not raw_rev:
                continue  # skip trailing blank lines
            try:
                period = parse_period_value(raw_period, effective_date_fmt)
            except ValueError as err:
                add_error(row_idx, period_col, raw_period, str(err))
                continue

            if period in seen_periods:
                duplicate_periods.append(period)
                add_error(row_idx, period_col, raw_period, f"Duplicate period '{period}' (already on row {seen_periods[period]}).")
                continue

            is_synth = any(_has_synthetic_disclosure(row.get(col) or "") for col in classification_cols)
            if is_synth:
                synthetic_rows_count += 1
                if not allow_synthetic:
                    add_error(row_idx, "data_classification", period, f"Sales row for {period} is explicitly classified as synthetic or illustrative.")

            try:
                rev_dec, inline_rev_unit = _parse_decimal_amount(raw_rev)
                if rev_dec < 0:
                    raise ValueError(f"Sales value for {period} must be a finite non-negative number")
            except ValueError as err:
                add_error(row_idx, revenue_col, raw_rev, str(err))
                continue

            row_rev_unit_raw = row.get(applied_mapping["revenue_unit"]) if applied_mapping.get("revenue_unit") else None
            row_curr_raw = row.get(applied_mapping["currency"]) if applied_mapping.get("currency") else None
            row_rev_unit = (
                explicit_rev_unit
                or normalize_unit(row_rev_unit_raw)
                or normalize_unit(row_curr_raw)
                or inline_rev_unit
                or header_rev_unit
            )
            if inline_rev_unit or normalize_unit(row_rev_unit_raw) or normalize_unit(row_curr_raw):
                ambiguous_unit = False
            revenue_unit_label = (
                "as reported" if (row_rev_unit is None or row_rev_unit == "AS_REPORTED") else row_rev_unit
            )

            parsed: dict[str, Any] = {
                "period": period,
                "revenue": float(rev_dec),
                "revenue_unit": revenue_unit_label,
            }

            row_failed = False
            for field in OPTIONAL_NUMERIC_FIELDS:
                col = applied_mapping.get(field)
                if not col:
                    continue
                val_str = (row.get(col) or "").strip()
                if not val_str:
                    continue
                try:
                    num_dec, _ = _parse_decimal_amount(val_str)
                    number = float(num_dec)
                except ValueError as err:
                    add_error(row_idx, col, val_str, f"{col} for {period} must be a number")
                    row_failed = True
                    continue
                if not math.isfinite(number) or number < 0:
                    add_error(row_idx, col, val_str, f"{col} for {period} must be finite and non-negative")
                    row_failed = True
                    continue
                if field in INTEGER_FIELDS and not number.is_integer():
                    add_error(row_idx, col, val_str, f"{col} for {period} must be a whole number")
                    row_failed = True
                    continue
                if field in {"monthly_churn_rate", "retention_rate"}:
                    if number > 100:
                        add_error(row_idx, col, val_str, f"{col} for {period} cannot exceed 100")
                        row_failed = True
                        continue
                    if number <= 1:
                        number *= 100
                parsed[field] = int(number) if number.is_integer() and field not in {
                    "monthly_churn_rate", "retention_rate", "revenue_per_transaction", "revenue_per_active_customer",
                } else number

            fy_col = applied_mapping.get("fiscal_year")
            if fy_col and (row.get(fy_col) or "").strip():
                parsed["fiscal_year"] = (row.get(fy_col) or "").strip()

            financial_values: dict[str, str] = {}
            for field in FINANCIAL_FIELDS:
                col = applied_mapping.get(field)
                if not col:
                    continue
                val_str = (row.get(col) or "").strip()
                if not val_str:
                    continue
                try:
                    num_dec, _ = _parse_decimal_amount(val_str)
                except ValueError as err:
                    add_error(row_idx, col, val_str, f"{col} for {period} must be a decimal number")
                    row_failed = True
                    continue
                if field in {"operating_revenue", "operating_cost", "tax"} and num_dec < 0:
                    add_error(row_idx, col, val_str, f"{col} for {period} cannot be negative")
                    row_failed = True
                    continue
                financial_values[field] = format(num_dec, "f")

            if financial_values:
                fin_unit_col = applied_mapping.get("financial_unit")
                raw_fin_unit = (row.get(fin_unit_col) or "").strip() if fin_unit_col else ""
                if raw_fin_unit:
                    norm_fin = normalize_unit(raw_fin_unit)
                    if norm_fin not in {"INR", "INR_THOUSAND", "INR_LAKH", "INR_CRORE", "USD"}:
                        add_error(row_idx, fin_unit_col or "financial_unit", raw_fin_unit, f"{fin_unit_col} for {period} must be INR, INR_THOUSAND, INR_LAKH, INR_CRORE, or USD")
                        row_failed = True
                        continue
                    unit_out = norm_fin
                else:
                    unit_out = effective_fin_unit or "AS_REPORTED"
                parsed.update(financial_values)
                parsed["financial_unit"] = unit_out

            if applied_mapping.get("revenue_status"):
                parsed["source_status"] = (row.get(applied_mapping["revenue_status"]) or "").strip()
            if applied_mapping.get("data_classification"):
                parsed["data_classification"] = (row.get(applied_mapping["data_classification"]) or "").strip()
            elif is_synth:
                parsed["data_classification"] = "synthetic_demo"

            if not row_failed:
                parsed_rows.append(parsed)
                seen_periods[period] = row_idx

    parsed_rows.sort(key=lambda r: r["period"])
    missing_months, missing_month_count = _missing_months_between([r["period"] for r in parsed_rows])
    fiscal_years = _summarize_fiscal_years(parsed_rows)

    requires_confirmation: list[str] = []
    if ambiguous_date_fmt:
        requires_confirmation.append("date_format")
    if ambiguous_unit:
        requires_confirmation.append("unit")
    if synthetic_rows_count > 0 and not allow_synthetic:
        requires_confirmation.append("synthetic_demo")

    blocking_errors = len(errors) > 0 or len(parsed_rows) < 2
    if require_confirmed_ambiguous and ambiguous_date_fmt:
        blocking_errors = True

    sample_rows = parsed_rows[:5] + (parsed_rows[-3:] if len(parsed_rows) > 8 else [])

    return {
        "headers": raw_headers,
        "detected_mapping": detected_mapping,
        "applied_mapping": applied_mapping,
        "unmapped_headers": unmapped_headers,
        "date_format_detected": detected_date_fmt,
        "effective_date_format": effective_date_fmt,
        "ambiguous_date_format": ambiguous_date_fmt,
        "candidate_date_formats": candidate_date_fmts,
        "revenue_unit_detected": effective_rev_unit or "AS_REPORTED",
        "financial_unit_detected": effective_fin_unit or "AS_REPORTED",
        "ambiguous_unit": ambiguous_unit,
        "synthetic_detected": synthetic_rows_count > 0,
        "synthetic_rows_count": synthetic_rows_count,
        "data_classification": "synthetic_demo" if synthetic_rows_count > 0 else "founder_reported",
        "row_count": len(all_raw_rows),
        "valid_row_count": len(parsed_rows),
        "error_count": len(errors),
        "errors": errors,
        "duplicate_periods": sorted(set(duplicate_periods)),
        "missing_months": missing_months,
        "missing_month_count": missing_month_count,
        "fiscal_years": fiscal_years,
        "sample_rows": sample_rows,
        "requires_confirmation": requires_confirmation,
        "can_import": not blocking_errors and not (require_confirmed_ambiguous and ambiguous_date_fmt),
        "rows": parsed_rows,
    }


def parse_sales_csv_flexible(
    content: bytes,
    *,
    column_mapping: dict[str, str] | None = None,
    date_format: str | None = None,
    revenue_unit: str | None = None,
    financial_unit: str | None = None,
    allow_synthetic: bool = False,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Parse sales CSV with full Phase C flexibility; raise ValueError with precise message on invalid input."""
    result = inspect_sales_csv(
        content,
        column_mapping=column_mapping,
        date_format=date_format,
        revenue_unit=revenue_unit,
        financial_unit=financial_unit,
        allow_synthetic=allow_synthetic,
        require_confirmed_ambiguous=True,
    )
    if result["errors"]:
        raise ValueError(result["errors"][0]["message"])
    if result["ambiguous_date_format"]:
        candidates = " or ".join(result["candidate_date_formats"])
        raise ValueError(f"Ambiguous date format detected. Confirm whether dates are {candidates} before importing.")
    if len(result["rows"]) < 2:
        raise ValueError("At least two monthly sales rows are required for trend analysis")
    metadata = {
        "effective_date_format": result["effective_date_format"],
        "revenue_unit": result["revenue_unit_detected"],
        "financial_unit": result["financial_unit_detected"],
        "applied_mapping": {k: v for k, v in result["applied_mapping"].items() if v},
        "data_classification": result["data_classification"],
        "synthetic_rows_count": result["synthetic_rows_count"],
        "missing_month_count": result["missing_month_count"],
        "missing_months": result["missing_months"][:12],
        "fiscal_years": result["fiscal_years"],
    }
    return result["rows"], metadata
