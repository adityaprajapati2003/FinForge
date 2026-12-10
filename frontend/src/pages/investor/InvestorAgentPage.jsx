import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FounderIcon from "../../components/FounderIcons.jsx";
import { InvestorCard, InvestorEmpty, InvestorHeading } from "./InvestorUi.jsx";

const agents = [
  ["Startup Analyzer", "Inspect source-reported company information.", "chart", "Summarize the company metrics in my uploaded files"],
  ["Risk Assessor", "Ask about disclosed evidence gaps and caveats.", "check", "What evidence gaps or risks appear in my uploaded data?"],
  ["Deal Screener", "Compare public startup profiles with your thesis.", "layers", "Explain how startup matching uses my investment preferences"],
  ["Founder Match", "Review consented thesis-compatible startup profiles.", "user", "Which public startup profiles match my saved investment thesis?"],
  ["Market Intelligence", "Ask about information in your supplied documents.", "trend", "Summarize the reported trends in my uploaded sales history"],
];
const prompts = ["Summarize my uploaded company data", "What evidence gaps should I review?", "Explain my startup matches", "What limitations apply to these metrics?"];
export default function InvestorAgentPage() {
  const [provider, setProvider] = useState(null);
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [providerError, setProviderError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  async function loadHistory() {
    setHistoryLoading(true); setHistoryError("");
    try { setHistory(await request("/investors/me/assistant/history?limit=50")); }
    catch (err) { setHistoryError(err.message); }
    finally { setHistoryLoading(false); }
  }
  useEffect(() => {
    let active = true;
    request("/ai/status").then((result) => { if (active) setProvider(result); }).catch((err) => { if (active) { setProvider(null); setProviderError(err.message); } });
    loadHistory();
    return () => { active = false; };
  }, []);
  async function ask(text) {
    const trimmed = text.trim(); if (trimmed.length < 2 || busy) return;
    setError(""); setBusy(true);
    try { const result = await request("/investors/me/assistant/ask", jsonRequest("POST", { question: trimmed })); setHistory((rows) => [result, ...rows.filter((row) => row.id !== result.id)]); setHistoryError(""); setQuestion(""); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <main className="ff-investor-page">
    <InvestorHeading eyebrow="AI AGENTS" title="AI Agents for" accent="Investors" description="Your investment research co-pilot for inspecting authorized company evidence and consented startup matches."/>
    <div className="ff-investor-agent-cards">{agents.map(([title, description, icon, prompt]) => <button type="button" className="ff-investor-agent-card" key={title} onClick={() => { setQuestion(prompt); inputRef.current?.focus(); }}><FounderIcon name={icon} size={27}/><span><strong>{title}</strong><small>{description}</small><em>Uses supported workspace features</em></span><FounderIcon name="arrow" size={18}/></button>)}</div>
    <section className="ff-investor-dashboard-grid ff-investor-agent-grid">
      <InvestorCard title="Investor AI Workspace" icon="bot" className="ff-investor-assistant-card"><div className={`ff-investor-provider ${provider?.configured ? "is-ready" : ""}`}><i/>{providerError ? `Provider status unavailable: ${providerError}` : provider === null ? "Checking AI provider…" : provider.configured ? `Provider active · ${provider.provider} ${provider.model ? `(${provider.model})` : ""}` : "Generative AI is unavailable"}</div><p className="ff-investor-source-note">The assistant uses the authenticated account’s permitted uploads. It does not claim an AI review of documents when no provider is configured.</p><div className="ff-investor-stepper"><span className="is-active">1 <small>Ask</small></span><i/><span>2 <small>Ground</small></span><i/><span>3 <small>Answer</small></span></div><div className="ff-investor-chat-history">{historyLoading ? <LoadingInline/> : history.length ? history.map((entry) => <article className="ff-investor-chat-message" key={entry.id}><strong>You asked</strong><p>{entry.question}</p><strong>FinForge response</strong><p>{entry.answer}</p>{entry.citations?.length > 0 && <small>Sources: {entry.citations.join(", ")}</small>}<small>Grounding: {(entry.grounding_status || "unknown").replaceAll("_", " ")}{entry.provider ? ` · ${entry.provider} (${entry.model})` : " · deterministic calculation"}</small></article>) : <InvestorEmpty>No saved analyses yet. Ask a question grounded in currently authorized evidence.</InvestorEmpty>}</div><div className="ff-investor-prompt-row">{prompts.map((prompt) => <button key={prompt} type="button" disabled={busy} onClick={() => { setQuestion(prompt); inputRef.current?.focus(); }}>{prompt}</button>)}</div><form className="ff-investor-chat-form" onSubmit={(event) => { event.preventDefault(); ask(question); }}><input ref={inputRef} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about startups, markets, or uploaded evidence…" aria-label="Question for FinForge assistant" minLength="2" maxLength="1000" required/><button className="button" disabled={busy}>{busy ? "Reviewing…" : "Send"}</button></form>{error && <ErrorBanner message={error} />}</InvestorCard>
      <InvestorCard title="Analysis Availability" icon="info"><InvestorEmpty>{provider?.configured ? "The configured provider can answer supported questions. Dedicated pitch deck review, risk scoring and analysis-history APIs are not available." : "No AI provider is configured. Provider-based analysis is unavailable; the assistant may still return supported deterministic summaries from uploaded evidence."}<Link to="/investor/documents">Manage private documents →</Link></InvestorEmpty></InvestorCard>
      <InvestorCard title="Recent Analyses" icon="calendar">{historyError ? <InvestorEmpty>Analysis history could not be loaded: {historyError}<button type="button" className="ff-investor-inline-button" onClick={loadHistory}>Retry</button></InvestorEmpty> : historyLoading ? <LoadingInline/> : history.length ? <><p className="ff-investor-source-note">Persisted Q&amp;A responses for this investor account.</p>{history.slice(0,5).map((item) => <p className="ff-investor-history-item" key={item.id}>{item.question}</p>)}</> : <InvestorEmpty>No analysis history has been recorded.</InvestorEmpty>}</InvestorCard>
      <InvestorCard title="Saved Reports" icon="file"><InvestorEmpty>Saved analysis reports and downloadable reports are not supported by the current backend.</InvestorEmpty></InvestorCard>
      <InvestorCard title="Quick Agent Runs" icon="spark"><div className="ff-investor-quick-runs">{agents.slice(0,4).map(([title, description, icon, prompt]) => <button key={title} type="button" onClick={() => { setQuestion(prompt); inputRef.current?.focus(); }}><FounderIcon name={icon} size={22}/>{title}</button>)}</div></InvestorCard>
    </section>
  </main>;
}
