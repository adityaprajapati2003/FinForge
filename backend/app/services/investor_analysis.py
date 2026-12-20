import csv
import io
import math
import re
from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Any

SYNTHETIC_DISCLOSURE_TERMS = (
    "synthetic",
    "fictional",
    "illustrative",
    "sample data",
    "simulated",
    "placeholder",
)


def _parse_period_date(period: str) -> datetime:
    fmt = "%Y-%m-%d" if len(period) == 10 else "%Y-%m"
    try:
        return datetime.strptime(period, fmt)
    except ValueError as error:
        raise ValueError(f"Invalid calendar date in period: {period}") from error


def _has_synthetic_disclosure(text: str) -> bool:
    lowered = (text or "").casefold()
    return any(term in lowered for term in SYNTHETIC_DISCLOSURE_TERMS)


def _missing_months_between(periods: list[str]) -> list[str]:
    if len(periods) < 2:
        return []
    month_keys = sorted({(p[:7]) for p in periods})
    start_year, start_month = map(int, month_keys[0].split("-"))
    end_year, end_month = map(int, month_keys[-1].split("-"))
    present = set(month_keys)
    missing: list[str] = []
    year, month = start_year, start_month
    while (year, month) <= (end_year, end_month):
        key = f"{year:04d}-{month:02d}"
        if key not in present:
            missing.append(key)
        month += 1
        if month > 12:
            month = 1
            year += 1
        if len(missing) >= 24:
            break
    return missing


def parse_sales_csv(
    content: bytes,
    *,
    column_mapping: dict[str, str] | None = None,
    date_format: str | None = None,
    revenue_unit: str | None = None,
    financial_unit: str | None = None,
    allow_synthetic: bool = False,
) -> list[dict[str, Any]]:
    from app.services.sales_csv import parse_sales_csv_flexible

    rows, _meta = parse_sales_csv_flexible(
        content,
        column_mapping=column_mapping,
        date_format=date_format,
        revenue_unit=revenue_unit,
        financial_unit=financial_unit,
        allow_synthetic=allow_synthetic,
    )
    return rows


def _legacy_parse_sales_csv_unused(content: bytes) -> list[dict[str, Any]]:
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise ValueError("Sales CSV must use UTF-8 encoding") from error
    try:
        dialect = csv.Sniffer().sniff(text[:8192], delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    reader = csv.DictReader(io.StringIO(text), dialect=dialect)
    if not reader.fieldnames:
        raise ValueError("Sales CSV must include a header row")
    headers = {name.strip().casefold(): name for name in reader.fieldnames if name}

    def find_column(*names: str) -> str | None:
        return next((headers[name] for name in names if name in headers), None)

    period_column = find_column("month", "period", "date")
    revenue_column = find_column("sales", "revenue", "sales_inr", "revenue_inr", "monthly_sales_inr")
    if period_column is None or revenue_column is None:
        raise ValueError(
            "Sales CSV needs a month or date column and a sales, revenue, "
            "or Monthly_Sales_INR column"
        )

    optional_columns = {
        "gross_revenue": find_column("gross_revenue", "gross_sales"),
        "net_sales": find_column("net_sales", "net_revenue"),
        "fiscal_year": find_column("fiscal_year", "financial_year"),
        "transactions": find_column("transactions", "tx", "paid_purchase_transactions"),
        "revenue_per_transaction": find_column(
            "revenue_per_transaction",
            "avg_revenue_per_paid_transaction_inr",
        ),
        "active_customers_start": find_column("active_customers_start"),
        "new_customers": find_column("new_customers"),
        "churned_customers": find_column("churned_customers", "churn_customers"),
        "active_customers_end": find_column("active_customers_end", "active_customers"),
        "monthly_churn_rate": find_column(
            "monthly_customer_churn_rate", "monthly_churn_rate", "churn_rate"
        ),
        "retention_rate": find_column("customer_retention_rate", "retention_rate"),
        "revenue_per_active_customer": find_column("revenue_per_active_customer_inr"),
    }
    financial_columns = {
        "operating_revenue": find_column("operating_revenue", "operating_revenue_inr"),
        "operating_cost": find_column("operating_cost", "operating_costs", "operating_expenses"),
        "gross_profit": find_column("gross_profit"),
        "net_profit": find_column("net_profit"),
        "profit_after_tax": find_column("profit_after_tax", "pat"),
        "tax": find_column("tax", "tax_expense"),
        "profit_margin": find_column("profit_margin", "profit_margin_percent"),
    }
    financial_unit_column = find_column("financial_unit", "financials_unit")
    classification_columns = [
        column for column in (
            find_column("data_classification"),
            find_column("revenue_status"),
            find_column("disclosure"),
            find_column("notes"),
            find_column("source"),
        ) if column
    ]
    data_classification_column = find_column("data_classification")
    revenue_status_column = find_column("revenue_status")

    rows = []
    seen_periods = set()
    for row in reader:
        period = (row.get(period_column) or "").strip()
        if not period or not re.fullmatch(r"\d{4}-\d{2}(?:-\d{2})?", period):
            raise ValueError("Each sales period must use YYYY-MM or YYYY-MM-DD format")
        _parse_period_date(period)
        if period in seen_periods:
            raise ValueError(f"Sales CSV contains a duplicate period: {period}")
        if any(_has_synthetic_disclosure(row.get(column) or "") for column in classification_columns):
            raise ValueError(
                f"Sales row for {period} is explicitly classified as synthetic or illustrative"
            )
        try:
            revenue = float((row.get(revenue_column) or "").replace(",", "").strip())
        except ValueError as error:
            raise ValueError(f"Sales value for {period} must be a number") from error
        if not math.isfinite(revenue) or revenue < 0:
            raise ValueError(f"Sales value for {period} must be a finite non-negative number")
        parsed = {
            "period": period,
            "revenue": revenue,
            "revenue_unit": "INR" if revenue_column.casefold().endswith("_inr") else "as reported",
        }
        for field, column in optional_columns.items():
            if not column:
                continue
            value = (row.get(column) or "").strip()
            if not value:
                continue
            if field == "fiscal_year":
                parsed[field] = value
                continue
            try:
                number = float(value.replace(",", ""))
            except ValueError as error:
                raise ValueError(f"{column} for {period} must be a number") from error
            if not math.isfinite(number) or number < 0:
                raise ValueError(f"{column} for {period} must be finite and non-negative")
            if field in {
                "transactions", "active_customers_start", "new_customers",
                "churned_customers", "active_customers_end",
            } and not number.is_integer():
                raise ValueError(f"{column} for {period} must be a whole number")
            if field in {"monthly_churn_rate", "retention_rate"}:
                if number > 100:
                    raise ValueError(f"{column} for {period} cannot exceed 100")
                if number <= 1:
                    number *= 100
            parsed[field] = int(number) if number.is_integer() and field not in {
                "monthly_churn_rate", "retention_rate", "revenue_per_transaction",
                "revenue_per_active_customer",
            } else number
        financial_values: dict[str, str] = {}
        for field, column in financial_columns.items():
            if not column:
                continue
            value = (row.get(column) or "").strip()
            if not value:
                continue
            try:
                number = Decimal(value.replace(",", ""))
            except InvalidOperation as error:
                raise ValueError(f"{column} for {period} must be a decimal number") from error
            if not number.is_finite():
                raise ValueError(f"{column} for {period} must be finite")
            if field in {"operating_revenue", "operating_cost", "tax"} and number < 0:
                raise ValueError(f"{column} for {period} cannot be negative")
            financial_values[field] = format(number, "f")
        if financial_values:
            unit = (row.get(financial_unit_column) or "").strip().upper() if financial_unit_column else ""
            valid_units = {"INR", "INR_THOUSAND", "INR_LAKH", "INR_CRORE"}
            if unit and unit not in valid_units:
                raise ValueError(
                    f"{financial_unit_column} for {period} must be INR, INR_THOUSAND, INR_LAKH, or INR_CRORE"
                )
            if not unit:
                headers_for_unit = [
                    column.casefold() for column in financial_columns.values() if column
                ]
                unit = "INR" if any(column.endswith("_inr") for column in headers_for_unit) else "AS_REPORTED"
            parsed.update(financial_values)
            parsed["financial_unit"] = unit
        if revenue_status_column:
            parsed["source_status"] = (row.get(revenue_status_column) or "").strip()
        if data_classification_column:
            parsed["data_classification"] = (
                row.get(data_classification_column) or ""
            ).strip()
        rows.append(parsed)
        seen_periods.add(period)
    if len(rows) < 2:
        raise ValueError("At least two monthly sales rows are required for trend analysis")
    return sorted(rows, key=lambda row: row["period"])


def parse_testimonials(content: bytes, filename: str) -> list[str]:
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise ValueError("Testimonial file must use UTF-8 encoding") from error
    if filename.casefold().endswith(".txt"):
        lines = [line.strip() for line in text.splitlines() if line.strip()]
        for line in lines:
            lowered = line.casefold()
            if (
                lowered.startswith("disclosure:")
                or lowered.startswith("note:")
                or "fictional illustrative testimonial" in lowered
                or "synthetic customer testimonial" in lowered
            ) and _has_synthetic_disclosure(lowered):
                raise ValueError("Testimonial file contains entries disclosed as fictional or illustrative")
        items = lines
    else:
        try:
            dialect = csv.Sniffer().sniff(text[:8192], delimiters=",;\t")
        except csv.Error:
            dialect = csv.excel
        reader = csv.DictReader(io.StringIO(text), dialect=dialect)
        if not reader.fieldnames:
            raise ValueError("Testimonial CSV must include a header row")
        headers = {name.strip().casefold(): name for name in reader.fieldnames if name}
        column = next(
            (
                headers[key]
                for key in ("testimonial", "quote", "feedback", "testimonial_text", "text")
                if key in headers
            ),
            None,
        )
        if column is None:
            raise ValueError(
                "Testimonial CSV needs a testimonial, quote, feedback, or Testimonial_Text column"
            )
        disclosure_columns = [
            headers[key]
            for key in ("disclosure", "data_classification", "source", "status", "notes")
            if key in headers
        ]
        rows = list(reader)
        if any(
            any(_has_synthetic_disclosure(row.get(disclosure) or "") for disclosure in disclosure_columns)
            for row in rows
        ):
            raise ValueError("Testimonial file contains entries disclosed as fictional or illustrative")
        items = [(row.get(column) or "").strip() for row in rows]
        items = [item for item in items if item]
    if not items:
        raise ValueError("Add at least one customer testimonial")
    if len(items) > 1000 or any(len(item) > 2000 for item in items):
        raise ValueError("Testimonial files are limited to 1,000 entries of 2,000 characters each")
    return items


def analyze_company_data(
    sales_dataset: dict[str, Any] | None,
    testimonials_dataset: dict[str, Any] | None,
    *,
    company_details_available: bool = True,
) -> dict[str, Any]:
    sales = sales_dataset.get("rows", []) if sales_dataset else []
    testimonials = testimonials_dataset.get("items", []) if testimonials_dataset else []
    metrics = None
    source_reported_metrics = None
    derived_metrics = None
    data_coverage = None
    explainable_factors: list[dict[str, Any]] = []
    structured_recommendations: list[dict[str, Any]] = []
    recommendations: list[str] = []

    if company_details_available and sales_dataset and testimonials_dataset and len(sales) >= 2 and testimonials:
        first = sales[0]
        last = sales[-1]
        revenues = [float(row["revenue"]) for row in sales]
        first_revenue = revenues[0]
        last_revenue = revenues[-1]
        change = (
            round(((last_revenue - first_revenue) / first_revenue) * 100, 2)
            if first_revenue > 0 else None
        )
        mom_changes = [
            ((revenues[i] - revenues[i - 1]) / revenues[i - 1]) * 100
            for i in range(1, len(revenues))
            if revenues[i - 1] > 0
        ]
        avg_mom = round(sum(mom_changes) / len(mom_changes), 2) if mom_changes else None
        min_rev = min(revenues)
        max_rev = max(revenues)
        peak_to_trough = round(max_rev / min_rev, 2) if min_rev > 0 else None
        avg_monthly_sales = round(sum(revenues) / len(revenues), 2)

        metrics = {
            "period_count": len(sales),
            "first_period": first["period"],
            "last_period": last["period"],
            "reported_sales_total": round(sum(revenues), 2),
            "revenue_unit": first.get("revenue_unit", "as reported"),
            "change_first_to_last_percent": change,
            "testimonial_count": len(testimonials),
        }
        source_reported_metrics = {
            "period_count": len(sales),
            "first_period": first["period"],
            "last_period": last["period"],
            "reported_sales_total": metrics["reported_sales_total"],
            "revenue_unit": metrics["revenue_unit"],
            "testimonial_count": len(testimonials),
            "sales_filename": sales_dataset.get("filename"),
            "testimonials_filename": testimonials_dataset.get("filename"),
        }
        derived_metrics = {
            "average_monthly_sales": {
                "value": avg_monthly_sales,
                "unit": metrics["revenue_unit"],
                "basis": "Arithmetic mean of uploaded period revenue rows.",
            },
            "change_first_to_last_percent": {
                "value": change,
                "unit": "%",
                "basis": "((last_period_revenue - first_period_revenue) / first_period_revenue) * 100; not annualized.",
            },
            "average_period_over_period_growth_percent": {
                "value": avg_mom,
                "unit": "%",
                "basis": "Mean of consecutive period percentage changes where prior period > 0.",
            },
            "peak_to_trough_sales_ratio": {
                "value": peak_to_trough,
                "unit": "x",
                "basis": "Maximum period revenue divided by minimum non-zero period revenue.",
            },
        }

        if all("transactions" in row for row in sales):
            metrics["reported_transactions_total"] = sum(row["transactions"] for row in sales)
            source_reported_metrics["reported_transactions_total"] = metrics["reported_transactions_total"]
        if all("new_customers" in row for row in sales):
            metrics["reported_new_customers_total"] = sum(row["new_customers"] for row in sales)
            source_reported_metrics["reported_new_customers_total"] = metrics["reported_new_customers_total"]
        if all("churned_customers" in row for row in sales):
            metrics["reported_churned_customers_total"] = sum(row["churned_customers"] for row in sales)
            source_reported_metrics["reported_churned_customers_total"] = metrics["reported_churned_customers_total"]
        if all("active_customers_end" in row for row in sales):
            metrics["latest_reported_active_customers"] = last["active_customers_end"]
            source_reported_metrics["latest_reported_active_customers"] = metrics["latest_reported_active_customers"]
        if all("active_customers_start" in row and "active_customers_end" in row for row in sales):
            metrics["reported_net_customer_change"] = (
                last["active_customers_end"] - first["active_customers_start"]
            )
            derived_metrics["reported_net_customer_change"] = {
                "value": metrics["reported_net_customer_change"],
                "unit": "customers",
                "basis": "Last period active_customers_end minus first period active_customers_start.",
            }
        if all("retention_rate" in row for row in sales):
            metrics["average_reported_retention_percent"] = round(
                sum(row["retention_rate"] for row in sales) / len(sales), 2
            )
            source_reported_metrics["average_reported_retention_percent"] = metrics["average_reported_retention_percent"]
        if all("monthly_churn_rate" in row for row in sales):
            metrics["average_reported_monthly_churn_percent"] = round(
                sum(row["monthly_churn_rate"] for row in sales) / len(sales), 2
            )
            source_reported_metrics["average_reported_monthly_churn_percent"] = metrics["average_reported_monthly_churn_percent"]
        if all("revenue_per_transaction" in row for row in sales):
            metrics["average_reported_revenue_per_transaction"] = round(
                sum(row["revenue_per_transaction"] for row in sales) / len(sales), 2
            )
            source_reported_metrics["average_reported_revenue_per_transaction"] = metrics["average_reported_revenue_per_transaction"]
        if all("revenue_per_active_customer" in row for row in sales):
            metrics["average_reported_revenue_per_active_customer"] = round(
                sum(row["revenue_per_active_customer"] for row in sales) / len(sales), 2
            )
            source_reported_metrics["average_reported_revenue_per_active_customer"] = metrics["average_reported_revenue_per_active_customer"]

        missing_months = _missing_months_between([row["period"] for row in sales])
        optional_tracked = [
            "transactions", "new_customers", "churned_customers",
            "active_customers_end", "retention_rate", "monthly_churn_rate",
            "revenue_per_transaction", "revenue_per_active_customer",
        ]
        present_optional = [k for k in optional_tracked if all(k in row for row in sales)]
        missing_optional = [k for k in optional_tracked if k not in present_optional]
        caveats = [
            "All figures come from user-uploaded CSV/testimonial files and are unverified against bank statements, GST filings, or audited accounts.",
            "No predictive funding-outcome model is applied; descriptive metrics do not measure probability of raising capital.",
            "Company details PDF is stored as a diligence artifact and is not automatically text-extracted.",
        ]
        if missing_months:
            caveats.append(
                f"Detected {len(missing_months)} missing calendar month(s) in the uploaded range ({', '.join(missing_months[:6])})."
            )
        if missing_optional:
            caveats.append(
                f"Optional unit-economics columns not fully present across all periods: {', '.join(missing_optional)}."
            )

        data_coverage = {
            "first_period": first["period"],
            "last_period": last["period"],
            "period_count": len(sales),
            "missing_calendar_months": missing_months,
            "optional_fields_present": present_optional,
            "optional_fields_missing": missing_optional,
            "caveats": caveats,
        }

        explainable_factors.append({
            "factor": "Revenue Trajectory (Descriptive)",
            "signal": "Positive" if (change is not None and change > 0) else ("Declining" if (change is not None and change < 0) else "Neutral / Undefined"),
            "evidence": f"{first['period']} -> {last['period']}: {change}% change ({metrics['reported_sales_total']:,.2f} {metrics['revenue_unit']} total).",
            "caveat": "Arithmetic comparison across uploaded periods only; not annualized or benchmarked.",
        })
        if "average_reported_retention_percent" in metrics or "average_reported_monthly_churn_percent" in metrics:
            ret_val = metrics.get("average_reported_retention_percent")
            churn_val = metrics.get("average_reported_monthly_churn_percent")
            explainable_factors.append({
                "factor": "Customer Retention & Churn",
                "signal": "Strong retention" if (ret_val is not None and ret_val >= 90) else "Review churn drivers",
                "evidence": (
                    f"Average retention: {ret_val}%." if ret_val is not None else ""
                ) + (
                    f" Average monthly churn: {churn_val}%." if churn_val is not None else ""
                ),
                "caveat": "Simple mean of period rates reported in CSV; cohort-level survival not verified.",
            })
        explainable_factors.append({
            "factor": "Time-Series Coverage",
            "signal": "Adequate window" if len(sales) >= 6 and not missing_months else "Limited or gapped window",
            "evidence": f"{len(sales)} period(s) uploaded; {len(missing_months)} missing calendar month(s).",
            "caveat": "Fewer than 6 continuous months limits seasonality and trend interpretation.",
        })
        explainable_factors.append({
            "factor": "Customer Feedback Volume",
            "signal": "Multiple statements" if len(testimonials) >= 5 else "Small sample",
            "evidence": f"{len(testimonials)} user-supplied customer statement(s) in {testimonials_dataset['filename']}.",
            "caveat": "Count only; statements are unverified and not sentiment-scored.",
        })

        if len(sales) < 6:
            msg = "Add more dated monthly sales records; the current trend covers fewer than six periods."
            recommendations.append(msg)
            structured_recommendations.append({
                "id": "extend_sales_history",
                "priority": "high",
                "title": "Extend monthly sales coverage to at least 6 periods",
                "detail": msg,
                "motivating_evidence": f"period_count = {len(sales)} ({first['period']} to {last['period']})",
                "action_route": "/investor/documents",
            })
        if missing_months:
            msg = f"Fill or explain missing calendar months in the sales history ({', '.join(missing_months[:4])})."
            recommendations.append(msg)
            structured_recommendations.append({
                "id": "resolve_month_gaps",
                "priority": "medium",
                "title": "Resolve missing calendar months in sales series",
                "detail": msg,
                "motivating_evidence": f"missing_calendar_months = {', '.join(missing_months[:4])}",
                "action_route": "/investor/documents",
            })
        if change is not None and change < 0:
            msg = "Review the drivers of the reported sales decline and validate the uploaded periods and units."
            recommendations.append(msg)
            structured_recommendations.append({
                "id": "investigate_revenue_decline",
                "priority": "high",
                "title": "Investigate drivers of reported revenue decline",
                "detail": msg,
                "motivating_evidence": f"change_first_to_last_percent = {change}%",
                "action_route": "/investor/agent",
            })
        if len(testimonials) < 5:
            msg = "Collect more consented, representative customer feedback before drawing customer-demand conclusions."
            recommendations.append(msg)
            structured_recommendations.append({
                "id": "expand_testimonials",
                "priority": "medium",
                "title": "Gather at least 5 consented customer testimonials",
                "detail": msg,
                "motivating_evidence": f"testimonial_count = {len(testimonials)}",
                "action_route": "/investor/documents",
            })
        if missing_optional:
            msg = f"Provide missing unit-economics columns ({', '.join(missing_optional[:4])}) for deeper diligence."
            structured_recommendations.append({
                "id": "complete_unit_economics",
                "priority": "low",
                "title": "Include optional retention and unit-economics columns",
                "detail": msg,
                "motivating_evidence": f"missing_optional_columns = {', '.join(missing_optional[:4])}",
                "action_route": "/investor/documents",
            })
        verify_msg = "Confirm the sales units, currency, and source records; the uploaded file does not establish independent verification."
        recommendations.append(verify_msg)
        structured_recommendations.append({
            "id": "verify_primary_records",
            "priority": "high",
            "title": "Verify uploaded numbers against primary financial records",
            "detail": verify_msg,
            "motivating_evidence": f"reported_sales_total = {metrics['reported_sales_total']:,.2f} {metrics['revenue_unit']}",
            "action_route": "/investor/documents",
        })

    missing = []
    if not company_details_available:
        missing.append("company details PDF")
    if sales_dataset is None:
        missing.append("sales CSV")
    if testimonials_dataset is None:
        missing.append("customer testimonials")
    if not metrics:
        for item in missing:
            msg = f"Upload {item} before analyzing company performance."
            recommendations.append(msg)
            structured_recommendations.append({
                "id": f"upload_{item.replace(' ', '_')}",
                "priority": "high",
                "title": f"Upload required {item}",
                "detail": msg,
                "motivating_evidence": f"missing_input = {item}",
                "action_route": "/investor/documents",
            })

    readiness_items = [
        {
            "key": "company_details_pdf",
            "label": "Company details PDF",
            "present": company_details_available,
            "verified": False,
            "note": "Stored in file volume; requires manual diligence review." if company_details_available else "Required to unlock dashboard.",
        },
        {
            "key": "sales_csv",
            "label": "Dated monthly sales CSV (>=2 periods)",
            "present": bool(sales_dataset and len(sales) >= 2),
            "verified": False,
            "note": f"{len(sales)} periods uploaded." if sales_dataset else "Missing sales CSV.",
        },
        {
            "key": "customer_testimonials",
            "label": "Consented customer testimonials",
            "present": bool(testimonials_dataset and len(testimonials) >= 1),
            "verified": False,
            "note": f"{len(testimonials)} statement(s) uploaded." if testimonials_dataset else "Missing testimonials.",
        },
        {
            "key": "six_month_coverage",
            "label": "At least 6 monthly sales periods",
            "present": len(sales) >= 6,
            "verified": False,
            "note": f"{len(sales)} of 6 recommended periods present." if sales_dataset else "Pending sales CSV.",
        },
    ]
    present_readiness_count = sum(1 for item in readiness_items if item["present"])
    readiness_summary = {
        "output_type": "evidence_readiness",
        "is_prediction": False,
        "funding_probability_influenced": False,
        "present_count": present_readiness_count,
        "required_count": len(readiness_items),
        "completeness": round(present_readiness_count / len(readiness_items), 2),
        "items": readiness_items,
    }

    return {
        "analysis_ready": metrics is not None,
        "missing_inputs": missing,
        "metrics": metrics,
        "source_reported_metrics": source_reported_metrics,
        "derived_metrics": derived_metrics,
        "data_coverage": data_coverage,
        "explainable_factors": explainable_factors,
        "readiness_summary": readiness_summary,
        "recommendations": recommendations,
        "structured_recommendations": structured_recommendations,
        "fundability_score": None,
        "accuracy": None,
        "model_status": "unavailable",
        "model_limitation": (
            "No validated fundability model is trained on real historical funding outcomes for these "
            "investor-provided company records. Predictions are unavailable; this page reports "
            "uploaded-data metrics, coverage caveats, and evidence-linked recommendations only."
        ),
    }
