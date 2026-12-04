import { useState } from "react";
import { jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import DashboardLayout from "../../layouts/DashboardLayout.jsx";

export default function AssistantPage() {
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const question = new FormData(event.currentTarget).get("question");
    try {
      setAnswer(await request("/assistant/ask", jsonRequest("POST", { question })));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return <DashboardLayout eyebrow="HELP & GUIDANCE" title="Ask how FinForge works." intro="Clear answers based on how the platform works—without inventing market facts or giving investment advice.">
    <section className="panel assistant-panel"><div className="assistant-mark">✳</div><p className="eyebrow">ASSISTANT</p><h2>What can I clarify for you?</h2><p className="muted">Ask about readiness checklists, investor matching, privacy controls, or what the numbers mean.</p><form className="form-stack" onSubmit={submit}><label>Your question<textarea name="question" minLength="2" maxLength="1000" required rows="3" placeholder="What’s the difference between readiness and my fundraising outlook?" /></label><button className="button" disabled={busy}>{busy ? "Looking that up…" : "Ask"}</button></form>{error && <ErrorBanner message={error} />}{answer && <div className="assistant-answer" role="status"><strong>{answer.answer}</strong>{answer.citations.length > 0 && <p>Reference: {answer.citations.map((source) => <code key={source}>{source}</code>)}</p>}<small>Status: {answer.grounding_status.replaceAll("_", " ")}</small></div>}</section>
  </DashboardLayout>;
}
