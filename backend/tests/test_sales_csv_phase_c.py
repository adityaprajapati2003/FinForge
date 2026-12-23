import json
from decimal import Decimal

from tests.test_api import grant, register, startup_payload


def _build_120_month_fy17_fy26_csv(*, include_synthetic_tag: bool = True) -> bytes:
    """Build a 120-month synthetic demo dataset (April 2016 - March 2026, FY17-FY26)."""
    lines = [
        "Reporting_Month,Revenue_INR,Operating_Revenue_INR,Operating_Cost,Profit_After_Tax,Profit_Margin,Transactions,Active_Customers_End,Customer_Retention_Rate"
        + (",Data_Classification" if include_synthetic_tag else "")
    ]
    year, month = 2016, 4
    for idx in range(120):
        fy_end = year + 1 if month >= 4 else year
        rev = 100000 + idx * 5000  # deterministic linear growth
        cost = int(rev * 0.72)
        pat = rev - cost
        margin = round((pat / rev) * 100, 2)
        tx = 500 + idx * 10
        cust = 1000 + idx * 25
        ret = round(min(95.0, 62.0 + idx * 0.2), 2)
        row = f"{year:04d}-{month:02d},{rev},{rev},{cost},{pat},{margin},{tx},{cust},{ret}"
        if include_synthetic_tag:
            row += ",Synthetic demo fixture"
        lines.append(row)
        month += 1
        if month > 12:
            month = 1
            year += 1
    return "\n".join(lines).encode("utf-8")


def test_phase_c_120_month_fy17_fy26_preview_persist_and_agent_attribution(client):
    api, _factory = client
    founder, _ = register(api, "phasec-10y@example.in", "founder")
    other_founder, _ = register(api, "phasec-other@example.in", "founder")
    investor, _ = register(api, "phasec-inv@example.in", "investor")
    assert api.post("/api/v1/startups", headers=founder, json=startup_payload()).status_code == 201

    csv_120 = _build_120_month_fy17_fy26_csv(include_synthetic_tag=True)

    # Cross-role isolation on preview endpoint
    assert api.post(
        "/api/v1/founders/me/company-sales/preview",
        headers=investor,
        files={"file": ("aarohan_10y_demo.csv", csv_120, "text/csv")},
    ).status_code == 403

    # Preview without allow_synthetic flags synthetic_demo and blocks import without persisting
    prev_blocked = api.post(
        "/api/v1/founders/me/company-sales/preview",
        headers=founder,
        files={"file": ("aarohan_10y_demo.csv", csv_120, "text/csv")},
    )
    assert prev_blocked.status_code == 200
    pb = prev_blocked.json()
    assert pb["row_count"] == 120
    assert pb["synthetic_detected"] is True
    assert pb["synthetic_rows_count"] == 120
    assert pb["can_import"] is False
    assert "synthetic_demo" in pb["requires_confirmation"]
    assert api.get("/api/v1/founders/me/company-data", headers=founder).json()["sales"] is None

    # Preview with allow_synthetic=true unlocks import and summarizes all 10 fiscal years (FY17..FY26)
    prev_ok = api.post(
        "/api/v1/founders/me/company-sales/preview",
        headers=founder,
        files={"file": ("aarohan_10y_demo.csv", csv_120, "text/csv")},
        data={"allow_synthetic": "true"},
    )
    assert prev_ok.status_code == 200
    pok = prev_ok.json()
    assert pok["can_import"] is True
    assert pok["valid_row_count"] == 120
    assert pok["missing_month_count"] == 0
    assert [fy["fiscal_year"] for fy in pok["fiscal_years"]] == [
        "FY17", "FY18", "FY19", "FY20", "FY21", "FY22", "FY23", "FY24", "FY25", "FY26"
    ]
    assert all(fy["period_count"] == 12 for fy in pok["fiscal_years"])

    # Direct upload without synthetic confirmation fails cleanly (422)
    denied = api.post(
        "/api/v1/founders/me/company-sales",
        headers=founder,
        files={"file": ("aarohan_10y_demo.csv", csv_120, "text/csv")},
    )
    assert denied.status_code == 422

    # Confirmed upload persists atomically
    saved = api.post(
        "/api/v1/founders/me/company-sales",
        headers=founder,
        files={"file": ("aarohan_10y_demo.csv", csv_120, "text/csv")},
        data={"allow_synthetic": "true"},
    )
    assert saved.status_code == 201
    sbody = saved.json()
    assert sbody["record_count"] == 120
    assert sbody["data_classification"] == "synthetic_demo"
    assert len(sbody["fiscal_years"]) == 10

    # Persistence check + tenant isolation
    fetched = api.get("/api/v1/founders/me/company-data", headers=founder).json()["sales"]
    assert fetched["record_count"] == 120
    assert fetched["data_classification"] == "synthetic_demo"
    assert fetched["rows"][0]["period"] == "2016-04"
    assert fetched["rows"][-1]["period"] == "2026-03"
    assert api.get("/api/v1/founders/me/company-data", headers=other_founder).json()["sales"] is None

    # Exact Financial Analyst math & synthetic disclosure
    fy25_rev = sum(100000 + i * 5000 for i in range(96, 108))
    fy26_rev = sum(100000 + i * 5000 for i in range(108, 120))
    expected_yoy = round(((fy26_rev - fy25_rev) / fy25_rev) * 100, 2)
    run = api.post(
        "/api/v1/founders/me/agents/financial_analyst/run",
        headers=founder,
        json={"use_ai": False},
    )
    assert run.status_code == 201
    rb = run.json()
    assert rb["structured_result"]["period_count"] == 120
    assert rb["structured_result"]["yoy_growth_percent"] == expected_yoy
    assert "SYNTHETIC DEMO" in rb["summary"]
    assert any("synthetic/demo" in w.lower() for w in rb["warnings"])


def test_phase_c_flexible_dates_aliases_units_and_ambiguity_confirmation(client):
    api, _factory = client
    founder, _ = register(api, "phasec-flex@example.in", "founder")

    # 1. Ambiguous numeric dates (01/04/2025, 02/04/2025) must request confirmation
    ambig_csv = b"Period_Date,Turnover\n01/04/2025,100000\n02/04/2025,120000\n"
    prev = api.post(
        "/api/v1/founders/me/company-sales/preview",
        headers=founder,
        files={"file": ("ambig.csv", ambig_csv, "text/csv")},
        data={"mapping_json": json.dumps({"period": "Period_Date", "revenue": "Turnover"})},
    )
    assert prev.status_code == 200
    assert prev.json()["ambiguous_date_format"] is True
    assert prev.json()["ambiguous_unit"] is True
    assert set(prev.json()["requires_confirmation"]) >= {"date_format", "unit"}

    # Upload blocked without date_format confirmation
    assert api.post(
        "/api/v1/founders/me/company-sales",
        headers=founder,
        files={"file": ("ambig.csv", ambig_csv, "text/csv")},
        data={"mapping_json": json.dumps({"period": "Period_Date", "revenue": "Turnover"})},
    ).status_code == 422

    # Confirm DD/MM/YYYY + INR + manual column mapping -> persists cleanly
    ok = api.post(
        "/api/v1/founders/me/company-sales",
        headers=founder,
        files={"file": ("ambig.csv", ambig_csv, "text/csv")},
        data={
            "mapping_json": json.dumps({"period": "Period_Date", "revenue": "Turnover"}),
            "date_format": "DD/MM/YYYY",
            "revenue_unit": "INR",
        },
    )
    assert ok.status_code == 201
    rows = api.get("/api/v1/founders/me/company-data", headers=founder).json()["sales"]["rows"]
    assert [r["period"] for r in rows] == ["2025-04-01", "2025-04-02"]
    assert rows[0]["revenue_unit"] == "INR"

    # 2. Month-name format + inline INR/Crore shorthand (quoted CSV field for commas)
    month_csv = 'Billing_Month,Monthly_Sales\nApr 2025,"₹12,50,000"\nJun 2025,"₹15,00,000"\n'.encode("utf-8")
    mp = api.post(
        "/api/v1/founders/me/company-sales/preview",
        headers=founder,
        files={"file": ("months.csv", month_csv, "text/csv")},
    ).json()
    assert mp["can_import"] is True
    assert mp["missing_months"] == ["2025-05"]
    assert mp["missing_month_count"] == 1
    assert mp["sample_rows"][0]["period"] == "2025-04"
    assert mp["sample_rows"][0]["revenue"] == 1250000.0


def test_phase_c_rejects_transaction_level_logs_and_reports_duplicates(client):
    api, _factory = client
    founder, _ = register(api, "phasec-tx@example.in", "founder")

    # Transaction-level CSV must be rejected
    tx_csv = b"transaction_id,order_id,date,amount\nTX1,O1,2025-01-01,500\nTX2,O2,2025-01-02,800\n"
    res = api.post(
        "/api/v1/founders/me/company-sales/preview",
        headers=founder,
        files={"file": ("transactions.csv", tx_csv, "text/csv")},
    )
    assert res.status_code == 422
    assert "transaction-level" in res.json()["detail"].lower()

    # Duplicate period detection + row-level errors
    dup_csv = b"Month,Revenue_INR\n2025-01,1000\n2025-01,2000\n2025-02,-50\n"
    dup_prev = api.post(
        "/api/v1/founders/me/company-sales/preview",
        headers=founder,
        files={"file": ("dups.csv", dup_csv, "text/csv")},
    ).json()
    assert dup_prev["can_import"] is False
    assert dup_prev["duplicate_periods"] == ["2025-01"]
    assert dup_prev["error_count"] == 2
