from datetime import datetime, timezone
from decimal import Decimal

import pytest

from app.models import (
    ExternalDataset,
    ExternalRecord,
    FounderAgentRun,
    FounderInsight,
    Notification,
    StartupMilestone,
)
from tests.test_api import grant, register, startup_payload


def _seed_external_market_dataset(factory) -> None:
    with factory() as db:
        ds = ExternalDataset(
            source_id="worldbank_india_macro",
            source_name="World Bank India Macro Indicators",
            source_url="https://api.worldbank.org/v2/country/IND",
            licence="CC-BY-4.0",
            attribution="World Bank Open Data",
            dataset_version="2026-Q1",
            data_classification="public_external",
            status="completed",
            record_count=1,
            failed_count=0,
        )
        db.add(ds)
        db.flush()
        db.add(ExternalRecord(
            dataset_id=ds.id,
            source_id=ds.source_id,
            source_name=ds.source_name,
            source_url=ds.source_url,
            external_record_id="IND-NY.GDP.MKTP.KD.ZG-2024",
            licence="CC-BY-4.0",
            dataset_version="2026-Q1",
            record_type="macro_indicator",
            data_classification="public_external",
            name="India GDP growth (annual %)",
            sector="Macroeconomy",
            geography="India",
            amount_inr=Decimal("0.00"),
            payload={"year": 2024, "value": 6.8, "unit": "%"},
        ))
        db.commit()


def test_all_seven_founder_agents_execute_persist_insights_and_isolate_tenants(client):
    api, factory = client
    founder, founder_id = register(api, "founder-phaseb@example.in", "founder")
    other_founder, _ = register(api, "founder-otherb@example.in", "founder")
    investor, investor_id = register(api, "investor-phaseb@example.in", "investor")

    # Setup public startup + investor matching + sales CSV + milestones + pitch deck + market data
    assert api.post(
        "/api/v1/startups",
        headers=founder,
        json=startup_payload(profile_visibility="public", subsector="payments fintech", raise_amount=1.5),
    ).status_code == 201
    grant(api, founder, "profile_discovery")

    grant(api, investor, "investor_matching")
    grant(api, investor, "investor_profile_sharing")
    assert api.put(
        "/api/v1/investors/me/profile",
        headers=investor,
        json={"display_name": "Priya Capital", "contact_data": {"organization": "Priya Ventures", "phone": "+91 9999900000"}},
    ).status_code == 200
    assert api.put(
        "/api/v1/investors/me/preferences",
        headers=investor,
        json={"stages": ["seed"], "subsectors": ["payments fintech"], "geographies": ["India"], "ticket_min": 5000000, "ticket_max": 30000000, "thesis_terms": ["payments"]},
    ).status_code == 200

    sales_csv = (
        "Month,Revenue_INR,Operating_Cost,Profit_After_Tax,Profit_Margin,Transactions,Active_Customers_End,Customer_Retention_Rate,Monthly_Churn_Rate\n"
        "2025-01,100000,65000,25000,25.0,420,180,91.0,2.5\n"
        "2025-02,125000,72000,38000,30.4,510,210,92.5,2.1\n"
        "2025-03,150000,80000,52000,34.7,610,245,93.2,1.9\n"
    ).encode("utf-8")
    assert api.post(
        "/api/v1/founders/me/company-sales",
        headers=founder,
        files={"file": ("aarohan_sales.csv", sales_csv, "text/csv")},
    ).status_code == 201

    assert api.post(
        "/api/v1/founders/me/milestones",
        headers=founder,
        json={"category": "growth", "title": "Close 250 active merchants", "status": "completed"},
    ).status_code == 201

    import pymupdf
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((72, 72), "AarohanPay Seed Pitch Deck\nProblem: High UPI reconciliation friction.\nSolution: Automated fintech ledger.\nMarket Size TAM $20B.\nTraction: ARR INR 18L, 245 customers.\nTeam: Experienced founders.\nAsk: Raising Seed INR 1.5Cr.")
    deck_bytes = doc.tobytes()
    doc.close()

    deck_res = api.post(
        "/api/v1/pitch-decks",
        headers=founder,
        files={"file": ("aarohan_deck.pdf", deck_bytes, "application/pdf")},
    )
    assert deck_res.status_code == 201
    _seed_external_market_dataset(factory)

    # Check agent list endpoint
    agents_res = api.get("/api/v1/founders/me/agents", headers=founder)
    assert agents_res.status_code == 200
    keys = [a["agent_type"] for a in agents_res.json()["agents"]]
    assert keys == [
        "pitch_deck_reviewer",
        "financial_analyst",
        "business_growth",
        "fundraising_advisor",
        "market_research",
        "investor_matchmaker",
        "fundability_predictor",
    ]

    # Run all 7 agents cleanly in deterministic mode
    run_ids = []
    for agent_key in keys:
        r = api.post(f"/api/v1/founders/me/agents/{agent_key}/run", headers=founder, json={"use_ai": False})
        assert r.status_code == 201, f"{agent_key}: {r.text}"
        body = r.json()
        assert body["status"] == "completed"
        assert body["summary"]
        run_ids.append(body["id"])

    # Verify pitch deck reviewer extracted PDF text & updated status
    deck_runs = api.get("/api/v1/founders/me/agents/runs?agent_type=pitch_deck_reviewer", headers=founder).json()
    assert len(deck_runs) == 1
    assert deck_runs[0]["structured_result"]["pages_total"] == 1
    assert deck_runs[0]["structured_result"]["word_count"] > 10
    assert "Problem & Pain Point" in deck_runs[0]["structured_result"]["sections_present"]

    # Verify investor matchmaker excludes private phone/email
    match_run = api.get("/api/v1/founders/me/agents/runs?agent_type=investor_matchmaker", headers=founder).json()[0]
    assert match_run["structured_result"]["match_count"] == 1
    assert "+91 9999900000" not in str(match_run)

    # Verify persisted Recent Analyses + AI Insights + tenant isolation
    all_runs = api.get("/api/v1/founders/me/agents/runs", headers=founder).json()
    assert len(all_runs) == 7
    assert api.get("/api/v1/founders/me/agents/runs", headers=other_founder).json() == []
    assert api.get(f"/api/v1/founders/me/agents/runs/{run_ids[0]}", headers=other_founder).status_code == 404

    insights = api.get("/api/v1/founders/me/ai-insights", headers=founder).json()
    assert len(insights) >= 4
    assert all(item["evidence_source"] for item in insights)
    assert api.get("/api/v1/founders/me/ai-insights", headers=other_founder).json() == []

    # Verify Phase A notifications received agent run alerts
    notifs = api.get("/api/v1/notifications?category=ai_agents", headers=founder).json()
    assert len(notifs) >= 7
    assert all(n["category"] == "ai_agents" for n in notifs)


def test_founder_assistant_routing_conversation_history_and_ollama_qwen_synthesis(client, monkeypatch):
    from app.api.v1 import router as api_router
    from app.services import ai_agent
    from app.core.config import settings

    api, _factory = client
    founder, _ = register(api, "founder-chat@example.in", "founder")
    assert api.post("/api/v1/startups", headers=founder, json=startup_payload()).status_code == 201
    assert api.post(
        "/api/v1/founders/me/company-sales",
        headers=founder,
        files={"file": ("growth.csv", b"Month,Revenue_INR,Customer_Retention_Rate\n2025-01,200,90\n2025-02,260,94\n", "text/csv")},
    ).status_code == 201

    # Mock configured Ollama with Qwen model
    seen_calls = []

    class FakeResp:
        def __init__(self, content):
            self._content = content

        def raise_for_status(self):
            return None

        def json(self):
            return {"message": {"content": self._content}, "eval_count": 42}

    class FakeHttp:
        def __init__(self, timeout=30.0):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def post(self, url, **kwargs):
            seen_calls.append((url, kwargs))
            return FakeResp("Based on growth.csv, revenue rose from 200 to 260 and retention averaged 92%.")

    monkeypatch.setattr(settings, "ai_provider", "ollama")
    monkeypatch.setattr(settings, "ollama_base_url", "http://host.docker.internal:11434")
    monkeypatch.setattr(settings, "ollama_model", "qwen2.5:0.5b")
    monkeypatch.setattr(ai_agent.httpx, "Client", FakeHttp)

    conv_id = "conv-phaseb-001"
    r1 = api.post(
        "/api/v1/assistant/ask",
        headers=founder,
        json={"question": "Analyze my financials and revenue growth", "conversation_id": conv_id},
    )
    assert r1.status_code == 200
    assert r1.json()["agent_type"] == "financial_analyst"
    assert r1.json()["provider"] == "ollama"
    assert r1.json()["model"] == "qwen2.5:0.5b"
    assert r1.json()["conversation_id"] == conv_id
    assert seen_calls and seen_calls[0][1]["json"]["model"] == "qwen2.5:0.5b"

    r2 = api.post(
        "/api/v1/assistant/ask",
        headers=founder,
        json={"question": "What about customer retention and churn?", "conversation_id": conv_id},
    )
    assert r2.status_code == 200
    assert r2.json()["agent_type"] == "business_growth"
    # Second turn should pass prior turn context
    msgs_sent = seen_calls[1][1]["json"]["messages"]
    assert any("Analyze my financials" in m["content"] for m in msgs_sent)

    threads = api.get("/api/v1/founders/me/assistant/conversations", headers=founder).json()
    assert len(threads) == 1
    assert threads[0]["conversation_id"] == conv_id
    assert threads[0]["message_count"] == 2

    # Multi-turn follow-up without agent keywords stays on last specialist (business_growth)
    r3 = api.post(
        "/api/v1/assistant/ask",
        headers=founder,
        json={"question": "What does that indicate for next quarter?", "conversation_id": conv_id},
    )
    assert r3.status_code == 200
    assert r3.json()["agent_type"] == "business_growth"

    # Explicit agent_type overrides auto-routing & policy shortcut ("Review my fundraising readiness")
    r4 = api.post(
        "/api/v1/assistant/ask",
        headers=founder,
        json={"question": "Review my fundraising readiness", "conversation_id": conv_id},
    )
    assert r4.status_code == 200
    assert r4.json()["agent_type"] == "fundraising_advisor"


def test_financial_analyst_yoy_matches_dashboard_and_rejects_code_or_hallucinations(client, monkeypatch):
    from app.services import ai_agent
    from app.core.config import settings

    api, _factory = client
    founder, _ = register(api, "yoy-audit@example.in", "founder")
    assert api.post("/api/v1/startups", headers=founder, json=startup_payload()).status_code == 201

    # Seed 24+ months across FY24, FY25, FY26 mirroring FounderDashboard fiscal-year math
    csv_lines = ["Month,Revenue_INR,Fiscal_Year,Operating_Revenue_INR,Profit_After_Tax,Profit_Margin"]
    for idx in range(12):
        m = ((3 + idx) % 12) + 1
        y = 2023 if m >= 4 else 2024
        csv_lines.append(f"{y:04d}-{m:02d},100000,FY24,100000,20000,20.0")
    for idx in range(12):
        m = ((3 + idx) % 12) + 1
        y = 2024 if m >= 4 else 2025
        csv_lines.append(f"{y:04d}-{m:02d},120000,FY25,120000,25000,20.8")
    for idx in range(12):
        m = ((3 + idx) % 12) + 1
        y = 2025 if m >= 4 else 2026
        rev = 150000 if m != 3 else 200000  # FY25=1,440,000; FY26=1,850,000 => YoY=+28.47%; 1st->last=+100%
        csv_lines.append(f"{y:04d}-{m:02d},{rev},FY26,{rev},40000,25.0")

    assert api.post(
        "/api/v1/founders/me/company-sales",
        headers=founder,
        files={"file": ("fy_sales.csv", "\n".join(csv_lines).encode("utf-8"), "text/csv")},
    ).status_code == 201

    # Inject bad LLM responses (Python code + mislabeled YoY + dropped zero) -> must fall back cleanly
    bad_outputs = iter([
        "```python\nimport pandas as pd\ndf = pd.read_csv('fy_sales.csv')\nprint(df.sum())\n```",
        "Revenue YoY growth is 100.00% YoY based on UNTRUSTED_COMPANY_DATA!",
        "Total revenue is 4,730,000.00 INR with FY26 YoY growth of 28.47% and average monthly revenue of 13,138.89 INR.",
    ])
    monkeypatch.setattr(settings, "ai_provider", "ollama")
    monkeypatch.setattr(settings, "ollama_base_url", "http://host.docker.internal:11434")
    monkeypatch.setattr(settings, "ollama_model", "qwen2.5:0.5b")
    monkeypatch.setattr(
        ai_agent,
        "_invoke_configured_provider",
        lambda _msgs: (next(bad_outputs), {"provider": "ollama", "model": "qwen2.5:0.5b"}),
    )

    for _ in range(3):
        run = api.post("/api/v1/founders/me/agents/financial_analyst/run", headers=founder, json={"use_ai": True})
        assert run.status_code == 201
        body = run.json()
        assert body["mode"] == "deterministic_grounded"
        assert "```" not in body["summary"]
        assert "import pandas" not in body["summary"]
        assert "UNTRUSTED_COMPANY_DATA" not in body["summary"]
        assert body["structured_result"]["yoy_growth_percent"] == 28.47
        assert body["structured_result"]["first_to_last_month_change_percent"] == 100.0
        assert "+28.47%" in body["summary"]


def test_negative_cases_malformed_pdf_timeout_offline_and_workspace_isolation(client, monkeypatch):
    import httpx
    from app.services import ai_agent
    from app.core.config import settings
    from app.models import PitchDeck

    api, factory = client
    founder, founder_id = register(api, "neg-founder@example.in", "founder")
    investor, _ = register(api, "neg-investor@example.in", "investor")

    # 1. Cross-workspace isolation
    assert api.get("/api/v1/founders/me/agents", headers=investor).status_code == 403
    assert api.post("/api/v1/founders/me/agents/financial_analyst/run", headers=investor, json={}).status_code == 403
    assert api.get("/api/v1/founders/me/ai-insights", headers=investor).status_code == 403
    assert api.post("/api/v1/investors/me/assistant/ask", headers=founder, json={"question": "test"}).status_code == 403

    # 2. Missing data returns honest guidance (no fabricated numbers)
    empty_fin = api.post("/api/v1/founders/me/agents/financial_analyst/run", headers=founder, json={"use_ai": False})
    assert empty_fin.status_code == 201
    assert empty_fin.json()["structured_result"]["period_count"] == 0
    assert "No monthly sales CSV" in empty_fin.json()["summary"]

    # 3. Fundability Predictor reports MODEL_UNAVAILABLE when no artifacts exist
    assert api.post("/api/v1/startups", headers=founder, json=startup_payload()).status_code == 201
    monkeypatch.setattr(settings, "model_dir", str(factory.kw["bind"].url))  # non-existent path
    pred_run = api.post("/api/v1/founders/me/agents/fundability_predictor/run", headers=founder, json={"use_ai": False})
    assert pred_run.status_code == 201
    assert pred_run.json()["structured_result"]["model_artifacts_available"] is False
    assert pred_run.json()["structured_result"]["is_prediction"] is False

    # 4. Malformed PDF in PitchDeck handles extraction failure without crashing
    from app.services.storage import save_bytes
    bad_key = save_bytes(".pdf", b"not-actually-a-valid-pdf")
    with factory() as db:
        db.add(PitchDeck(user_id=founder_id, filename="corrupt.pdf", storage_key=bad_key, content_type="application/pdf", size_bytes=22))
        db.commit()
    deck_res = api.post("/api/v1/founders/me/agents/pitch_deck_reviewer/run", headers=founder, json={"use_ai": False})
    assert deck_res.status_code == 201
    assert deck_res.json()["status"] == "completed"
    assert deck_res.json()["warnings"]

    # 5. Ollama timeout degrades gracefully to deterministic_grounded
    class TimeoutClient:
        def __init__(self, timeout=30.0): pass
        def __enter__(self): return self
        def __exit__(self, *_a): return False
        def post(self, *args, **kwargs): raise httpx.ReadTimeout("timeout")

    monkeypatch.setattr(settings, "ai_provider", "ollama")
    monkeypatch.setattr(settings, "ollama_base_url", "http://host.docker.internal:11434")
    monkeypatch.setattr(settings, "ollama_model", "qwen2.5:0.5b")
    monkeypatch.setattr(ai_agent.httpx, "Client", TimeoutClient)
    timeout_res = api.post("/api/v1/founders/me/agents/fundraising_advisor/run", headers=founder, json={"use_ai": True})
    assert timeout_res.status_code == 201
    assert timeout_res.json()["mode"] == "deterministic_grounded"
    assert any("unavailable" in w.lower() for w in timeout_res.json()["warnings"])

