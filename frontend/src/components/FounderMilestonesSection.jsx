import { useEffect, useState } from "react";
import { jsonRequest, request } from "../api/client.js";
import ErrorBanner from "./ErrorBanner.jsx";

export default function FounderMilestonesSection({ hasStartup }) {
  const [milestones, setMilestones] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadMilestones() {
    setError("");
    try {
      const data = await request("/founders/me/milestones");
      setMilestones(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (hasStartup) loadMilestones();
    else setLoading(false);
  }, [hasStartup]);

  async function handleAdd(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const title = String(form.get("title") || "").trim();
    if (title.length < 2) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request("/founders/me/milestones", jsonRequest("POST", {
        title,
        category: String(form.get("category") || "fundraising"),
        description: String(form.get("description") || "").trim(),
        due_date: form.get("due_date") ? `${form.get("due_date")}T00:00:00Z` : null,
        status: String(form.get("status") || "planned"),
        investor_visible: form.get("investor_visible") === "on",
      }));
      e.currentTarget.reset();
      setNotice("Milestone added.");
      await loadMilestones();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusChange(id, status) {
    setBusy(true);
    setError("");
    try {
      await request(`/founders/me/milestones/${id}`, jsonRequest("PATCH", { status }));
      await loadMilestones();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleVisibility(item) {
    setBusy(true);
    setError("");
    try {
      await request(`/founders/me/milestones/${item.id}`, jsonRequest("PATCH", {
        investor_visible: !item.investor_visible,
      }));
      await loadMilestones();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id) {
    setBusy(true);
    setError("");
    try {
      await request(`/founders/me/milestones/${id}`, { method: "DELETE" });
      await loadMilestones();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!hasStartup) return null;

  return (
    <section className="ff-founder-card ff-company-edit-card" style={{ marginTop: "16px" }} aria-label="Startup milestones">
      <div className="ff-card-heading">
        <h2>Startup Milestones</h2>
        <p>Track product, traction, and fundraising milestones. Only items marked investor-visible appear to matched investors.</p>
      </div>
      {error && <ErrorBanner message={error} />}
      {notice && <p role="status" className="inline-notice">{notice}</p>}
      <form className="ff-founder-form-grid" onSubmit={handleAdd}>
        <label>Milestone title <input name="title" maxLength="160" required placeholder="e.g. Reached 10k paying merchants" /></label>
        <label>Category
          <select name="category" defaultValue="fundraising">
            <option value="fundraising">Fundraising</option>
            <option value="product">Product</option>
            <option value="traction">Traction</option>
            <option value="compliance">Compliance</option>
            <option value="team">Team</option>
          </select>
        </label>
        <label>Target / achieved date <input name="due_date" type="date" /></label>
        <label>Status
          <select name="status" defaultValue="planned">
            <option value="planned">Planned</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
          </select>
        </label>
        <label className="full-row">Description <textarea name="description" rows="2" maxLength="2000" placeholder="Optional context or evidence reference" /></label>
        <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <input name="investor_visible" type="checkbox" defaultChecked /> Visible to opted-in investors
        </label>
        <button className="button button-small" disabled={busy}>{busy ? "Saving…" : "Add milestone"}</button>
      </form>
      {loading ? (
        <p className="ff-form-note">Loading milestones…</p>
      ) : !milestones.length ? (
        <p className="ff-form-note">No milestones recorded yet.</p>
      ) : (
        <div className="ff-doc-table-wrap" style={{ marginTop: "12px" }}>
          <table className="ff-doc-table">
            <thead><tr><th>Title</th><th>Category</th><th>Date</th><th>Status</th><th>Visibility</th><th>Action</th></tr></thead>
            <tbody>
              {milestones.map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.title}</strong>{m.description ? <small>{m.description}</small> : null}</td>
                  <td>{m.category}</td>
                  <td>{m.due_date ? String(m.due_date).slice(0, 10) : "—"}</td>
                  <td>
                    <select aria-label={`Status for ${m.title}`} value={m.status} disabled={busy} onChange={(e) => handleStatusChange(m.id, e.target.value)}>
                      <option value="planned">Planned</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                    </select>
                  </td>
                  <td>
                    <button type="button" className="button button-outline button-small" disabled={busy} onClick={() => handleToggleVisibility(m)}>
                      {m.investor_visible ? "Investor-visible" : "Private"}
                    </button>
                  </td>
                  <td>
                    <button type="button" className="button button-outline button-small" disabled={busy} onClick={() => handleDelete(m.id)}>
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
