import { useEffect, useState } from "react";
import { jsonRequest, request } from "../../api/client.js";
import Action from "../../components/Action.jsx";
import ConsentCenter from "../../components/ConsentCenter.jsx";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingPage } from "../../components/LoadingState.jsx";
import DashboardLayout from "../../layouts/DashboardLayout.jsx";

export default function InvestorDashboard() {
  const [preferences, setPreferences] = useState(null);
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedStartup, setSelectedStartup] = useState(null);
  useEffect(() => {
    request("/investors/me/preferences").then(setPreferences).catch((err) => setError(err.message)).finally(() => setLoading(false));
  }, []);
  async function savePreferences(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await request("/investors/me/preferences", jsonRequest("PUT", {
        stages: [form.get("stage")], subsectors: [form.get("subsector")],
        geographies: [form.get("geography")], ticket_min: Number(form.get("ticket_min")),
        ticket_max: Number(form.get("ticket_max")), thesis_terms: form.get("thesis_terms").split(",").map((item) => item.trim()).filter(Boolean),
      }));
      setNotice("Preferences saved. Turn on matching permission above to view eligible startups.");
    } catch (err) {
      setError(err.message);
    }
  }
  async function loadMatches() {
    try {
      const response = await request("/matches");
      setMatches(response.matches || []);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }
  async function viewStartup(startupId) {
    try {
      setSelectedStartup(await request(`/startups/${startupId}`));
    } catch (err) {
      setError(err.message);
    }
  }
  if (loading) return <LoadingPage />;
  return <DashboardLayout eyebrow="INVESTOR WORKSPACE" title="Find startups that fit your thesis." intro="Startups are sorted by how well they match your stage, category, location, and check size—not by investment certainty.">
    {error && <ErrorBanner message={error} />}
    {notice && <p className="inline-notice" role="status">{notice}</p>}
    <ConsentCenter />
    <div className="two-column"><section className="panel"><p className="eyebrow">YOUR THESIS</p><h2>What are you looking for?</h2><form className="form-stack" onSubmit={savePreferences}>
      <label>Stage<select name="stage" defaultValue={preferences?.stages?.[0] || "seed"}><option value="pre_seed">Pre-Seed</option><option value="seed">Seed</option><option value="series_a">Series A</option></select></label>
      <label>FinTech category<input name="subsector" defaultValue={preferences?.subsectors?.[0] || "payments"} required /></label>
      <label>Location<input name="geography" defaultValue={preferences?.geographies?.[0] || "India"} required /></label>
      <div className="form-grid"><label>Min check size (INR cr)<input name="ticket_min" type="number" min="0" step="0.1" defaultValue={preferences?.ticket_min ?? 1} /></label><label>Max check size (INR cr)<input name="ticket_max" type="number" min="0.1" step="0.1" defaultValue={preferences?.ticket_max ?? 5} /></label></div>
      <label>Keywords & themes (comma-separated)<input name="thesis_terms" defaultValue={preferences?.thesis_terms?.join(", ") || "payments, SME lending, embedded finance"} /></label>
      <button className="button">Save preferences</button>
    </form></section><section className="panel"><p className="eyebrow">DEAL FLOW FIT</p><h2>Matching startups</h2><p className="muted">Shows founders who opted into investor discovery.</p><button className="button button-outline" onClick={loadMatches}>Refresh matches</button><div className="matches-list">{matches.map((match) => <article className="match-card" key={match.startup_id}><div><button className="match-name" onClick={() => viewStartup(match.startup_id)}>{match.startup_id}</button><span>{match.compatibility_score}/100 fit</span></div><p>{match.reasons.join(" · ") || "Partial thesis overlap"}</p><small>{match.disclaimer}</small></article>)}{matches.length === 0 && <div className="empty-state">No matching startups shown yet. Update your preferences or check back as new founders join.</div>}</div>{selectedStartup && <div className="selected-startup"><h3>{selectedStartup.name}</h3><p>{selectedStartup.stage} · {selectedStartup.subsector} · {selectedStartup.geography}</p><p>{selectedStartup.thesis}</p></div>}<p className="disclaimer">Thesis fit helps you discover relevant teams—it isn’t a guarantee of deal quality or return.</p></section></div>
    <div className="action-grid"><Action label="Market & trend analytics" text="See sector context and sample views." href="/analytics" /><Action label="Ask a question" text="Straight answers with clear boundaries." href="/assistant" /><Action label="Notifications" text="Check recent account activity." href="/notifications" /></div>
  </DashboardLayout>;
}
