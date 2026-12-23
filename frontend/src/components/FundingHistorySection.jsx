import { useEffect, useState } from "react";
import { jsonRequest, request } from "../api/client.js";
import ErrorBanner from "./ErrorBanner.jsx";

export default function FundingHistorySection({ hasStartup }) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadEvents() {
    setError("");
    try {
      const data = await request("/founders/me/funding-events");
      setEvents(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (hasStartup) loadEvents();
    else setLoading(false);
  }, [hasStartup]);

  async function handleAdd(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const rawAmt = Number(form.get("amount") || 0);
    const unit = String(form.get("unit") || "INR_CRORE");
    const mult = unit === "INR_CRORE" ? 1e7 : unit === "INR_LAKH" ? 1e5 : 1;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await request("/founders/me/funding-events", jsonRequest("POST", {
        announced_at: `${form.get("announced_at")}T00:00:00Z`,
        instrument: String(form.get("instrument") || "priced_equity"),
        amount: rawAmt > 0 ? rawAmt * mult : null,
        currency: "INR",
        source: String(form.get("source") || "founder_reported").trim() || "founder_reported",
      }));
      e.currentTarget.reset();
      setNotice("Funding round saved (marked unverified / self-reported).");
      await loadEvents();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id) {
    setSaving(true);
    setError("");
    try {
      await request(`/founders/me/funding-events/${id}`, { method: "DELETE" });
      await loadEvents();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!hasStartup) return null;

  return (
    <section className="ff-founder-card ff-company-edit-card" style={{ marginTop: "16px" }}>
      <div className="ff-card-heading">
        <h2>Funding history</h2>
        <p>Used as dated, self-reported history for the funding-probability feature builder.</p>
      </div>
      {error && <ErrorBanner message={error} />}
      {notice && <p role="status" className="inline-notice">{notice}</p>}
      <form className="ff-founder-form-grid" onSubmit={handleAdd}>
        <label>Round date <input name="announced_at" type="date" required /></label>
        <label>Stage / instrument
          <select name="instrument" defaultValue="seed">
            <option value="pre_seed">Pre-Seed</option>
            <option value="seed">Seed</option>
            <option value="series_a">Series A</option>
            <option value="series_b">Series B</option>
            <option value="priced_equity">Priced Equity</option>
          </select>
        </label>
        <label>Amount <input name="amount" type="number" min="0" step="0.01" placeholder="e.g. 2.5" /></label>
        <label>Unit
          <select name="unit" defaultValue="INR_CRORE">
            <option value="INR_CRORE">INR Crore</option>
            <option value="INR_LAKH">INR Lakh</option>
            <option value="INR">INR (Exact ₹)</option>
          </select>
        </label>
        <label className="full-row">Investors / source <input name="source" maxLength="512" placeholder="e.g. Angel syndicate, founder_reported" /></label>
        <button className="button button-small" disabled={saving}>{saving ? "Saving…" : "Add funding round"}</button>
      </form>
      {loading ? (
        <p className="ff-form-note">Loading funding history…</p>
      ) : !events.length ? (
        <p className="ff-form-note">No funding rounds recorded yet.</p>
      ) : (
        <div className="ff-doc-table-wrap" style={{ marginTop: "12px" }}>
          <table className="ff-doc-table">
            <thead><tr><th>Date</th><th>Stage</th><th>Amount (INR)</th><th>Source</th><th>Action</th></tr></thead>
            <tbody>
              {events.map((ev) => (
                <tr key={ev.id}>
                  <td>{String(ev.announced_at || "").slice(0, 10)}</td>
                  <td>{ev.instrument}</td>
                  <td>{ev.amount != null ? `₹${Number(ev.amount).toLocaleString("en-IN")}` : "—"}</td>
                  <td>{ev.source} ({ev.verification_status})</td>
                  <td>
                    <button type="button" className="button button-outline button-small" disabled={saving} onClick={() => handleDelete(ev.id)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
