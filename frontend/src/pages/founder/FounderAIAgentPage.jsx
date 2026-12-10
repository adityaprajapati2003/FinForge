import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FounderIcon from "../../components/FounderIcons.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";

const suggestions = ["Review my pitch deck", "Analyze my financials", "Find investors", "Check fundability"];
const evidenceRows = [["financial_statements", "Financial Health"], ["revenue_evidence", "Traction & Growth"], ["customer_evidence", "Market Opportunity"], ["incorporation_document", "Team & Execution"], ["compliance_status", "Risk & Compliance"]];
const agentCards = [
  ["file", "Pitch Deck Reviewer", "Deck storage is available; content extraction and review are not configured.", false],
  ["chart", "Financial Analyzer", "View metrics parsed from your uploaded sales file.", true],
  ["user", "Investor Matchmaker", "Find investors who opted in to founder discovery.", true],
  ["trend", "Fundability Predictor", "Run the existing model workflow when a validated model is available.", true],
];

export default function FounderAIAgentPage() {
  const [profile, setProfile] = useState(null);
  const [status, setStatus] = useState(null);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);
  const [scoreJob, setScoreJob] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.allSettled([request("/founders/me/profile"), request("/ai/status")]).then(([profileResult, statusResult]) => {
      if (!active) return;
      if (profileResult.status === "fulfilled") setProfile(profileResult.value);
      if (statusResult.status === "fulfilled") setStatus(statusResult.value);
      else setError(statusResult.reason.message);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  async function ask(value = question) {
    const prompt = value.trim();
    if (!prompt || sending) return;
    setError("");
    setSending(true);
    setMessages((current) => [...current, { role: "user", text: prompt }]);
    setQuestion("");
    try {
      const result = await request("/assistant/ask", jsonRequest("POST", { question: prompt }));
      setMessages((current) => [...current, { role: "assistant", ...result }]);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  }

  async function runReadiness() {
    setError("");
    setScoreJob({ status: "starting" });
    try {
      const result = await request("/scores/predict", { method: "POST" });
      setScoreJob(result);
      if (result.job_id) {
        const completed = await request(`/scores/jobs/${result.job_id}`);
        setScoreJob((current) => ({ ...current, ...completed }));
      }
    } catch (requestError) {
      setScoreJob(null);
      setError(requestError.message);
    }
  }

  if (loading) return <main className="ff-founder-agent"><LoadingInline/></main>;
  const evidence = profile?.startup?.evidence || {};
  const filled = evidenceRows.filter(([key]) => evidence[key]).length;
  const readiness = profile?.startup ? Math.round((filled / evidenceRows.length) * 100) : null;

  return <main className="ff-founder-agent">
    <header className="ff-agent-heading"><p className="ff-page-eyebrow">AI AGENT</p><h1>AI Agents</h1><p>Your AI-powered fundraising co-pilot — analyze, improve, and grow your startup faster.</p><span className="ff-agent-status"><i className={status?.configured ? "is-ready" : ""}/>{status?.configured ? "AI provider configured" : "General assistant · provider not configured"}</span></header>
    {error && <ErrorBanner message={error}/>}

    <section className="ff-agent-tools" aria-label="Founder AI tools">{agentCards.map(([icon,title,description,available]) => <article className={`ff-agent-tool${available ? "" : " is-disabled"}`} key={title}><FounderIcon name={icon} size={27}/><div><h2>{title}</h2><p>{description}</p></div>{available ? title === "Financial Analyzer" ? <Link to="/founder/dashboard" aria-label="View reported financial metrics"><FounderIcon name="arrow" size={20}/></Link> : title === "Investor Matchmaker" ? <Link to="/founder/investors" aria-label="Open Investor Navigator"><FounderIcon name="arrow" size={20}/></Link> : <button onClick={runReadiness} aria-label="Run the fundability model workflow"><FounderIcon name="arrow" size={20}/></button> : <span className="ff-agent-coming">Unavailable</span>}</article>)}</section>

    <section className="ff-agent-workspace-grid">
      <div className="ff-founder-card ff-chat-card">
        <div className="ff-chat-heading"><h2><FounderIcon name="bot" size={28}/>FinForge AI Assistant</h2><span>Platform assistant</span><button className="ff-secondary-action" type="button" onClick={() => setMessages([])}>＋ New Chat</button></div>
        <div className="ff-chat-history" aria-live="polite">
          {!messages.length && <div className="ff-chat-welcome"><span className="ff-chat-bot"><FounderIcon name="bot" size={22}/></span><div><strong>Welcome to the FinForge assistant.</strong><p>Ask about platform workflows, evidence readiness, or consent. Answers rely on available attributable data; no deal outcome or unsupported analysis is invented.</p></div></div>}
          {messages.map((message,index) => message.role === "user" ? <div className="ff-chat-user" key={index}>{message.text}</div> : <div className="ff-chat-response" key={index}><span className="ff-chat-bot"><FounderIcon name="bot" size={20}/></span><div><p>{message.answer}</p>{message.citations?.length > 0 && <small>Sources: {message.citations.join(" · ")}</small>}{message.grounding_status === "insufficient_attributable_data" && <small>Not enough attributable data to answer that question.</small>}</div></div>) }
          {sending && <div className="ff-chat-pending"><span className="ff-auth-spinner"/> Checking supported context…</div>}
        </div>
        <div className="ff-chat-suggestions">{suggestions.map((item) => <button key={item} type="button" onClick={() => setQuestion(item)}>{item}</button>)}</div>
        <form className="ff-chat-composer" onSubmit={(event) => { event.preventDefault(); ask(); }}><input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about your startup or fundraising..." aria-label="Ask FinForge Assistant" maxLength={1000}/><button type="submit" disabled={sending || !question.trim()} aria-label="Send question"><FounderIcon name="arrow" size={20}/></button></form>
      </div>

      <section className="ff-founder-card ff-recent-analysis-card"><div className="ff-card-heading"><h2><FounderIcon name="calendar" size={22}/>Recent Analyses</h2></div><div className="ff-empty-panel"><FounderIcon name="info" size={23}/><p>Analysis history is not stored by the current assistant API.</p></div></section>

      <section className="ff-founder-card ff-agent-readiness"><div className="ff-card-heading"><h2><FounderIcon name="check" size={23}/>Your Evidence Readiness</h2><span className="ff-info-tip" title="This is the completeness of saved evidence, not the probability of funding."><FounderIcon name="info" size={16}/></span></div><div className="ff-agent-readiness-content"><div className="ff-readiness-gauge" style={{ "--readiness": `${readiness ?? 0}%` }}><span>{readiness === null ? "—" : `${readiness}%`}</span><small>Evidence readiness</small></div><ul>{evidenceRows.map(([key,label])=><li key={key}><span className={evidence[key] ? "is-present" : ""}><FounderIcon name={evidence[key] ? "check" : "info"} size={14}/></span>{label}</li>)}</ul></div><p className="ff-provenance">Based on currently saved evidence fields. {scoreJob?.error_code ? `Model status: ${scoreJob.error_code}.` : "No funding probability is shown unless a validated model result is returned."}</p><div className="ff-agent-action-row"><button className="button button-outline button-small" onClick={runReadiness} disabled={scoreJob?.status === "starting"}>{scoreJob?.status === "starting" ? "Checking…" : "Check model availability"}</button><Link to="/founder/documents" className="ff-secondary-action">Add evidence <FounderIcon name="arrow" size={15}/></Link></div></section>

      <section className="ff-founder-card ff-agent-insights"><div className="ff-card-heading"><h2><FounderIcon name="spark" size={23}/>AI Insights for You</h2></div><div className="ff-empty-panel"><FounderIcon name="info" size={23}/><p>No verified, source-linked insights are available yet. Ask the assistant a question or add attributed company evidence.</p></div></section>
    </section>
  </main>;
}
