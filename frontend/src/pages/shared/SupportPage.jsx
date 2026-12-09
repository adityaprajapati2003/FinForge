import { useEffect, useState } from "react";
import { jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import DashboardLayout from "../../layouts/DashboardLayout.jsx";

export default function SupportPage() {
  const [tickets, setTickets] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    request("/support/tickets")
      .then(setTickets)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  async function submitTicket(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await request("/support/tickets", jsonRequest("POST", {
        category: data.get("category"),
        subject: data.get("subject"),
        description: data.get("description"),
        context_page: "founder_support",
      }));
      setTickets((prev) => [created, ...(prev || [])]);
      setNotice(`Issue report #${created.id.slice(0, 8)} submitted.`);
      form.reset();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <DashboardLayout
      eyebrow="SUPPORT"
      title="Help & issue reporting"
      intro="Review platform guidance or submit an unresolved issue for your workspace."
    >
      <div className="two-column" style={{ marginBottom: 18 }}>
        <section className="panel" style={{ marginBottom: 0 }}>
          <h2>Why raise outlook shows unavailable</h2>
          <p className="muted">
            The scoring worker intentionally fails closed until a validated predictive model and
            dated, provenance-checked features are deployed. Readiness checklist tracking remains available.
          </p>
        </section>
        <section className="panel" style={{ marginBottom: 0 }}>
          <h2>Controlling investor discovery</h2>
          <p className="muted">
            Your startup stays private unless you check discoverability and grant{" "}
            <code>profile_discovery</code> consent in Privacy Settings.
          </p>
        </section>
      </div>

      <section className="panel">
        <p className="eyebrow">REPORT AN UNRESOLVED ISSUE</p>
        <h2>Submit a support ticket</h2>
        {error && <ErrorBanner message={error} />}
        {notice && <p className="inline-notice" role="status">{notice}</p>}
        <form className="form-grid" onSubmit={submitTicket}>
          <label>
            Category
            <select name="category" defaultValue="uploads" required>
              <option value="uploads">Pitch Decks &amp; Evidence</option>
              <option value="dashboard">Workspace &amp; Readiness</option>
              <option value="fundability">Raise Outlook</option>
              <option value="ai_agent">AI Assistant</option>
              <option value="account">Account &amp; Privacy</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label>
            Subject
            <input name="subject" minLength="4" maxLength="160" required />
          </label>
          <label className="full-row">
            Description
            <textarea name="description" rows="4" minLength="10" maxLength="4000" required />
          </label>
          <button className="button full-row" disabled={busy}>
            {busy ? "Submitting…" : "Submit report"}
          </button>
        </form>
      </section>

      <section className="panel">
        <p className="eyebrow">YOUR TICKETS</p>
        <h2>Submitted support reports</h2>
        {loading ? <LoadingInline /> : tickets?.length > 0 ? (
          <div className="matches-list">
            {tickets.map((ticket) => (
              <article className="match-card" key={ticket.id}>
                <div>
                  <strong>{ticket.subject}</strong>
                  <span>{ticket.status} · {ticket.category}</span>
                </div>
                <p style={{ margin: "6px 0" }}>{ticket.description}</p>
                <small className="muted">
                  Ticket {ticket.id.slice(0, 8)} · {new Date(ticket.created_at).toLocaleString()}
                </small>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">No support reports submitted yet.</div>
        )}
      </section>
    </DashboardLayout>
  );
}
