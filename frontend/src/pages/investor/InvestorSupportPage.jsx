import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import { InvestorHeading, InvestorTabs } from "./InvestorUi.jsx";

const supportTopics = [
  {
    title: "Dashboard is locked",
    detail: "Upload a valid company-details PDF under Company Documents. Sales charts and customer insights remain locked until validated sales CSV and testimonials are also uploaded.",
  },
  {
    title: "CSV or testimonial upload rejected",
    detail: "Ensure sales CSV uses YYYY-MM dates and finite non-negative numbers. Files disclosed as synthetic, fictional, illustrative, or sample data are rejected.",
  },
  {
    title: "Why predictive scores or AI answers show unavailable",
    detail: "Predictive scores require a validated historical funding-outcome model; AI answers require a configured Ollama or xAI/Grok backend provider. FinForge never invents fake scores or fake AI replies.",
  },
  {
    title: "Email, password, or account deletion",
    detail: "Password updates require your current password. Email changes require an email verification service (not configured). You can export or delete your account and files anytime in Profile.",
  },
];

export default function InvestorSupportPage() {
  const [tickets, setTickets] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [ticketFilter, setTicketFilter] = useState("All");

  useEffect(() => {
    request("/support/tickets")
      .then(setTickets)
      .catch((requestError) => setError(requestError.message))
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
        context_page: "investor_support",
      }));
      setTickets((prev) => [created, ...(prev || [])]);
      setNotice(`Issue report #${created.id.slice(0, 8)} recorded.`);
      form.reset();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  const visibleTickets = useMemo(() => (tickets || []).filter((ticket) => {
    if (ticketFilter === "All") return true;
    return String(ticket.status || "").toLowerCase().replaceAll("_", " ") === ticketFilter.toLowerCase();
  }), [tickets, ticketFilter]);

  return (
    <main className="ff-investor-route ff-investor-support">
      <InvestorHeading eyebrow="INVESTOR DASHBOARD  /  SUPPORT" title="Support" accent="Center" description="Get help, resolve issues, and find answers to your questions." />
      <InvestorTabs items={["Create a Ticket", "My Support Tickets", "Frequently Asked Questions"]} active="Create a Ticket" onChange={(tab) => document.getElementById(tab === "Create a Ticket" ? "create-ticket" : tab === "My Support Tickets" ? "my-tickets" : "support-faq")?.scrollIntoView({ behavior: "smooth" })} />
      <p className="muted">
        Review documented platform behavior or submit an unresolved issue to your account’s support log.
      </p>

      <div className="two-column" style={{ marginBottom: 18 }}>
        {supportTopics.map((topic) => (
        <section className="panel investor-support-topic" style={{ marginBottom: 0 }} key={topic.title}>
            <h2>{topic.title}</h2>
            <p>{topic.detail}</p>
          </section>
        ))}
      </div>

      <section id="create-ticket" className="panel">
        <p className="eyebrow">REPORT AN UNRESOLVED ISSUE</p>
        <h2>Submit a support report</h2>
        <p className="muted">
          Include which page, file format, or workflow failed so it can be investigated cleanly.
        </p>
        {error && <ErrorBanner message={error} />}
        {notice && <p className="inline-notice" role="status">{notice}</p>}
        <form className="form-grid" onSubmit={submitTicket}>
          <label>
            Category
            <select name="category" defaultValue="uploads" required>
              <option value="uploads">Company Documents &amp; Uploads</option>
              <option value="dashboard">Dashboard &amp; Charts</option>
              <option value="fundability">Fundability &amp; Metrics</option>
              <option value="ai_agent">AI Agent &amp; Providers</option>
              <option value="account">Account, Password &amp; Privacy</option>
              <option value="other">Other Issue</option>
            </select>
          </label>
          <label>
            Subject
            <input name="subject" minLength="4" maxLength="160" required placeholder="Brief summary of the issue" />
          </label>
          <label className="full-row">
            Details
            <textarea
              name="description"
              rows="4"
              minLength="10"
              maxLength="4000"
              required
              placeholder="Describe what you tried, what happened, and any validation or error message."
            />
          </label>
          <button className="button full-row" disabled={busy}>
            {busy ? "Submitting report…" : "Submit issue report"}
          </button>
        </form>
      </section>

      <section id="my-tickets" className="panel">
        <p className="eyebrow">YOUR SUPPORT HISTORY</p>
        <h2>Submitted issue reports</h2>
        <InvestorTabs items={["All", "Open", "In Progress", "Resolved"]} active={ticketFilter} onChange={setTicketFilter} />
        {loading ? <LoadingInline /> : visibleTickets.length > 0 ? (
          <div className="matches-list">
            {visibleTickets.map((ticket) => (
              <article className="match-card" key={ticket.id}>
                <div>
                  <strong>{ticket.subject}</strong>
                  <span>{ticket.status} · {ticket.category}</span>
                </div>
                <p style={{ margin: "6px 0" }}>{ticket.description}</p>
                <small className="muted">
                  Ticket {ticket.id.slice(0, 8)} · Submitted {new Date(ticket.created_at).toLocaleString()}
                </small>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">{tickets?.length ? `No ${ticketFilter.toLowerCase()} tickets.` : "No support reports submitted from this account yet."}</div>
        )}
      </section>

      <section id="support-faq" className="panel"><p className="eyebrow">HELP TOPICS</p><h2>Frequently Asked Questions</h2>{supportTopics.map((topic) => <details key={topic.title}><summary>{topic.title}</summary><p>{topic.detail}</p></details>)}<Link className="button button-outline" to="/investor/agents">Open AI Agents</Link></section>
    </main>
  );
}
