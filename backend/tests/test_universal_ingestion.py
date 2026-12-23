"""Tests for Universal Data Processing, Intelligent Mapping & Multi-Module Routing."""

from __future__ import annotations

import io
import json
import zipfile
from decimal import Decimal
from pathlib import Path

import pytest
from app.services.universal_ingestion import (
    IngestionError,
    analyze_uploaded_file,
    detect_dataset_type,
    detect_file_format,
    infer_column_mapping,
    parse_number_decimal,
)


def _register_founder(http, email: str):
    from tests.test_api import register
    return register(http, email, "founder")[0]


def test_parse_number_decimal_formats():
    assert parse_number_decimal("₹12,50,000.50")[0] == Decimal("1250000.50")
    assert parse_number_decimal("1.234,56")[0] == Decimal("1234.56")
    assert parse_number_decimal("(2,500.00)")[0] == Decimal("-2500.00")
    assert parse_number_decimal("1.5 Cr")[0] == Decimal("15000000.00")
    assert parse_number_decimal("4.2 Lakh")[0] == Decimal("420000.00")
    assert parse_number_decimal("N/A")[0] is None


def test_unsupported_and_corrupted_formats_rejected(client, tmp_path):
    client, _ = client
    headers = _register_founder(client, "uni-bad@example.com")
    r_bad = client.post(
        "/api/v1/ingestion/upload",
        headers=headers,
        files={"file": ("notes.exe", b"MZ\x90\x00", "application/octet-stream")},
    )
    assert r_bad.status_code == 422
    assert r_bad.json()["detail"]["error_code"] == "UNSUPPORTED_FORMAT"

    r_zip = client.post(
        "/api/v1/ingestion/upload",
        headers=headers,
        files={"file": ("broken.zip", b"not-a-real-zip", "application/zip")},
    )
    assert r_zip.status_code == 422
    assert r_zip.json()["detail"]["error_code"] == "CORRUPTED_FILE"


def test_csv_transactions_routing_and_aggregates(client):
    client, _ = client
    headers = _register_founder(client, "uni-tx@example.com")
    csv_body = (
        "transaction_id,transaction_date,amount,customer_id,category\n"
        "TX-1,2024-04-05,1500.00,C1,UPI\n"
        "TX-2,2024-04-20,2500.00,C2,Card\n"
        "TX-3,2025-05-10,5000.00,C1,UPI\n"
        "TX-2,2024-04-20,2500.00,C2,Card\n"  # duplicate tx_ref
    )
    up = client.post(
        "/api/v1/ingestion/upload",
        headers=headers,
        files={"file": ("orders.csv", csv_body.encode("utf-8"), "text/csv")},
    )
    assert up.status_code == 200, up.text
    job = up.json()
    assert job["detected_dataset_type"] == "sales_transactions"
    assert job["duplicate_row_count"] == 1

    conf = client.post(f"/api/v1/ingestion/jobs/{job['id']}/confirm", headers=headers, json={})
    assert conf.status_code == 200, conf.text
    done = conf.json()
    assert done["status"] == "completed"
    assert done["result_summary"]["imported_rows"] == 3
    assert done["result_summary"]["duplicate_rows"] == 1

    agg = client.get("/api/v1/founders/me/transaction-aggregates", headers=headers)
    assert agg.status_code == 200
    data = agg.json()
    assert data["has_data"] is True
    assert data["total_transactions"] == 3
    assert data["total_amount_inr"] == 9000.0
    assert [f["fiscal_year"] for f in data["fiscal_years"]] == ["FY25", "FY26"]


def test_excel_multisheet_json_jsonl_parquet_and_zip(client, tmp_path):
    client, _ = client
    headers = _register_founder(client, "uni-multi@example.com")

    # 1. Excel multi-sheet (Expenses + Milestones)
    openpyxl = pytest.importorskip("openpyxl")
    wb = openpyxl.Workbook()
    ws1 = wb.active
    ws1.title = "Expenses"
    ws1.append(["expense_date", "expense_category", "expense_amount", "vendor"])
    ws1.append(["2025-04-01", "Cloud", 45000, "AWS"])
    ws2 = wb.create_sheet("Milestones")
    ws2.append(["milestone_title", "milestone_date", "description", "status"])
    ws2.append(["Series A Ready", "2025-06-01", "Completed audit", "completed"])
    xlsx_path = tmp_path / "company.xlsx"
    wb.save(xlsx_path)

    up_xlsx = client.post(
        "/api/v1/ingestion/upload",
        headers=headers,
        files={"file": ("company.xlsx", xlsx_path.read_bytes(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert up_xlsx.status_code == 200, up_xlsx.text
    jx = up_xlsx.json()
    assert set(jx["sheet_names"]) == {"Expenses", "Milestones"}
    assert jx["detected_dataset_type"] == "expenses_costs"

    # Switch sheet via preview -> detects Milestones
    pv = client.post(
        f"/api/v1/ingestion/jobs/{jx['id']}/preview",
        headers=headers,
        json={"selected_sheet": "Milestones"},
    )
    assert pv.status_code == 200, pv.text
    assert pv.json()["detected_dataset_type"] == "milestones"
    cm = client.post(f"/api/v1/ingestion/jobs/{jx['id']}/confirm", headers=headers, json={})
    assert cm.status_code == 200, cm.text
    assert cm.json()["result_summary"]["imported_rows"] == 1

    # 2. JSON (investor info -> staged without bypassing consent)
    inv_json = json.dumps([
        {"investor_name": "Alpha Fund", "check_size": "2 Cr", "investment_stage": "seed", "thesis": "FinTech"}
    ]).encode("utf-8")
    up_json = client.post(
        "/api/v1/ingestion/upload",
        headers=headers,
        files={"file": ("investors.json", inv_json, "application/json")},
    )
    assert up_json.status_code == 200
    assert up_json.json()["detected_dataset_type"] == "investor_info"
    c_inv = client.post(f"/api/v1/ingestion/jobs/{up_json.json()['id']}/confirm", headers=headers, json={})
    assert c_inv.status_code == 200
    assert "consent" in (c_inv.json()["result_summary"]["note"] or "").lower()

    # 3. JSONL (customer records)
    jsonl_body = (
        '{"customer_id":"C1","customer_name":"Acme","signup_date":"2025-01-01","plan":"Pro"}\n'
        '{"customer_id":"C2","customer_name":"Beta","signup_date":"2025-02-01","plan":"Free"}\n'
    ).encode("utf-8")
    up_jsonl = client.post(
        "/api/v1/ingestion/upload",
        headers=headers,
        files={"file": ("customers.jsonl", jsonl_body, "application/x-ndjson")},
    )
    assert up_jsonl.status_code == 200
    assert up_jsonl.json()["detected_dataset_type"] == "customer_records"
    c_jl = client.post(f"/api/v1/ingestion/jobs/{up_jsonl.json()['id']}/confirm", headers=headers, json={})
    assert c_jl.status_code == 200
    assert c_jl.json()["result_summary"]["imported_rows"] == 2

    # 4. Parquet (customer activity)
    pa = pytest.importorskip("pyarrow")
    pq = pytest.importorskip("pyarrow.parquet")
    table = pa.table({
        "activity_date": ["2025-04-01", "2025-05-01"],
        "retention_rate": [82.5, 84.0],
        "active_users": [120, 145],
    })
    pq_path = tmp_path / "activity.parquet"
    pq.write_table(table, pq_path)
    up_pq = client.post(
        "/api/v1/ingestion/upload",
        headers=headers,
        files={"file": ("activity.parquet", pq_path.read_bytes(), "application/octet-stream")},
    )
    assert up_pq.status_code == 200
    assert up_pq.json()["detected_dataset_type"] == "customer_activity"

    # 5. ZIP archive with multiple files + traversal guard
    zbuf = io.BytesIO()
    with zipfile.ZipFile(zbuf, "w") as zf:
        zf.writestr("sales/tx.csv", "transaction_id,transaction_date,amount\n1,2025-01-01,100\n")
        zf.writestr("research/market.json", '[{"tam": "10B", "cagr": "18%"}]')
    up_zip = client.post(
        "/api/v1/ingestion/upload",
        headers=headers,
        files={"file": ("bundle.zip", zbuf.getvalue(), "application/zip")},
    )
    assert up_zip.status_code == 200
    assert up_zip.json()["analysis_report"]["valid_row_count"] == 2


def test_ambiguous_dates_and_manual_mapping(client):
    client, _ = client
    headers = _register_founder(client, "uni-ambig@example.com")
    csv_body = (
        "custom_dt,custom_val,txn_id\n"
        "03/04/2025,100,T1\n"
        "05/06/2025,200,T2\n"
    )
    up = client.post(
        "/api/v1/ingestion/upload",
        headers=headers,
        files={"file": ("ambig.csv", csv_body.encode("utf-8"), "text/csv")},
    )
    assert up.status_code == 200
    job = up.json()
    assert job["analysis_report"]["needs_clarification"] is True

    pv = client.post(
        f"/api/v1/ingestion/jobs/{job['id']}/preview",
        headers=headers,
        json={
            "mapping_override": {"date": "custom_dt", "amount": "custom_val", "tx_ref": "txn_id"},
            "date_format": "DD/MM/YYYY",
            "selected_dataset_type": "sales_transactions",
        },
    )
    assert pv.status_code == 200
    conf = client.post(f"/api/v1/ingestion/jobs/{job['id']}/confirm", headers=headers, json={})
    assert conf.status_code == 200
    assert conf.json()["result_summary"]["imported_rows"] == 2
