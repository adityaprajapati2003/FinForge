import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { downloadBlob, jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FounderIcon from "../../components/FounderIcons.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import { InvestorCard, InvestorEmpty, InvestorHeading } from "./InvestorUi.jsx";

const agents = [
  ["Startup Analyzer", "Analyze pitch decks, business models, market, and traction.", "chart", "Summarize the company metrics in my uploaded files"],
  ["Risk Assessor", "Evaluate business, market, financial, and team risks.", "check", "What evidence gaps or risks appear in my uploaded data?"],
  ["Deal Screener", "Find high-potential startups matching your investment thesis.", "layers", "Explain how startup matching uses my investment preferences"],
  ["Founder Match", "Get compatible founders and investment opportunities.", "user", "Which public startup profiles match my saved investment thesis?"],
  ["Market Intelligence", "Track market trends, funding activity, and sector insights.", "trend", "Summarize the reported trends in my uploaded sales history"],
];

const quickRuns = [
  ["Analyze a Startup", "chart", "Summarize my uploaded company data"],
  ["Assess Investment Risk", "check", "What evidence gaps should I review?"],
  ["Find New Deals", "layers", "Explain my startup matches"],
  ["Get Market Insights", "trend", "What limitations apply to these metrics?"],
];

const workspaceBenefits = [
  ["Investment Summary", "Key highlights, strengths & risks", "file"],
  ["AI Fit Score", "Investment suitability & evidence check", "compass"],
  ["Detailed Analysis", "Market, product, team, financials", "chart"],
  ["Recommendation", "Invest / Review / Pass with reasons", "check"],
];

const prompts = [
  "Summarize my uploaded company data",
  "What evidence gaps should I review?",
  "Explain my startup matches",
];

function newConversationId() {
  return `conv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function InvestorAgentPage() {
  const [provider, setProvider] = useState(null);
  const [selectedAgent, setSelectedAgent] = useState(agents[0][0]);
  const [inputMode, setInputMode] = useState("upload");
  const [selectedFile, setSelectedFile] = useState(null);
  const [startupUrl, setStartupUrl] = useState("");
  const [manualDetails, setManualDetails] = useState("");
  const [workspaceNotice, setWorkspaceNotice] = useState("");
  const [workspaceError, setWorkspaceError] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analyses, setAnalyses] = useState([]);
  const [activeAnalysis, setActiveAnalysis] = useState(null);
  const [savedReports, setSavedReports] = useState([]);
  const [savingReport, setSavingReport] = useState(false);

  const [conversationId, setConversationId] = useState(() => newConversationId());
  const [question, setQuestion] = useState("");
  const [pendingQuestion, setPendingQuestion] = useState("");
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [providerError, setProviderError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);

  async function loadAll() {
    setHistoryLoading(true);
    setHistoryError("");
    const [histRes, analysesRes, reportsRes] = await Promise.allSettled([
      request("/investors/me/assistant/history?limit=50"),
      request("/investors/me/document-analyses"),
      request("/investors/me/saved-reports"),
    ]);
    if (histRes.status === "fulfilled") {
      setHistory(Array.isArray(histRes.value) ? histRes.value.filter((row) => row && typeof row === "object") : []);
    } else {
      setHistoryError(histRes.reason.message);
    }
    if (analysesRes.status === "fulfilled" && Array.isArray(analysesRes.value)) {
      setAnalyses(analysesRes.value);
    }
    if (reportsRes.status === "fulfilled" && Array.isArray(reportsRes.value)) {
      setSavedReports(reportsRes.value);
    }
    setHistoryLoading(false);
  }

  useEffect(() => {
    let active = true;
    request("/ai/status?check_health=true")
      .then((result) => {
        if (active) setProvider(result && typeof result === "object" ? result : { configured: false });
      })
      .catch((err) => {
        if (active) {
          setProvider(null);
          setProviderError(err.message);
        }
      });
    loadAll();
    return () => {
      active = false;
    };
  }, []);

  const conversations = useMemo(() => {
    const ids = [];
    for (const item of history) {
      const cid = item.conversation_id || "default";
      if (!ids.includes(cid)) ids.push(cid);
    }
    return ids;
  }, [history]);

  const visibleMessages = useMemo(() => {
    const filtered = history.filter((item) => (item.conversation_id || "default") === conversationId);
    return filtered.length ? filtered : conversationId.startsWith("conv-") ? [] : history;
  }, [history, conversationId]);

  async function ask(text) {
    const trimmed = text.trim();
    if (trimmed.length < 2 || busy) return;
    setError("");
    setBusy(true);
    setPendingQuestion(trimmed);
    try {
      const result = await request(
        "/investors/me/assistant/ask",
        jsonRequest("POST", { question: trimmed, conversation_id: conversationId }),
      );
      setHistory((rows) => [result, ...rows.filter((row) => row.id !== result.id)]);
      setHistoryError("");
      setQuestion("");
    } catch (err) {
      setError(err.message);
    } finally {
      setPendingQuestion("");
      setBusy(false);
    }
  }

  async function pollAnalysis(analysisId) {
    for (let i = 0; i < 20; i += 1) {
      const detail = await request(`/investors/me/document-analyses/${analysisId}`);
      setActiveAnalysis(detail);
      setAnalyses((rows) => [detail, ...rows.filter((r) => r.id !== detail.id)]);
      if (detail.status === "completed" || detail.status === "failed") {
        return detail;
      }
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
    return null;
  }

  async function runWorkspaceAnalysis() {
    if (analyzing) return;
    setWorkspaceNotice("");
    setWorkspaceError("");
    const form = new FormData();
    form.set("input_mode", inputMode);
    if (inputMode === "upload") {
      if (!selectedFile) {
        setWorkspaceNotice("Select a PDF, DOCX, PPTX, TXT, or CSV file first.");
        return;
      }
      form.set("title", selectedFile.name);
      form.set("file", selectedFile);
    } else if (inputMode === "link") {
      if (startupUrl.trim().length < 10) {
        setWorkspaceNotice("Enter a valid startup URL or context (at least 10 characters).");
        return;
      }
      form.set("title", startupUrl.trim().slice(0, 120));
      form.set("details", `Startup URL reference: ${startupUrl.trim()}`);
    } else {
      if (manualDetails.trim().length < 10) {
        setWorkspaceNotice("Enter at least 10 characters of startup details to analyze.");
        return;
      }
      form.set("title", manualDetails.trim().slice(0, 80));
      form.set("details", manualDetails.trim());
    }

    setAnalyzing(true);
    try {
      const created = await request("/investors/me/document-analyses", { method: "POST", body: form });
      setActiveAnalysis(created);
      setAnalyses((rows) => [created, ...rows.filter((r) => r.id !== created.id)]);
      if (created.status !== "completed" && created.status !== "failed") {
        await pollAnalysis(created.id);
      }
    } catch (err) {
      setWorkspaceError(err.message);
    } finally {
      setAnalyzing(false);
    }
  }

  async function retryAnalysis(analysisId) {
    if (!analysisId || analyzing) return;
    setWorkspaceError("");
    setWorkspaceNotice("");
    setAnalyzing(true);
    try {
      const updated = await request(`/investors/me/document-analyses/${analysisId}/retry`, { method: "POST" });
      setActiveAnalysis(updated);
      setAnalyses((rows) => rows.map((r) => (r.id === updated.id ? updated : r)));
      if (updated.status !== "completed" && updated.status !== "failed") {
        await pollAnalysis(updated.id);
      }
    } catch (err) {
      setWorkspaceError(err.message);
    } finally {
      setAnalyzing(false);
    }
  }

  async function saveAsReport() {
    if (!activeAnalysis || activeAnalysis.status !== "completed" || savingReport) return;
    setSavingReport(true);
    setWorkspaceError("");
    try {
      const created = await request(
        "/investors/me/saved-reports",
        jsonRequest("POST", { analysis_id: activeAnalysis.id, title: `${activeAnalysis.title} Report` }),
      );
      setSavedReports((rows) => [created, ...rows.filter((r) => r.id !== created.id)]);
      setWorkspaceNotice("Report saved to Saved Reports with downloadable PDF.");
    } catch (err) {
      setWorkspaceError(err.message);
    } finally {
      setSavingReport(false);
    }
  }

  const activeStep = activeAnalysis?.status === "completed" ? 3 : analyzing ? 2 : 1;

  return (
    <main className="ff-investor-page">
      <InvestorHeading
        eyebrow="AI Agents"
        title="AI Agents for"
        accent="Investors"
        description="Your intelligent investment co-pilot — analyze startups, assess risk, find deals, and get market insights."
      />

      <div className="ff-investor-agent-cards">
        {agents.map(([title, description, icon, prompt]) => (
          <button
            type="button"
            className={`ff-investor-agent-card ${selectedAgent === title ? "is-selected" : ""}`}
            key={title}
            onClick={() => {
              setSelectedAgent(title);
              setQuestion(prompt);
              inputRef.current?.focus();
            }}
          >
            <span className="ff-investor-agent-icon">
              <FounderIcon name={icon} size={22} />
            </span>
            <span className="ff-investor-agent-copy">
              <strong>{title}</strong>
              <small>{description}</small>
            </span>
            <span className="ff-investor-agent-arrow">
              <FounderIcon name="arrow" size={16} />
            </span>
          </button>
        ))}
      </div>

      <section className="ff-investor-agent-main-row">
        <InvestorCard
          title="Investor AI Workspace"
          icon="bot"
          className="ff-investor-workspace-card"
          action={
            <span className={`ff-investor-provider-pill ${provider?.configured && provider?.health_ok === true ? "is-ready" : ""}`}>
              <i />
              {providerError
                ? "Status unavailable"
                : provider === null
                  ? "Checking AI…"
                  : provider.configured && provider.health_ok === true
                    ? `${provider.provider || "AI"} active (live)`
                    : provider.configured && provider.health_ok === false
                      ? `${provider.provider || "AI"} offline (fallback)`
                      : "AI Provider Offline"}
            </span>
          }
        >
          <p className="ff-investor-workspace-sub">
            Run a deep analysis on a startup using an uploaded pitch deck (PDF, DOCX, PPTX up to 50 MB), startup link, or company details.
          </p>
          <div className="ff-investor-stepper">
            <span className={activeStep >= 1 ? "is-active" : ""}><b>1</b> Input</span>
            <i />
            <span className={activeStep >= 2 ? "is-active" : ""}><b>2</b> Analyze</span>
            <i />
            <span className={activeStep >= 3 ? "is-active" : ""}><b>3</b> Results</span>
          </div>

          <div className="ff-investor-workspace-split">
            <div className="ff-investor-workspace-input-col">
              <div className="ff-investor-mode-tabs" role="tablist" aria-label="Analysis input mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "upload"}
                  className={inputMode === "upload" ? "is-active" : ""}
                  onClick={() => { setInputMode("upload"); setWorkspaceNotice(""); setWorkspaceError(""); }}
                >
                  <FounderIcon name="upload" size={15} /> Upload Document
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "link"}
                  className={inputMode === "link" ? "is-active" : ""}
                  onClick={() => { setInputMode("link"); setWorkspaceNotice(""); setWorkspaceError(""); }}
                >
                  <FounderIcon name="compass" size={15} /> Startup Link
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "details"}
                  className={inputMode === "details" ? "is-active" : ""}
                  onClick={() => { setInputMode("details"); setWorkspaceNotice(""); setWorkspaceError(""); }}
                >
                  <FounderIcon name="file" size={15} /> Enter Details
                </button>
              </div>

              {inputMode === "upload" && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.pptx,.docx,.txt,.csv"
                    style={{ display: "none" }}
                    onChange={(event) => {
                      const file = event.target.files?.[0] || null;
                      setSelectedFile(file);
                      setWorkspaceNotice("");
                      setWorkspaceError("");
                    }}
                  />
                  <button
                    type="button"
                    className="ff-investor-dropzone"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <span className="ff-investor-dropzone-icon">
                      <FounderIcon name="upload" size={26} />
                    </span>
                    <strong>Drag &amp; drop a Pitch Deck, Business Plan, or One-Pager here</strong>
                    <small>Supports PDF, PPTX, DOCX, TXT, CSV (Max 50 MB)</small>
                  </button>
                  {selectedFile ? (
                    <div className="ff-investor-file-chip">
                      <span>{selectedFile.name} <small>({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)</small></span>
                      <button type="button" aria-label="Remove file" onClick={() => setSelectedFile(null)}>×</button>
                    </div>
                  ) : (
                    <div className="ff-investor-file-chip is-muted">
                      <span>No document selected · <Link to="/investor/documents">Open Documents →</Link></span>
                    </div>
                  )}
                </>
              )}

              {inputMode === "link" && (
                <div className="ff-investor-mode-box">
                  <label>
                    Startup Website or Profile URL
                    <input
                      type="url"
                      value={startupUrl}
                      onChange={(e) => setStartupUrl(e.target.value)}
                      placeholder="https://startup.example.com"
                    />
                  </label>
                </div>
              )}

              {inputMode === "details" && (
                <div className="ff-investor-mode-box">
                  <label>
                    Startup Summary &amp; Details
                    <textarea
                      rows="4"
                      value={manualDetails}
                      onChange={(e) => setManualDetails(e.target.value)}
                      placeholder="Paste startup metrics, sector, business model, and traction to analyze..."
                    />
                  </label>
                </div>
              )}

              <button
                type="button"
                className="button ff-investor-green-btn ff-investor-analyze-btn"
                disabled={analyzing}
                onClick={runWorkspaceAnalysis}
              >
                <FounderIcon name="spark" size={16} />
                {analyzing ? "Analyzing…" : "Analyze with AI"}
              </button>
              {workspaceError && <ErrorBanner message={workspaceError} />}
              {workspaceNotice && <p className="ff-investor-source-note">{workspaceNotice}</p>}
            </div>

            <aside className="ff-investor-what-you-get">
              {activeAnalysis?.status === "completed" && activeAnalysis.result ? (
                <div className="ff-investor-analysis-result">
                  <div className="ff-investor-analysis-head">
                    <h4>{activeAnalysis.title}</h4>
                    <button
                      type="button"
                      className="ff-investor-inline-button"
                      disabled={savingReport}
                      onClick={saveAsReport}
                    >
                      {savingReport ? "Saving…" : "Save PDF Report"}
                    </button>
                  </div>
                  <p className="ff-investor-source-note">
                    <strong>Mode:</strong>{" "}
                    {activeAnalysis.result.mode === "ai_synthesized"
                      ? `AI Synthesized (${activeAnalysis.provider} · ${activeAnalysis.model})`
                      : "Deterministic Evidence Extraction (AI Provider Offline)"}
                  </p>
                  {activeAnalysis.result.extraction?.ocr_status && activeAnalysis.result.extraction.ocr_status !== "not_needed" && (
                    <p className="ff-investor-source-note">
                      <strong>OCR:</strong> {activeAnalysis.result.extraction.ocr_status}
                      {activeAnalysis.result.extraction.ocr_pages?.length ? ` (pages ${activeAnalysis.result.extraction.ocr_pages.join(", ")})` : ""}
                      {activeAnalysis.result.extraction.ocr_message ? ` — ${activeAnalysis.result.extraction.ocr_message}` : ""}
                    </p>
                  )}
                  <p className="ff-investor-analysis-summary">
                    {activeAnalysis.result.found_in_document?.executive_summary || "Analysis completed."}
                  </p>
                  {activeAnalysis.result.missing_information?.length > 0 && (
                    <div className="ff-investor-analysis-list">
                      <strong>Missing Evidence</strong>
                      <ul>
                        {activeAnalysis.result.missing_information.slice(0, 3).map((m, idx) => <li key={idx}>{m}</li>)}
                      </ul>
                    </div>
                  )}
                  <p className="ff-investor-source-note">{activeAnalysis.result.confidence_limitations}</p>
                </div>
              ) : activeAnalysis?.status === "failed" ? (
                <div className="ff-investor-analysis-result">
                  <ErrorBanner message={activeAnalysis.error_message || "Document analysis failed."} />
                  <button
                    type="button"
                    className="ff-investor-inline-button"
                    disabled={analyzing}
                    onClick={() => retryAnalysis(activeAnalysis.id)}
                  >
                    {analyzing ? "Retrying…" : "Retry Analysis"}
                  </button>
                </div>
              ) : (
                <>
                  <h4>What You&apos;ll Get</h4>
                  <ul>
                    {workspaceBenefits.map(([title, desc, icon]) => (
                      <li key={title}>
                        <span><FounderIcon name={icon} size={16} /></span>
                        <div>
                          <strong>{title}</strong>
                          <small>{desc}</small>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="ff-investor-source-note">
                    {provider?.configured && provider?.health_ok === true
                      ? `Grounded via ${provider.provider}${provider.model ? ` (${provider.model})` : ""}.`
                      : "Generative AI provider is offline; document text extraction, missing-evidence checks, and PDF reports remain active."}
                  </p>
                </>
              )}
            </aside>
          </div>
        </InvestorCard>

        <InvestorCard
          title="FinForge AI Assistant"
          icon="bot"
          className="ff-investor-assistant-panel"
          action={
            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <button
                type="button"
                className="ff-investor-inline-button"
                onClick={() => { setConversationId(newConversationId()); setError(""); }}
              >
                + New Chat
              </button>
              <span className="ff-investor-beta-pill">Beta</span>
            </div>
          }
        >
          {conversations.length > 0 && (
            <div className="ff-investor-prompt-row" style={{ marginBottom: 6 }}>
              {conversations.slice(0, 4).map((cid, idx) => (
                <button
                  key={cid}
                  type="button"
                  className={conversationId === cid ? "is-active" : ""}
                  onClick={() => setConversationId(cid)}
                >
                  Chat {idx + 1}
                </button>
              ))}
            </div>
          )}
          <div className="ff-investor-chat-history">
            {pendingQuestion && (
              <div className="ff-investor-chat-exchange">
                <div className="ff-investor-chat-bubble is-user"><p>{pendingQuestion}</p></div>
                <div className="ff-investor-chat-bubble is-bot"><p>Reviewing authorized evidence…</p></div>
              </div>
            )}
            {historyLoading ? (
              <LoadingInline />
            ) : visibleMessages.length ? (
              visibleMessages.slice(0, 8).map((entry) => (
                <div className="ff-investor-chat-exchange" key={entry.id}>
                  <div className="ff-investor-chat-bubble is-user">
                    <p>{entry.question}</p>
                  </div>
                  <div className="ff-investor-chat-bubble is-bot">
                    <p>{entry.answer}</p>
                    {entry.citations?.length > 0 && (
                      <small>Sources: {entry.citations.join(", ")}</small>
                    )}
                    <small>
                      Grounding: {(entry.grounding_status || "unknown").replaceAll("_", " ")}
                      {entry.provider ? ` · ${entry.provider} (${entry.model})` : " · deterministic"}
                    </small>
                  </div>
                </div>
              ))
            ) : (
              <InvestorEmpty>
                No saved conversations yet in this thread. Ask a question grounded in your authorized company evidence.
              </InvestorEmpty>
            )}
          </div>
          <div className="ff-investor-prompt-row">
            {prompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={busy}
                onClick={() => {
                  setQuestion(prompt);
                  inputRef.current?.focus();
                }}
              >
                {prompt}
              </button>
            ))}
          </div>
          <form
            className="ff-investor-chat-form"
            onSubmit={(event) => {
              event.preventDefault();
              ask(question);
            }}
          >
            <input
              ref={inputRef}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Ask anything about startups, markets, or investments..."
              aria-label="Question for FinForge assistant"
              minLength="2"
              maxLength="1000"
              required
            />
            <button className="button ff-investor-green-btn" disabled={busy} aria-label="Send question">
              {busy ? "…" : "➤"}
            </button>
          </form>
          {error && <ErrorBanner message={error} />}
        </InvestorCard>
      </section>

      <section className="ff-investor-agent-bottom-row">
        <InvestorCard
          title="Recent Analyses"
          icon="calendar"
          action={<button type="button" className="ff-investor-text-link ff-investor-link-btn" onClick={loadAll}>Refresh →</button>}
        >
          {historyError ? (
            <InvestorEmpty>
              Analysis history could not be loaded: {historyError}
              <button type="button" className="ff-investor-inline-button" onClick={loadAll}>Retry</button>
            </InvestorEmpty>
          ) : historyLoading ? (
            <LoadingInline />
          ) : analyses.length ? (
            <ul className="ff-investor-entity-list">
              {analyses.slice(0, 4).map((item) => (
                <li key={item.id}>
                  <span className="ff-investor-entity-badge">AI</span>
                  <div className="ff-investor-entity-copy">
                    <button type="button" className="ff-investor-link-btn" style={{ textAlign: "left" }} onClick={() => setActiveAnalysis(item)}>
                      <strong>{item.title}</strong>
                    </button>
                    <small>{new Date(item.created_at).toLocaleDateString()} · {item.status}</small>
                  </div>
                  {item.status === "failed" && (
                    <button
                      type="button"
                      className="ff-investor-inline-button"
                      disabled={analyzing}
                      onClick={() => retryAnalysis(item.id)}
                    >
                      Retry
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <InvestorEmpty>No document analyses recorded yet. Upload a deck above to analyze.</InvestorEmpty>
          )}
        </InvestorCard>

        <InvestorCard title="Saved Reports" icon="file">
          {savedReports.length ? (
            <ul className="ff-investor-entity-list">
              {savedReports.slice(0, 4).map((rep) => (
                <li key={rep.id}>
                  <span className="ff-investor-entity-badge">PDF</span>
                  <div className="ff-investor-entity-copy">
                    <strong>{rep.title}</strong>
                    <small>{new Date(rep.created_at).toLocaleDateString()} · {Math.max(1, Math.round((rep.size_bytes || 0) / 1024))} KB</small>
                  </div>
                  <button
                    type="button"
                    className="ff-investor-inline-button"
                    onClick={() => downloadBlob(`/investors/me/saved-reports/${rep.id}/download`, `${rep.title}.pdf`).catch((e) => setWorkspaceError(e.message))}
                  >
                    Download
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <InvestorEmpty>
              Complete a document analysis and click Save PDF Report to generate downloadable PDF reports.
            </InvestorEmpty>
          )}
        </InvestorCard>

        <InvestorCard title="Quick Agent Runs" icon="spark">
          <div className="ff-investor-quick-runs">
            {quickRuns.map(([title, icon, prompt]) => (
              <button
                key={title}
                type="button"
                onClick={() => {
                  setQuestion(prompt);
                  inputRef.current?.focus();
                }}
              >
                <span><FounderIcon name={icon} size={20} /></span>
                <strong>{title}</strong>
              </button>
            ))}
          </div>
        </InvestorCard>
      </section>
    </main>
  );
}
