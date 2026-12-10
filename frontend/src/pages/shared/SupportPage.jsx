import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import DashboardLayout from "../../layouts/DashboardLayout.jsx";

export default function SupportPage() {
  const isFounderWorkspace = useLocation().pathname.startsWith("/founder/");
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
      className={isFounderWorkspace ? "ff-founder-support" : ""}
      eyebrow={isFounderWorkspace ? "SUPPORT" : "SUPPORT"}
      title={isFounderWorkspace ? "Support" : "Help & issue reporting"}
      intro={isFounderWorkspace ? "Get help, resolve issues, and find answers to your questions." : "Review platform guidance or submit an unresolved issue for your workspace."}
    >
      {isFounderWorkspace && <nav className="ff-support-actions" aria-label="Support resources"><a href="#create-ticket"><span>＋</span><strong>Create a Ticket</strong><small>Send a request through the existing support API</small></a><button disabled title="No help center content is configured"><span>▤</span><strong>Help Center</strong><small>Unavailable</small></button><button disabled title="No video tutorial service is configured"><span>▷</span><strong>Video Tutorials</strong><small>Unavailable</small></button><button disabled title="No FAQ content service is configured"><span>?</span><strong>FAQs</strong><small>Unavailable</small></button></nav>}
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

      <section className="panel" id={isFounderWorkspace ? "create-ticket" : undefined}>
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
      {isFounderWorkspace && <aside className="ff-support-contact"><strong>Contact and live chat</strong><p>The backend does not provide verified support contact details or a live chat workflow. Create a ticket above to reach the configured support process.</p></aside>}
    </DashboardLayout>
  );
}
