"""Tests for Universal ZIP Multi-File Child-Job Ingestion."""

from __future__ import annotations

import io
import json
import zipfile

from tests.test_api import register


def test_zip_multifile_child_jobs_dedupe_and_unsupported_skip(client):
    api, _ = client
    headers, _uid = register(api, "zipchild@example.com", "founder")

    zbuf = io.BytesIO()
    with zipfile.ZipFile(zbuf, "w") as zf:
        zf.writestr(
            "sales/tx.csv",
            "transaction_id,transaction_date,amount,customer_id\n"
            "ZT-1,2025-04-01,1200,C1\n"
            "ZT-2,2025-04-10,800,C2\n",
        )
        zf.writestr(
            "ops/expenses.json",
            json.dumps([
                {"expense_date": "2025-04-05", "expense_category": "Cloud", "expense_amount": 5000, "vendor": "AWS"}
            ]),
        )
        zf.writestr("misc/readme.exe", b"MZ\x90\x00")
    payload = zbuf.getvalue()

    up = api.post(
        "/api/v1/ingestion/upload",
        headers=headers,
        files={"file": ("bundle.zip", payload, "application/zip")},
    )
    assert up.status_code == 200, up.text
    job_id = up.json()["id"]

    conf = api.post(f"/api/v1/ingestion/jobs/{job_id}/confirm", headers=headers, json={})
    assert conf.status_code == 200, conf.text
    summary = conf.json()["result_summary"]
    assert summary["completed_children"] == 2
    assert summary["skipped_children"] == 1
    assert summary["failed_children"] == 0
    assert summary["imported_rows"] == 3
    child_ids = [c["child_job_id"] for c in summary["children"] if c.get("child_job_id")]
    assert len(child_ids) == 2

    # Verify transactions persisted into transaction aggregates
    agg = api.get("/api/v1/founders/me/transaction-aggregates", headers=headers).json()
    assert agg["total_transactions"] == 2
    assert agg["total_amount_inr"] == 2000.0

    # Verify expenses routed into founder_data_entities
    ents = api.get("/api/v1/founders/me/data-entities?entity_type=expenses_costs", headers=headers).json()["entities"]
    assert len(ents) == 1

    # Re-upload identical ZIP -> inner files skipped as duplicates!
    up2 = api.post(
        "/api/v1/ingestion/upload",
        headers=headers,
        files={"file": ("bundle_retry.zip", payload, "application/zip")},
    )
    assert up2.status_code == 200
    conf2 = api.post(f"/api/v1/ingestion/jobs/{up2.json()['id']}/confirm", headers=headers, json={})
    assert conf2.status_code == 200
    s2 = conf2.json()["result_summary"]
    assert s2["completed_children"] == 0
    assert s2["skipped_children"] == 3  # 2 duplicates + 1 unsupported


def test_zip_rejects_path_traversal(client):
    api, _ = client
    headers, _uid = register(api, "ziptrap@example.com", "founder")
    zbuf = io.BytesIO()
    with zipfile.ZipFile(zbuf, "w") as zf:
        zf.writestr("../evil.csv", "a,b\n1,2\n")
    res = api.post(
        "/api/v1/ingestion/upload",
        headers=headers,
        files={"file": ("bad.zip", zbuf.getvalue(), "application/zip")},
    )
    assert res.status_code == 422
    assert res.json()["detail"]["error_code"] == "UNSAFE_ARCHIVE"
