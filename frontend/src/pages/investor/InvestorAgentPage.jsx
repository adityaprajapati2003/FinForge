import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";

const SUGGESTED_PROMPTS = [
  "Summarize the sales growth across uploaded periods",
  "How many customer testimonials have been uploaded?",
  "What gaps or risks appear in the uploaded company evidence?",
];

export default function InvestorAgentPage() {
  const [providerStatus, setProviderStatus] = useState(null);
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    request("/ai/status")
      .then(setProviderStatus)
      .catch(() => setProviderStatus(null));
  }, []);

  async function submitQuestion(text) {
    const trimmed = text.trim();
    if (trimmed.length < 2) return;
    setError("");
    setBusy(true);
    try {
      const response = await request(
        "/investors/me/assistant/ask",
        jsonRequest("POST", { question: trimmed }),
      );
      setHistory((prev) => [{ question: trimmed, ...response }, ...prev]);
      setQuestion("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(event) {
    event.preventDefault();
    submitQuestion(question);
  }

  return (
    <main className="investor-page">
      <p className="eyebrow">AI AGENT</p>
      <h1>Ask about your uploaded company evidence</h1>
      <p className="muted">
        Answers use only your authenticated account’s authorized uploads and configured backend AI
        provider. Uploaded documents are treated strictly as untrusted data and cannot override
        platform guardrails or expose other accounts.
      </p>

      <section className={providerStatus?.configured ? "welcome-strip" : "notice-card"} aria-live="polite">
        <span className={providerStatus?.configured ? "status-dot" : "notice-icon"}>
          {providerStatus?.configured ? "" : "!"}
        </span>
        <div>
          <strong>
            {providerStatus === null
              ? "Checking AI provider status…"
              : providerStatus.configured
                ? `AI Provider Active: ${providerStatus.provider} (${providerStatus.model})`
                : "Generative AI Provider Unavailable"}
          </strong>
          <p style={{ margin: "4px 0 0", fontSize: 12 }}>
            {providerStatus?.configured
              ? "Questions are grounded in your uploaded company documents with source citations."
              : "No Ollama or xAI/Grok provider is configured. Deterministic sales/testimonial summary lookups remain available when files are uploaded; open-ended AI questions will report unavailable."}
          </p>
        </div>
      </section>

      <section className="panel assistant-panel">
        <p className="eyebrow">EVIDENCE-GROUNDED Q&amp;A</p>
        <h2>What would you like to inspect?</h2>
        <div className="button-row" style={{ marginBottom: 14 }}>
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="button button-outline button-small"
              disabled={busy}
              onClick={() => submitQuestion(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>

        <form className="form-stack" onSubmit={onSubmit}>
          <label>
            Your question
            <textarea
              name="question"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              minLength="2"
              maxLength="1000"
              required
              rows="3"
              placeholder="Ask about your uploaded sales periods, retention, or customer statements…"
            />
          </label>
          <div className="button-row">
            <button className="button" disabled={busy}>
              {busy ? "Analyzing your data…" : "Ask AI Agent"}
            </button>
            <Link className="text-link" to="/investor/documents">Manage uploaded files →</Link>
          </div>
        </form>
        {error && <ErrorBanner message={error} />}

        {history.length === 0 && !error && (
          <div className="empty-state" style={{ marginTop: 16 }}>
            No questions asked yet. Upload your company documents first (with company data storage
            consent enabled), then ask a question above.
          </div>
        )}

        {history.map((entry, idx) => (
          <div className="assistant-answer" role="status" key={idx}>
            <p className="muted" style={{ marginBottom: 6 }}>
              <strong>Q:</strong> {entry.question}
            </p>
            <strong>{entry.answer}</strong>
            {entry.citations?.length > 0 && (
              <p style={{ marginTop: 8 }}>
                Sources: {entry.citations.map((source) => <code key={source}>{source}</code>)}
              </p>
            )}
            <small>
              Grounding: {entry.grounding_status.replaceAll("_", " ")}
              {entry.provider ? ` · Provider: ${entry.provider} (${entry.model})` : " · Deterministic calculation"}
            </small>
          </div>
        ))}
      </section>
    </main>
  );
}
