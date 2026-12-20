import { useEffect, useState } from "react";
import { jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";

export default function SupportOperatorPage() {
  const [tickets, setTickets] = useState([]);
  const [selected, setSelected] = useState(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadTickets() {
    setLoading(true);
    setError("");
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
      const data = await request(`/support/operator/tickets${qs}`);
      setTickets(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
      setTickets([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTickets();
  }, [statusFilter]);

  async function openTicket(id) {
    setError("");
    try {
      setSelected(await request(`/support/operator/tickets/${id}`));
    } catch (err) {
      setError(err.message);
    }
  }

  async function updateStatus(id, nextStatus) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(`/support/operator/tickets/${id}/status`, jsonRequest("PATCH", { status: nextStatus }));
      await loadTickets();
      await openTicket(id);
      setNotice(`Ticket status updated to ${nextStatus}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendReply(event) {
    event.preventDefault();
    if (!selected || !reply.trim() || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(`/support/operator/tickets/${selected.id}/replies`, jsonRequest("POST", { body: reply.trim() }));
      setReply("");
      await openTicket(selected.id);
      setNotice("Operator reply sent.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="dashboard wrap">
      <p className="eyebrow">SUPPORT OPERATIONS</p>
      <h1>Support Operator Queue</h1>
      <p className="muted">Review user support tickets, update statuses, and post operator replies.</p>
      {error && <ErrorBanner message={error} />}
      {notice && <p className="inline-notice" role="status">{notice}</p>}

      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        {["", "open", "in_progress", "resolved", "closed"].map((st) => (
          <button
            key={st || "all"}
            type="button"
            className={`button button-small ${statusFilter === st ? "" : "button-outline"}`}
            onClick={() => setStatusFilter(st)}
          >
            {st ? st.replaceAll("_", " ") : "All"}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingInline />
      ) : (
        <div className="ff-investor-support-grid">
          <section className="panel">
            <h2>Submitted Tickets ({tickets.length})</h2>
            {tickets.length ? (
              <div className="matches-list">
                {tickets.map((t) => (
                  <article className="match-card" key={t.id}>
                    <strong>{t.subject}</strong>
                    <span>{t.status} · {t.category} · {t.user_id}</span>
                    <small className="muted">{new Date(t.created_at).toLocaleString()}</small>
                    <button type="button" className="button button-outline button-small" onClick={() => openTicket(t.id)}>
                      Inspect
                    </button>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-state">No tickets found for this filter.</div>
            )}
          </section>

          <section className="panel">
            <h2>Ticket Detail &amp; Reply</h2>
            {selected ? (
              <div style={{ display: "grid", gap: 12 }}>
                <strong>{selected.subject}</strong>
                <p>{selected.description}</p>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {["open", "in_progress", "resolved", "closed"].map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`button button-small ${selected.status === st ? "" : "button-outline"}`}
                      disabled={busy}
                      onClick={() => updateStatus(selected.id, st)}
                    >
                      Set {st.replaceAll("_", " ")}
                    </button>
                  ))}
                </div>
                <div>
                  {(selected.events || []).map((ev) => (
                    <p key={ev.id}>
                      <strong>{ev.actor_role || ev.event_type}:</strong> {ev.body || `${ev.previous_status} → ${ev.new_status}`}
                    </p>
                  ))}
                </div>
                <form onSubmit={sendReply} style={{ display: "flex", gap: 8 }}>
                  <input
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder="Write an operator reply..."
                    minLength="2"
                    maxLength="4000"
                    required
                    style={{ flex: 1 }}
                  />
                  <button className="button button-small" disabled={busy}>
                    {busy ? "Sending…" : "Send Reply"}
                  </button>
                </form>
              </div>
            ) : (
              <div className="empty-state">Select a ticket to inspect and reply.</div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
