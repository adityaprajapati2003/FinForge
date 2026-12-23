import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FounderIcon from "../../components/FounderIcons.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";

const DEFAULT_AGENTS = [
  {
    agent_type: "pitch_deck_reviewer",
    title: "Pitch Deck Reviewer",
    icon: "file",
    description: "Extract and review your pitch deck or idea PDF using PyMuPDF and Tesseract OCR.",
  },
  {
    agent_type: "financial_analyst",
    title: "Financial Analyst",
    icon: "chart",
    description: "Analyze uploaded revenue, margins, PAT, YoY momentum, and period coverage gaps.",
  },
  {
    agent_type: "business_growth",
    title: "Business Growth Agent",
    icon: "trend",
    description: "Evaluate customer retention, churn, transaction velocity, and execution milestones.",
  },
  {
    agent_type: "fundraising_advisor",
    title: "Fundraising Advisor",
    icon: "layers",
    description: "Assess raise sizing, evidence readiness gaps, disclosure status, and round prep.",
  },
  {
    agent_type: "market_research",
    title: "Market Research Agent",
    icon: "compass",
    description: "Query persisted public macro and market datasets aligned to your sector and region.",
  },
  {
    agent_type: "investor_matchmaker",
    title: "Investor Matchmaker",
    icon: "user",
    description: "Rank consented investors matching your startup profile without exposing private contacts.",
  },
  {
    agent_type: "fundability_predictor",
    title: "Fundability Predictor",
    icon: "spark",
    description: "Inspect evidence readiness and run the validated ML fundability scoring pipeline.",
  },
];

const AGENT_SUGGESTIONS = [
  "Review my pitch deck",
  "Analyze my financials",
  "Analyze customer retention & growth",
  "Review my fundraising readiness",
  "Show market benchmarks",
  "Find matching investors",
  "Check fundability",
];

const evidenceRows = [
  ["financial_statements", "Financial Health"],
  ["revenue_evidence", "Traction & Growth"],
  ["customer_evidence", "Market Opportunity"],
  ["incorporation_document", "Team & Execution"],
  ["compliance_status", "Risk & Compliance"],
];

function makeConversationId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `conv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatRunDate(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch {
    return String(iso);
  }
}

function agentBadgeLabel(agentType, agents) {
  if (!agentType || agentType === "general_assistant") return "General Assistant";
  return agents.find((item) => item.agent_type === agentType)?.title || agentType.replace(/_/g, " ");
}

function formatStructuredHighlights(result) {
  if (!result || typeof result !== "object") return [];
  const entries = [];
  const candidateKeys = [
    ["filename", "Document"],
    ["pages_total", "Pages"],
    ["section_coverage_percent", "Deck Coverage", "%"],
    ["word_count", "Words Extracted"],
    ["period_count", "Periods"],
    ["total_revenue", "Total Revenue"],
    ["yoy_growth_percent", "FY YoY Growth", "%"],
    ["first_to_last_month_change_percent", "Monthly Change", "%"],
    ["average_profit_margin_percent", "Avg Margin", "%"],
    ["average_retention_percent", "Avg Retention", "%"],
    ["latest_active_customers", "Active Customers"],
    ["evidence_readiness_percent", "Evidence Readiness", "%"],
    ["consented_investor_matches", "Investor Matches"],
    ["match_count", "Matched Investors"],
    ["dataset_count", "Public Datasets"],
    ["geo_match_count", "Geo Records"],
  ];
  for (const [key, label, suffix = ""] of candidateKeys) {
    if (result[key] !== undefined && result[key] !== null && result[key] !== "") {
      const value = typeof result[key] === "number" ? result[key].toLocaleString("en-IN") : String(result[key]);
      entries.push([label, `${value}${suffix}`]);
    }
  }
  return entries.slice(0, 6);
}

export default function FounderAIAgentPage() {
  const [profile, setProfile] = useState(null);
  const [status, setStatus] = useState(null);
  const [agents, setAgents] = useState(DEFAULT_AGENTS);
  const [conversationId, setConversationId] = useState(() => makeConversationId());
  const [conversations, setConversations] = useState([]);
  const [selectedChatAgent, setSelectedChatAgent] = useState("auto");
  const [activeAgentLabel, setActiveAgentLabel] = useState("General Assistant");
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [agentRuns, setAgentRuns] = useState([]);
  const [selectedRun, setSelectedRun] = useState(null);
  const [insights, setInsights] = useState([]);
  const [runningAgent, setRunningAgent] = useState("");
  const [refreshingInsights, setRefreshingInsights] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [sending, setSending] = useState(false);
  const [scoreJob, setScoreJob] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function refreshAgentPanels() {
    const [runsResult, insightsResult, convosResult] = await Promise.allSettled([
      request("/founders/me/agents/runs?limit=8"),
      request("/founders/me/ai-insights?limit=10"),
      request("/founders/me/assistant/conversations?limit=15"),
    ]);
    if (runsResult.status === "fulfilled") {
      const list = runsResult.value || [];
      setAgentRuns(list);
      setSelectedRun((current) => (current && list.find((item) => item.id === current.id)) || list[0] || null);
      setHistoryError("");
    } else {
      setHistoryError(runsResult.reason.message);
    }
    if (insightsResult.status === "fulfilled") {
      setInsights(insightsResult.value || []);
    }
    if (convosResult.status === "fulfilled") {
      setConversations(convosResult.value || []);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      request("/founders/me/profile"),
      request("/ai/status?check_health=true"),
      request("/founders/me/agents"),
      request("/founders/me/agents/runs?limit=8"),
      request("/founders/me/ai-insights?limit=10"),
      request("/founders/me/assistant/conversations?limit=15"),
    ]).then(([profileResult, statusResult, agentsResult, runsResult, insightsResult, convosResult]) => {
      if (!active) return;
      if (profileResult.status === "fulfilled") setProfile(profileResult.value);
      if (statusResult.status === "fulfilled") setStatus(statusResult.value);
      else setError(statusResult.reason.message);
      if (agentsResult.status === "fulfilled" && agentsResult.value?.agents?.length) {
        setAgents(agentsResult.value.agents);
      }
      if (runsResult.status === "fulfilled") {
        const list = runsResult.value || [];
        setAgentRuns(list);
        setSelectedRun(list[0] || null);
      } else {
        setHistoryError(runsResult.reason.message);
      }
      if (insightsResult.status === "fulfilled") setInsights(insightsResult.value || []);
      if (convosResult.status === "fulfilled") setConversations(convosResult.value || []);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  async function loadConversation(nextConversationId) {
    setError("");
    setConversationId(nextConversationId);
    try {
      const rows = await request(`/founders/me/assistant/history?limit=50&conversation_id=${encodeURIComponent(nextConversationId)}`);
      const restored = [];
      for (const item of rows || []) {
        restored.push({ role: "user", text: item.question });
        restored.push({
          role: "assistant",
          answer: item.answer,
          citations: item.citations,
          grounding_status: item.grounding_status,
          provider: item.provider,
          model: item.model,
          agent_type: item.agent_type,
          mode: item.mode,
        });
      }
      setMessages(restored);
      const lastAssistant = [...restored].reverse().find((m) => m.role === "assistant");
      const lastType = lastAssistant?.agent_type;
      setActiveAgentLabel(agentBadgeLabel(lastType, agents));
      setSelectedChatAgent(lastType && agents.some((a) => a.agent_type === lastType) ? lastType : "auto");
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  function startNewChat() {
    setConversationId(makeConversationId());
    setMessages([]);
    setSelectedChatAgent("auto");
    setActiveAgentLabel("General Assistant");
    setError("");
  }

  async function ask(value = question) {
    const prompt = value.trim();
    if (!prompt || sending) return;
    setError("");
    setSending(true);
    setMessages((current) => [...current, { role: "user", text: prompt }]);
    setQuestion("");
    try {
      const result = await request(
        "/assistant/ask",
        jsonRequest("POST", {
          question: prompt,
          conversation_id: conversationId,
          ...(selectedChatAgent !== "auto" ? { agent_type: selectedChatAgent } : {}),
        })
      );
      if (result.conversation_id) setConversationId(result.conversation_id);
      setActiveAgentLabel(agentBadgeLabel(result.agent_type, agents));
      setMessages((current) => [...current, { role: "assistant", ...result }]);
      await refreshAgentPanels();
    } catch (requestError) {
      setMessages((current) => current.slice(0, -1));
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  }

  async function runAgent(agentType) {
    if (runningAgent) return;
    setError("");
    setRunningAgent(agentType);
    setSelectedChatAgent(agentType);
    setActiveAgentLabel(agentBadgeLabel(agentType, agents));
    try {
      const payload = agentType === "fundability_predictor" ? { trigger_prediction: true } : {};
      const runResult = await request(
        `/founders/me/agents/${agentType}/run`,
        jsonRequest("POST", payload)
      );
      setSelectedRun(runResult);
      if (agentType === "fundability_predictor" && runResult.structured_result?.latest_job) {
        setScoreJob(runResult.structured_result.latest_job);
      }
      await refreshAgentPanels();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRunningAgent("");
    }
  }

  async function runReadiness() {
    setError("");
    setScoreJob({ status: "starting" });
    try {
      const result = await request("/scores/predict", { method: "POST" });
      setScoreJob(result);
      if (result.job_id) {
        let latest = await request(`/scores/jobs/${result.job_id}`);
        for (let attempt = 0; attempt < 30 && (latest.status === "queued" || latest.status === "running"); attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          latest = await request(`/scores/jobs/${result.job_id}`);
        }
        setScoreJob((current) => ({ ...current, ...latest }));
      }
      await runAgent("fundability_predictor");
    } catch (requestError) {
      setScoreJob(null);
      setError(requestError.message);
    }
  }

  async function refreshAllInsights() {
    if (refreshingInsights) return;
    setError("");
    setRefreshingInsights(true);
    try {
      await request("/founders/me/ai-insights/refresh", { method: "POST" });
      await refreshAgentPanels();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRefreshingInsights(false);
    }
  }

  if (loading) return <main className="ff-founder-agent"><LoadingInline /></main>;
  const evidence = profile?.startup?.evidence || {};
  const filled = evidenceRows.filter(([key]) => evidence[key]).length;
  const readiness = profile?.startup ? Math.round((filled / evidenceRows.length) * 100) : null;
  const providerHealthy = Boolean(status?.configured && status?.health_ok === true);
  const statusText = status?.configured
    ? `${status.provider === "ollama" ? "Local Ollama" : status.provider} · ${status.model}${status.health_ok === true ? " (live)" : status.health_ok === false ? " (offline · deterministic fallback active)" : " (status unverified)"}`
    : "Deterministic grounded mode · AI provider not configured";

  const detailHighlights = formatStructuredHighlights(selectedRun?.structured_result);

  return (
    <main className="ff-founder-agent">
      <header className="ff-agent-heading">
        <p className="ff-page-eyebrow">AI AGENT</p>
        <h1>AI Agents</h1>
        <p>Your AI-powered fundraising co-pilot — analyze, improve, and grow your startup faster.</p>
        <span className="ff-agent-status">
          <i className={providerHealthy ? "is-ready" : ""} />
          {statusText}
        </span>
      </header>
      {error && <ErrorBanner message={error} />}

      <section className="ff-agent-tools" aria-label="Founder AI tools">
        {agents.map((agent) => {
          const isRunning = runningAgent === agent.agent_type;
          const isSelected = selectedRun?.agent_type === agent.agent_type;
          return (
            <article
              className={`ff-agent-tool${isRunning ? " is-running" : ""}${isSelected ? " is-selected" : ""}`}
              key={agent.agent_type}
            >
              <FounderIcon name={agent.icon || "bot"} size={27} />
              <div>
                <h2>{agent.title}</h2>
                <p>{agent.description}</p>
              </div>
              <button
                type="button"
                onClick={() => runAgent(agent.agent_type)}
                disabled={Boolean(runningAgent)}
                aria-label={`Run ${agent.title}`}
                title={`Run ${agent.title}`}
              >
                <FounderIcon name={isRunning ? "spark" : "arrow"} size={20} />
              </button>
            </article>
          );
        })}
      </section>

      <section className="ff-agent-workspace-grid">
        <div className="ff-founder-card ff-chat-card">
          <div className="ff-chat-heading">
            <h2><FounderIcon name="bot" size={28} />FinForge AI Assistant</h2>
            <span>{activeAgentLabel}</span>
            <div className="ff-chat-header-controls">
              <select
                className="ff-chat-convo-select"
                aria-label="Select AI agent mode"
                value={selectedChatAgent}
                onChange={(e) => {
                  const next = e.target.value;
                  setSelectedChatAgent(next);
                  setActiveAgentLabel(next === "auto" ? "General Assistant" : agentBadgeLabel(next, agents));
                }}
              >
                <option value="auto">Auto-route agent</option>
                {agents.map((a) => (
                  <option key={a.agent_type} value={a.agent_type}>
                    {a.title}
                  </option>
                ))}
              </select>
              {conversations.length > 0 && (
                <select
                  className="ff-chat-convo-select"
                  aria-label="Conversation history"
                  value={conversations.some((c) => c.conversation_id === conversationId) ? conversationId : ""}
                  onChange={(e) => {
                    if (e.target.value) loadConversation(e.target.value);
                  }}
                >
                  <option value="">Recent threads ({conversations.length})</option>
                  {conversations.map((c) => (
                    <option key={c.conversation_id} value={c.conversation_id}>
                      {c.last_question.slice(0, 36)}
                    </option>
                  ))}
                </select>
              )}
              <button className="ff-secondary-action" type="button" onClick={startNewChat}>
                ＋ New Chat
              </button>
            </div>
          </div>

          <div className="ff-chat-history" aria-live="polite">
            {!messages.length && (
              <div className="ff-chat-welcome">
                <span className="ff-chat-bot"><FounderIcon name="bot" size={22} /></span>
                <div>
                  <strong>Welcome to the FinForge assistant.</strong>
                  <p>Ask about your pitch deck, financial metrics, customer retention, fundraising readiness, market benchmarks, or investor matches. Questions route automatically to the right specialist agent using verified workspace records.</p>
                </div>
              </div>
            )}
            {messages.map((message, index) => (
              message.role === "user" ? (
                <div className="ff-chat-user" key={index}>{message.text}</div>
              ) : (
                <div className="ff-chat-response" key={index}>
                  <span className="ff-chat-bot"><FounderIcon name="bot" size={20} /></span>
                  <div>
                    <p>{message.answer}</p>
                    <small>
                      Agent: {agentBadgeLabel(message.agent_type, agents)}
                      {message.provider ? ` · ${message.provider} (${message.model})` : " · Deterministic grounded"}
                      {message.citations?.length > 0 ? ` · Sources: ${message.citations.join(" · ")}` : ""}
                    </small>
                    {message.grounding_status === "insufficient_attributable_data" && (
                      <small>Not enough attributable data to answer that question.</small>
                    )}
                  </div>
                </div>
              )
            ))}
            {sending && (
              <div className="ff-chat-pending">
                <span className="ff-auth-spinner" /> Running specialist agent context…
              </div>
            )}
          </div>

          <div className="ff-chat-suggestions">
            {AGENT_SUGGESTIONS.map((item) => (
              <button key={item} type="button" onClick={() => setQuestion(item)}>{item}</button>
            ))}
          </div>

          <form
            className="ff-chat-composer"
            onSubmit={(event) => {
              event.preventDefault();
              ask();
            }}
          >
            <input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Ask about your pitch deck, financials, market, or fundraising..."
              aria-label="Ask FinForge Assistant"
              maxLength={1000}
            />
            <button type="submit" disabled={sending || !question.trim()} aria-label="Send question">
              <FounderIcon name="arrow" size={20} />
            </button>
          </form>
        </div>

        <section className="ff-founder-card ff-recent-analysis-card">
          <div className="ff-card-heading">
            <h2><FounderIcon name="calendar" size={22} />Recent Analyses</h2>
          </div>

          {agentRuns.length ? (
            <>
              <div className="ff-agent-run-list">
                {agentRuns.slice(0, 5).map((run) => (
                  <div
                    key={run.id}
                    className={`ff-agent-run-item${selectedRun?.id === run.id ? " is-selected" : ""}`}
                  >
                    <FounderIcon name={run.icon || "bot"} size={20} />
                    <div className="ff-agent-run-meta">
                      <strong>{run.title}</strong>
                      <small>
                        {run.source_reference || "Workspace records"} · {run.mode === "ai_synthesized" && run.model ? run.model : "Deterministic"} · {formatRunDate(run.created_at)}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="ff-agent-run-view"
                      onClick={() => setSelectedRun(run)}
                    >
                      View
                    </button>
                  </div>
                ))}
              </div>

              {selectedRun && (
                <div className="ff-agent-detail-box" aria-live="polite">
                  <div className="ff-agent-detail-head">
                    <strong>{selectedRun.title}</strong>
                    <span className="ff-agent-mode-pill">
                      {selectedRun.mode === "ai_synthesized" && selectedRun.model ? `${selectedRun.provider} · ${selectedRun.model}` : selectedRun.mode}
                    </span>
                  </div>
                  <p style={{ margin: 0 }}>{selectedRun.summary}</p>
                  {detailHighlights.length > 0 && (
                    <div className="ff-agent-detail-metrics">
                      {detailHighlights.map(([label, val]) => (
                        <div key={label} className="ff-agent-detail-metric">
                          <span>{label}</span>
                          <strong>{val}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                  {selectedRun.warnings?.length > 0 && (
                    <ul className="ff-agent-warnings">
                      {selectedRun.warnings.map((w, i) => <li key={i}>{w}</li>)}
                    </ul>
                  )}
                  {selectedRun.citations?.length > 0 && (
                    <small style={{ display: "block", marginTop: "6px", color: "#5e6c64", fontSize: "9px" }}>
                      Sources: {selectedRun.citations.join(" · ")}
                    </small>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="ff-empty-panel">
              <FounderIcon name="info" size={23} />
              <p>{historyError || "No saved agent analyses yet. Select any AI Agent above to run a persisted analysis."}</p>
            </div>
          )}
        </section>

        <section className="ff-founder-card ff-agent-readiness">
          <div className="ff-card-heading">
            <h2><FounderIcon name="check" size={23} />Your Evidence Readiness</h2>
            <span className="ff-info-tip" title="This is the completeness of saved evidence, not the probability of funding.">
              <FounderIcon name="info" size={16} />
            </span>
          </div>
          <div className="ff-agent-readiness-content">
            <div className="ff-readiness-gauge" style={{ "--readiness": `${readiness ?? 0}%` }}>
              <span>{readiness === null ? "—" : `${readiness}%`}</span>
              <small>Evidence readiness</small>
            </div>
            <ul>
              {evidenceRows.map(([key, label]) => (
                <li key={key}>
                  <span className={evidence[key] ? "is-present" : ""}>
                    <FounderIcon name={evidence[key] ? "check" : "info"} size={14} />
                  </span>
                  {label}
                </li>
              ))}
            </ul>
          </div>
          <p className="ff-provenance">
            Based on currently saved evidence fields.{" "}
            {scoreJob?.status === "completed" && scoreJob.result?.funding_probability != null
              ? `Calibrated ${scoreJob.result.horizon_months || 12}m estimate: ${(scoreJob.result.funding_probability * 100).toFixed(1)}% (${scoreJob.result.model_version}).`
              : scoreJob?.error_code
                ? `Model status: ${scoreJob.error_code}.`
                : "No funding probability is shown unless a validated model result is returned."}
            {scoreJob?.result?.data_notice ? ` Notice: ${scoreJob.result.data_notice}.` : ""}
          </p>
          {scoreJob?.status === "completed" && Array.isArray(scoreJob.result?.top_factors) && scoreJob.result.top_factors.length > 0 && (
            <ul className="muted" aria-label="SHAP top factors" style={{ marginTop: "6px", fontSize: "12px" }}>
              {scoreJob.result.top_factors.map((f) => (
                <li key={f.feature}>
                  {f.feature}: {f.shap_value >= 0 ? "+" : ""}{Number(f.shap_value).toFixed(4)}
                </li>
              ))}
            </ul>
          )}
          <div className="ff-agent-action-row">
            <button
              className="button button-outline button-small"
              onClick={runReadiness}
              disabled={scoreJob?.status === "starting"}
            >
              {scoreJob?.status === "starting" ? "Checking…" : "Check fundability model"}
            </button>
            <Link to="/founder/documents" className="ff-secondary-action">
              Add evidence <FounderIcon name="arrow" size={15} />
            </Link>
          </div>
        </section>

        <section className="ff-founder-card ff-agent-insights">
          <div className="ff-card-heading">
            <h2><FounderIcon name="spark" size={23} />AI Insights for You</h2>
            <button
              type="button"
              className="ff-agent-run-view"
              onClick={refreshAllInsights}
              disabled={refreshingInsights}
            >
              {refreshingInsights ? "Refreshing…" : "Refresh"}
            </button>
          </div>
          {insights.length ? (
            <ul className="ff-agent-insight-list">
              {insights.slice(0, 6).map((item) => (
                <li key={item.id} className="ff-agent-insight-item">
                  <span className={`ff-agent-insight-dot is-${item.severity || "info"}`} />
                  <div className="ff-agent-insight-body">
                    <strong>{item.title}</strong>
                    <p>{item.detail}</p>
                    <small>Source: {item.evidence_source || "Workspace records"}</small>
                  </div>
                  {item.metric_value && (
                    <span className="ff-agent-metric-pill">{item.metric_value}</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="ff-empty-panel">
              <FounderIcon name="info" size={23} />
              <p>No verified, source-linked insights are saved yet. Run an AI agent or click Refresh to compute persisted evidence insights.</p>
              <button
                type="button"
                className="button button-outline button-small"
                onClick={refreshAllInsights}
                disabled={refreshingInsights}
              >
                {refreshingInsights ? "Generating…" : "Generate Evidence Insights"}
              </button>
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
