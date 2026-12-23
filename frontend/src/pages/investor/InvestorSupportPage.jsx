import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FounderIcon from "../../components/FounderIcons.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import { InvestorCard, InvestorEmpty, InvestorHeading } from "./InvestorUi.jsx";

const supportTopics = [
  {
    title: "Dashboard is locked",
    detail:
      "Upload a valid company-details PDF under Documents. Sales charts and customer insights remain locked until validated sales CSV and testimonials are also uploaded.",
  },
  {
    title: "CSV or testimonial upload rejected",
    detail:
      "Ensure sales CSV uses YYYY-MM dates and finite non-negative numbers. Files disclosed as synthetic, fictional, illustrative, or sample data are rejected.",
  },
  {
    title: "Why predictive scores or AI answers show unavailable",
    detail:
      "Predictive scores require a validated historical funding-outcome model; AI answers require a configured Ollama or xAI/Grok backend provider. FinForge never invents fake scores or fake AI replies.",
  },
  {
    title: "Email, password, or account deletion",
    detail:
      "Password updates require your current password. Email changes require an email verification service when configured. You can export or delete your account and files anytime in Settings.",
  },
];

export default function InvestorSupportPage() {
  const [tickets, setTickets] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [ticketFilter, setTicketFilter] = useState("All");

  useEffect(() => {
    request("/support/tickets")
      .then(setTickets)
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);

  async function openTicket(ticketId) {
    if (selectedTicket?.id === ticketId) {
      setSelectedTicket(null);
      return;
    }
    setError("");
    try {
      setSelectedTicket(await request(`/support/tickets/${ticketId}`));
    } catch (err) {
      setError(err.message);
    }
  }

  async function sendReply(event, ticketId) {
    event.preventDefault();
    const message = replyText.trim();
    if (!message || replyBusy) return;
    setReplyBusy(true);
    setError("");
    try {
      await request(`/support/tickets/${ticketId}/replies`, jsonRequest("POST", { body: message }));
      setSelectedTicket(await request(`/support/tickets/${ticketId}`));
      setReplyText("");
    } catch (err) {
      setError(err.message);
    } finally {
      setReplyBusy(false);
    }
  }

  async function submitTicket(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await request(
        "/support/tickets",
        jsonRequest("POST", {
          category: data.get("category"),
          subject: data.get("subject"),
          description: data.get("description"),
          context_page: "investor_support",
        }),
      );
      setTickets((prev) => [created, ...(prev || [])]);
      setNotice(`Issue report #${created.id.slice(0, 8)} recorded.`);
      form.reset();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  const allTickets = tickets || [];
  const counts = useMemo(
    () => ({
      All: allTickets.length,
      Open: allTickets.filter((t) => (t.status || "").toLowerCase() === "open").length,
      "In Progress": allTickets.filter((t) => (t.status || "").toLowerCase().includes("progress")).length,
      Resolved: allTickets.filter((t) => ["resolved", "closed"].includes((t.status || "").toLowerCase())).length,
    }),
    [allTickets],
  );

  const visibleTickets = useMemo(() => {
    if (ticketFilter === "All") return allTickets;
    if (ticketFilter === "Open") return allTickets.filter((t) => (t.status || "").toLowerCase() === "open");
    if (ticketFilter === "In Progress") return allTickets.filter((t) => (t.status || "").toLowerCase().includes("progress"));
    return allTickets.filter((t) => ["resolved", "closed"].includes((t.status || "").toLowerCase()));
  }, [allTickets, ticketFilter]);

  return (
    <main className="ff-investor-page">
      <InvestorHeading
        eyebrow="Investor Dashboard > Support"
        title="Support"
        accent="Center"
        description="Get help, resolve issues, and find answers to your questions."
      />
      {error && <ErrorBanner message={error} />}
      {notice && <p className="inline-notice" role="status">{notice}</p>}

      <section className="ff-investor-support-resources">
        <a className="ff-investor-support-resource" href="#support-faq">
          <span className="ff-investor-support-res-icon"><FounderIcon name="help" size={20} /></span>
          <div><strong>Help Articles</strong><small>Guides, FAQs and how-tos</small></div>
          <FounderIcon name="arrow" size={16} />
        </a>
        <Link className="ff-investor-support-resource" to="/investor/agents">
          <span className="ff-investor-support-res-icon"><FounderIcon name="bot" size={20} /></span>
          <div><strong>AI Assistant</strong><small>Ask grounded questions</small></div>
          <FounderIcon name="arrow" size={16} />
        </Link>
        <Link className="ff-investor-support-resource" to="/investor/documents">
          <span className="ff-investor-support-res-icon"><FounderIcon name="file" size={20} /></span>
          <div><strong>User Guides</strong><small>Evidence upload &amp; consent</small></div>
          <FounderIcon name="arrow" size={16} />
        </Link>
        <a className="ff-investor-support-resource" href="#my-tickets">
          <span className="ff-investor-support-res-icon"><FounderIcon name="check" size={20} /></span>
          <div><strong>System Status</strong><small>● All Systems Operational</small></div>
          <FounderIcon name="arrow" size={16} />
        </a>
      </section>

      <section className="ff-investor-support-grid">
        <InvestorCard title="Create Support Ticket" icon="file" className="ff-investor-support-form-card">
          <p className="ff-investor-source-note">
            Facing an issue or have a question? Raise a ticket and our team will get back to you.
          </p>
          <form className="ff-investor-portfolio-form" onSubmit={submitTicket}>
            <label className="ff-investor-full-row">
              Issue Type *
              <select name="category" required defaultValue="uploads">
                <option value="uploads">Document Uploads &amp; Validation</option>
                <option value="dashboard">Dashboard &amp; Portfolio</option>
                <option value="fundability">Fundability &amp; Scoring</option>
                <option value="ai_agent">AI Agents &amp; Insights</option>
                <option value="account">Account &amp; Privacy</option>
                <option value="other">Other Question</option>
              </select>
            </label>
            <label className="ff-investor-full-row">
              Subject *
              <input name="subject" required minLength="3" maxLength="160" placeholder="Enter a short subject" />
            </label>
            <label className="ff-investor-full-row">
              Description *
              <textarea
                name="description"
                rows="5"
                minLength="10"
                maxLength="4000"
                required
                placeholder="Describe your issue or question in detail..."
              />
            </label>
            <button className="button ff-investor-green-btn ff-investor-full-row" disabled={busy}>
              {busy ? "Submitting…" : "Submit Ticket"}
            </button>
          </form>
        </InvestorCard>

        <div className="ff-investor-support-right">
          <InvestorCard
            title="My Support Tickets"
            icon="layers"
            action={
              <div className="ff-investor-seg-pills">
                {["All", "Open", "In Progress", "Resolved"].map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={ticketFilter === item ? "is-active" : ""}
                    onClick={() => setTicketFilter(item)}
                  >
                    {item} ({counts[item]})
                  </button>
                ))}
              </div>
            }
          >
            <div id="my-tickets">
              {loading ? (
                <LoadingInline />
              ) : visibleTickets.length > 0 ? (
                <div className="ff-investor-ticket-list">
                  {visibleTickets.map((ticket) => (
                    <article className="ff-investor-ticket-item" key={ticket.id}>
                      <div className="ff-investor-ticket-row">
                        <span className="ff-investor-ticket-id">#{ticket.id.slice(0, 8)}</span>
                        <div className="ff-investor-ticket-copy">
                          <strong>{ticket.subject}</strong>
                          <small>
                            {ticket.category} · Created {new Date(ticket.created_at).toLocaleDateString()}
                          </small>
                        </div>
                        <span className="ff-investor-status-pill">{ticket.status}</span>
                        <button
                          type="button"
                          className="ff-investor-inline-button"
                          onClick={() => openTicket(ticket.id)}
                        >
                          {selectedTicket?.id === ticket.id ? "Hide" : "View & reply"}
                        </button>
                      </div>
                      {selectedTicket?.id === ticket.id && (
                        <div className="ff-investor-ticket-thread">
                          <p className="ff-investor-ticket-desc">{ticket.description}</p>
                          {(selectedTicket.events || []).length === 0 ? (
                            <p className="muted">No replies yet.</p>
                          ) : (
                            selectedTicket.events.map((ev) => (
                              <p key={ev.id} className="ff-investor-ticket-reply">
                                <strong>{ev.actor_role || ev.event_type}:</strong>{" "}
                                {ev.body || `${ev.previous_status} → ${ev.new_status}`}
                              </p>
                            ))
                          )}
                          <form onSubmit={(e) => sendReply(e, ticket.id)} className="ff-investor-chat-form">
                            <input
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                              placeholder="Write a reply…"
                              minLength="2"
                              maxLength="4000"
                              required
                            />
                            <button type="submit" className="button ff-investor-green-btn button-small" disabled={replyBusy}>
                              {replyBusy ? "Sending…" : "Reply"}
                            </button>
                          </form>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              ) : (
                <InvestorEmpty>
                  {allTickets.length ? `No ${ticketFilter.toLowerCase()} tickets.` : "No support tickets submitted from this account yet."}
                </InvestorEmpty>
              )}
            </div>
          </InvestorCard>

          <InvestorCard title="Frequently Asked Questions" icon="help">
            <div id="support-faq" className="ff-investor-faq-list">
              {supportTopics.map((topic) => (
                <details key={topic.title} className="ff-investor-faq-item">
                  <summary>{topic.title}</summary>
                  <p>{topic.detail}</p>
                </details>
              ))}
            </div>
          </InvestorCard>
        </div>
      </section>
    </main>
  );
}
