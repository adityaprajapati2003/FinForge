import io
import zipfile


def _auth_headers(client, email, role="investor"):
    client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword!123",
            "role": role,
            "display_name": f"{role.title()} User",
            "consents": [
                {"purpose": "account_storage", "granted": True},
                {"purpose": "investor_matching", "granted": True},
                {"purpose": "investor_discovery", "granted": True},
                {"purpose": "investor_profile_sharing", "granted": True},
                {"purpose": "company_data_storage", "granted": True},
            ],
        },
    )
    tok = client.post(
        "/api/v1/auth/token",
        json={"email": email, "password": "StrongPassword!123"},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {tok}"}


def _make_docx_bytes(text: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr(
            "word/document.xml",
            f'<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body></w:document>',
        )
    return buf.getvalue()


def test_investor_profile_photo_and_mass_assignment_guard(client):
    http, _ = client
    h1 = _auth_headers(http, "inv-photo-1@example.com")
    h2 = _auth_headers(http, "inv-photo-2@example.com")
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 24

    up = http.post(
        "/api/v1/investors/me/profile-photo",
        headers=h1,
        files={"file": ("avatar.png", png_bytes, "image/png")},
    )
    assert up.status_code == 200
    assert up.json()["has_profile_photo"] is True

    # Updating profile fields must preserve photo and strip reserved keys
    upd = http.put(
        "/api/v1/investors/me/profile",
        headers=h1,
        json={
            "display_name": "Updated Investor",
            "contact_data": {"location": "Bengaluru", "profile_photo_storage_key": "../../evil"},
        },
    )
    assert upd.status_code == 200
    assert upd.json()["has_profile_photo"] is True
    assert "profile_photo_storage_key" not in upd.json()["contact_data"]

    dl = http.get("/api/v1/investors/me/profile-photo", headers=h1)
    assert dl.status_code == 200 and dl.content == png_bytes

    # Investor 2 cannot see Investor 1's photo
    assert http.get("/api/v1/investors/me/profile-photo", headers=h2).status_code == 404

    rm = http.delete("/api/v1/investors/me/profile-photo", headers=h1)
    assert rm.status_code == 204
    assert http.get("/api/v1/investors/me/profile-photo", headers=h1).status_code == 404


def test_investor_document_analysis_and_saved_pdf_report(client):
    http, _ = client
    h1 = _auth_headers(http, "inv-doc-1@example.com")
    h2 = _auth_headers(http, "inv-doc-2@example.com")
    docx_bytes = _make_docx_bytes("AlgoTest Problem Solution Market TAM 500M ARR 1.2M Founder CEO")

    # Legacy .ppt rejected cleanly
    bad = http.post(
        "/api/v1/investors/me/document-analyses",
        headers=h1,
        data={"input_mode": "upload", "title": "Legacy"},
        files={"file": ("old.ppt", b"legacy", "application/vnd.ms-powerpoint")},
    )
    assert bad.status_code == 415

    res = http.post(
        "/api/v1/investors/me/document-analyses",
        headers=h1,
        data={"input_mode": "upload", "title": "AlgoTest Deck"},
        files={"file": ("algotest.docx", docx_bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    )
    assert res.status_code == 202
    analysis = res.json()
    assert analysis["status"] == "completed"
    assert "AlgoTest" in analysis["result"]["found_in_document"]["executive_summary"]

    # Cross-account isolation
    assert http.get(f"/api/v1/investors/me/document-analyses/{analysis['id']}", headers=h2).status_code == 404

    # Save PDF report & download
    rep = http.post(
        "/api/v1/investors/me/saved-reports",
        headers=h1,
        json={"analysis_id": analysis["id"], "title": "AlgoTest Report"},
    )
    assert rep.status_code == 201
    report_id = rep.json()["id"]
    pdf_dl = http.get(f"/api/v1/investors/me/saved-reports/{report_id}/download", headers=h1)
    assert pdf_dl.status_code == 200
    assert pdf_dl.content.startswith(b"%PDF-1.4")
    assert http.get(f"/api/v1/investors/me/saved-reports/{report_id}/download", headers=h2).status_code == 404


def test_investor_multi_document_library(client):
    http, _ = client
    h1 = _auth_headers(http, "inv-multi-1@example.com")
    h2 = _auth_headers(http, "inv-multi-2@example.com")
    d1 = http.post(
        "/api/v1/investors/me/documents",
        headers=h1,
        data={"category": "pitch_deck", "company_name": "Alpha"},
        files={"file": ("alpha_v1.txt", b"Alpha deck v1", "text/plain")},
    )
    d2 = http.post(
        "/api/v1/investors/me/documents",
        headers=h1,
        data={"category": "pitch_deck", "company_name": "Beta"},
        files={"file": ("beta_v2.txt", b"Beta deck v2", "text/plain")},
    )
    assert d1.status_code == 201 and d2.status_code == 201
    listed = http.get("/api/v1/investors/me/documents", headers=h1).json()
    assert len(listed) == 2

    # Isolation & delete single doc without touching the other
    assert http.get(f"/api/v1/investors/me/documents/{d1.json()['id']}/download", headers=h2).status_code == 404
    assert http.delete(f"/api/v1/investors/me/documents/{d1.json()['id']}", headers=h1).status_code == 204
    listed_after = http.get("/api/v1/investors/me/documents", headers=h1).json()
    assert len(listed_after) == 1 and listed_after[0]["filename"] == "beta_v2.txt"


def test_milestones_oauth_fx_and_demo_workspace(client):
    http, _ = client
    f_h = _auth_headers(http, "founder-ms@example.com", role="founder")
    i_h = _auth_headers(http, "investor-ms@example.com", role="investor")

    # Create startup for founder & add milestone
    st = http.post(
        "/api/v1/startups",
        headers=f_h,
        json={"name": "MilestoneCo", "stage": "seed", "subsector": "FinTech", "geography": "India", "raise_amount": 5000000, "thesis": "Payments", "profile_visibility": "public"},
    )
    assert st.status_code in (200, 201), st.text
    sid = st.json().get("startup_id") or st.json().get("id")
    ms = http.post(
        "/api/v1/founders/me/milestones",
        headers=f_h,
        json={"category": "fundraising", "title": "Close Seed Round", "due_date": "2027-02-01T00:00:00Z", "investor_visible": True},
    )
    assert ms.status_code == 201, ms.text
    assert len(http.get("/api/v1/founders/me/milestones", headers=f_h).json()) == 1

    # Watchlist startup -> investor sees investor-visible milestone
    http.put(f"/api/v1/investors/me/watchlist/{sid}", headers=i_h)
    inv_ms = http.get("/api/v1/investors/me/portfolio/milestones", headers=i_h).json()
    assert len(inv_ms) == 1 and inv_ms[0]["title"] == "Close Seed Round"

    # OAuth honest unconfigured state
    prov = http.get("/api/v1/oauth/providers").json()
    assert prov["google"]["configured"] is False and prov["linkedin"]["configured"] is False
    assert http.get("/api/v1/oauth/google/authorize", headers=i_h).status_code == 503

    # FX rates endpoint returns structured response
    fx = http.get("/api/v1/currency/rates")
    assert fx.status_code == 200 and fx.json()["base"] == "INR"

    # Isolated Demo Workspace & Explorer
    demo = http.get("/api/v1/demo/workspace", headers=i_h)
    assert demo.status_code == 200 and demo.json()["data_classification"] == "synthetic_demo"
    assert len(demo.json()["startups"]) >= 3
    exp = http.get("/api/v1/data-ecosystem/explorer", headers=i_h)
    assert exp.status_code == 200 and exp.json()["total_datasets"] >= 1


def test_pdf_ocr_mixed_pptx_txt_csv_extraction():
    from app.services.document_analysis import extract_document_with_metadata

    # PPTX extraction
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr(
            "ppt/slides/slide1.xml",
            '<?xml version="1.0"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>FinForge Slide One</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
        )
    pptx_meta = extract_document_with_metadata("deck.pptx", buf.getvalue())
    assert "Slide 1: FinForge Slide One" in pptx_meta["text"]

    # TXT and CSV extraction
    assert "Revenue" in extract_document_with_metadata("notes.txt", b"Revenue 10M")["text"]
    assert "2026-01" in extract_document_with_metadata("sales.csv", b"month,sales\n2026-01,100")["text"]

    # Text-based PDF + blank/scanned PDF using PyMuPDF if available
    try:
        import pymupdf
        doc = pymupdf.open()
        p1 = doc.new_page()
        p1.insert_text((72, 72), "FinForge Startup Deck Page 1 Revenue 5M INR Seed Round")
        p2 = doc.new_page()  # blank/image-only page triggers OCR fallback
        mixed_bytes = doc.tobytes()
        doc.close()
        mixed_meta = extract_document_with_metadata("mixed.pdf", mixed_bytes)
        assert "[Page 1]" in mixed_meta["text"] and mixed_meta["pages_total"] == 2

        blank_doc = pymupdf.open()
        blank_doc.new_page()
        blank_bytes = blank_doc.tobytes()
        blank_doc.close()
        blank_meta = extract_document_with_metadata("scanned.pdf", blank_bytes)
        assert blank_meta["text"] == "" and blank_meta["ocr_status"] in {"unavailable", "failed", "not_needed"}
    except ImportError:
        pass


def test_failed_analysis_retry_and_no_duplicate_reports(client):
    http, db_factory = client
    from app.models import InvestorDocumentAnalysis

    i_h = _auth_headers(http, "retry_inv@example.com", "investor")

    # Create a completed analysis via details, then mark it failed to test safe retry in place
    res = http.post(
        "/api/v1/investors/me/document-analyses",
        headers=i_h,
        data={
            "input_mode": "details",
            "title": "Retryable Startup Analysis",
            "details": "FinTech startup with INR 12 Cr ARR and 35 enterprise customers in Bengaluru.",
        },
    )
    assert res.status_code == 202, res.text
    aid = res.json()["id"]

    with db_factory() as db:
        rec = db.get(InvestorDocumentAnalysis, aid)
        rec.status = "failed"
        rec.error_message = "PyMuPDF and Tesseract OCR are unavailable in this runtime."
        rec.result = None
        db.commit()

    retried = http.post(f"/api/v1/investors/me/document-analyses/{aid}/retry", headers=i_h)
    assert retried.status_code == 202, retried.text
    assert retried.json()["id"] == aid
    assert retried.json()["status"] == "completed"
    assert retried.json()["error_message"] is None

    # No duplicate analysis records created
    all_analyses = http.get("/api/v1/investors/me/document-analyses", headers=i_h).json()
    assert len([a for a in all_analyses if a["id"] == aid]) == 1
    assert len(all_analyses) == 1

    # Saving a report twice for the same analysis is idempotent (no duplicate report)
    rep1 = http.post("/api/v1/investors/me/saved-reports", headers=i_h, json={"analysis_id": aid})
    rep2 = http.post("/api/v1/investors/me/saved-reports", headers=i_h, json={"analysis_id": aid})
    assert rep1.status_code == 201 and rep2.status_code == 201
    assert rep1.json()["id"] == rep2.json()["id"]
    reports = http.get("/api/v1/investors/me/saved-reports", headers=i_h).json()
    assert len(reports) == 1

