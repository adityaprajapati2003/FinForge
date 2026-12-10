import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import { InvestorCard, InvestorEmpty, InvestorHeading, InvestorTabs } from "./InvestorUi.jsx";

const emptyPreferences = { stages: [], subsectors: [], geographies: [], ticket_min: null, ticket_max: null, thesis_terms: [] };
const money = (value) => value == null ? "Unavailable" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
export default function InvestorProfilePage() {
  const [profile, setProfile] = useState(null);
  const [preferences, setPreferences] = useState(emptyPreferences);
  const [portfolio, setPortfolio] = useState(null);
  const [activity, setActivity] = useState([]);
  const [activityError, setActivityError] = useState("");
  const [dataError, setDataError] = useState("");
  const [draft, setDraft] = useState(null);
  const [active, setActive] = useState("Overview");
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    Promise.allSettled([
      request("/investors/me/profile"),
      request("/investors/me/preferences"),
      request("/investors/me/portfolio"),
      request("/investors/me/dashboard"),
    ]).then(([profileResult, preferencesResult, portfolioResult, dashboardResult]) => {
      if (!active) return;
      const failures = [];
      if (profileResult.status === "fulfilled") {
        setProfile(profileResult.value);
        setDraft({ ...profileResult.value, contact_data: { ...profileResult.value.contact_data } });
      } else failures.push(`Profile: ${profileResult.reason.message}`);
      if (preferencesResult.status === "fulfilled") setPreferences(preferencesResult.value);
      else failures.push(`Preferences: ${preferencesResult.reason.message}`);
      if (portfolioResult.status === "fulfilled") setPortfolio(portfolioResult.value);
      else setDataError(`Portfolio metrics could not be loaded: ${portfolioResult.reason.message}`);
      if (dashboardResult.status === "fulfilled") setActivity(dashboardResult.value.recent_activity || []);
      else setActivityError(`Activity could not be loaded: ${dashboardResult.reason.message}`);
      if (failures.length) setError(failures.join(" "));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  async function saveProfile(event) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try { const updated = await request("/investors/me/profile", jsonRequest("PUT", { display_name: draft.display_name, contact_data: draft.contact_data })); setProfile(updated); setDraft({ ...updated, contact_data: { ...updated.contact_data } }); setEditing(false); setNotice("Investor profile saved."); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function savePreferences(event) {
    event.preventDefault(); const data = new FormData(event.currentTarget); setBusy(true); setError(""); setNotice("");
    try { const updated = await request("/investors/me/preferences", jsonRequest("PUT", { stages: [...data.getAll("stage")].filter(Boolean), subsectors: data.get("subsectors").split(",").map((v) => v.trim()).filter(Boolean), geographies: data.get("geographies").split(",").map((v) => v.trim()).filter(Boolean), ticket_min: data.get("ticket_min") ? Number(data.get("ticket_min")) : null, ticket_max: data.get("ticket_max") ? Number(data.get("ticket_max")) : null, thesis_terms: data.get("thesis_terms").split(",").map((v) => v.trim()).filter(Boolean) })); setPreferences(updated); setNotice("Investment thesis preferences saved."); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  function update(field, value) { setDraft((current) => ({ ...current, [field]: value })); }
  function updateContact(field, value) { setDraft((current) => ({ ...current, contact_data: { ...current.contact_data, [field]: value } })); }
  const name = profile?.display_name || "Investor";
  const summary = portfolio?.summary || {};
  if (loading) return <main className="ff-investor-page"><LoadingInline/></main>;
  return <main className="ff-investor-page">
    <InvestorHeading eyebrow="PROFILE" title="Investor Profile" description="Manage your investor identity, investment focus, and preferences."/>
    {error && <ErrorBanner message={error} />}{dataError && <ErrorBanner message={dataError} />}{notice && <p className="inline-notice" role="status">{notice}</p>}
    <section className="ff-investor-profile-summary"><div className="ff-investor-profile-avatar" aria-hidden="true">{name.trim().slice(0,1).toUpperCase()}</div><div className="ff-investor-profile-copy"><h2>{name}</h2><p>{profile?.contact_data?.investor_type || "Investor type not provided"} · {profile?.contact_data?.investment_focus || "Investment focus not provided"}</p><div className="ff-investor-profile-meta"><span>{profile?.contact_data?.location || "Location not provided"}</span><span>{profile?.email}</span></div><p>{profile?.contact_data?.bio || "Add a short biography to help founders understand your investment focus."}</p><small className="ff-investor-source-note">Verification status unavailable. No verification badge is shown.</small></div><div className="ff-investor-profile-actions"><button type="button" className="button button-outline" onClick={() => setEditing((value) => !value)}>{editing ? "Cancel editing" : "Edit Profile"}</button><Link className="button" to="/investor/portfolio">View Portfolio</Link></div></section>
    <InvestorTabs items={["Overview", "Investment Focus", "Portfolio", "Team", "Activity"]} active={active} onChange={setActive} label="Investor profile sections"/>
    <div className="ff-investor-profile-grid">
      {(active === "Overview" || active === "Team" || active === "Activity") && <InvestorCard title={active === "Overview" ? "About Me" : active} icon="user">{active === "Overview" ? <><p>{profile?.contact_data?.bio || "Biography not provided."}</p><div className="ff-investor-chip-row">{preferences.subsectors.map((item) => <span key={item}>{item}</span>)}</div></> : active === "Team" ? <InvestorEmpty>Team and associate profiles are not supported by the current investor profile service.</InvestorEmpty> : activityError ? <InvestorEmpty>{activityError}</InvestorEmpty> : activity.length ? <ul className="ff-investor-activity-list">{activity.slice(0, 10).map((item) => <li key={item.id}><strong>{item.title}</strong><small>{item.body}</small><time>{new Date(item.created_at).toLocaleDateString()}</time></li>)}</ul> : <InvestorEmpty>No investor activity has been recorded yet.</InvestorEmpty>}</InvestorCard>}
      {(active === "Overview" || active === "Investment Focus") && <InvestorCard title="Investment Thesis" icon="layers"><dl className="ff-investor-metrics-list"><div><dt>Preferred Stages</dt><dd>{preferences.stages.length ? preferences.stages.join(", ") : "Not set"}</dd></div><div><dt>Ticket Size</dt><dd>{preferences.ticket_min == null && preferences.ticket_max == null ? "Not set" : `₹${preferences.ticket_min ?? 0}–₹${preferences.ticket_max ?? "—"}`}</dd></div><div><dt>Geography</dt><dd>{preferences.geographies.join(", ") || "Not set"}</dd></div><div><dt>Investment Style</dt><dd>{profile?.contact_data?.investment_style || "Not provided"}</dd></div></dl></InvestorCard>}
      {(active === "Overview" || active === "Portfolio") && <InvestorCard title="Key Stats" icon="chart"><div className="ff-investor-profile-stat-grid">{[["Total Invested", money(summary.total_invested)], ["Active Investments", summary.active_investments ?? "Unavailable"], ["MOIC", summary.moic == null ? "Unavailable" : `${Number(summary.moic).toFixed(2)}x`]].map(([label, value]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div><p className="ff-investor-source-note">Values reflect this investor account's persisted transactions and valuations only.</p></InvestorCard>}
      {(active === "Overview" || active === "Portfolio") && <InvestorCard title="Recent Investments" icon="layers">{portfolio?.transactions?.length ? <ul className="ff-investor-activity-list">{portfolio.transactions.filter((item) => item.transaction_type !== "realization").slice(0, 4).map((item) => <li key={item.id}><strong>{item.startup_name}</strong><small>{item.transaction_type.replaceAll("_", " ")} · {new Date(item.transacted_at).toLocaleDateString()} · {item.verification_status}</small><time>{money(item.amount)}</time></li>)}</ul> : <InvestorEmpty>{dataError || "No investment transactions have been recorded."}</InvestorEmpty>}<Link className="ff-investor-text-link" to="/investor/portfolio">Open Portfolio →</Link></InvestorCard>}
    </div>
    {editing && <InvestorCard title="Edit Investor Details" icon="user"><form className="ff-investor-edit-form" onSubmit={saveProfile}><label>Full Name<input value={draft?.display_name || ""} onChange={(e) => update("display_name", e.target.value)} required maxLength="120"/></label><label>Email Address<input type="email" value={profile?.email || ""} readOnly/><small>Email editing requires a verification service, which is unavailable.</small></label><label>Investor Type<input value={draft?.contact_data?.investor_type || ""} onChange={(e) => updateContact("investor_type", e.target.value)} placeholder="e.g. Angel investor"/></label><label>Location<input value={draft?.contact_data?.location || ""} onChange={(e) => updateContact("location", e.target.value)} placeholder="City, country"/></label><label>Investment Focus<input value={draft?.contact_data?.investment_focus || ""} onChange={(e) => updateContact("investment_focus", e.target.value)} placeholder="FinTech, SaaS..."/></label><label>Phone Number<input type="tel" value={draft?.contact_data?.phone || ""} onChange={(e) => updateContact("phone", e.target.value)}/></label><label className="ff-investor-full-row">Biography<textarea rows="4" maxLength="2000" value={draft?.contact_data?.bio || ""} onChange={(e) => updateContact("bio", e.target.value)}/></label><div className="ff-investor-full-row ff-investor-form-actions"><button type="button" className="button button-outline" onClick={() => { setDraft({ ...profile, contact_data: { ...profile.contact_data } }); setEditing(false); }}>Discard Changes</button><button className="button" disabled={busy}>{busy ? "Saving…" : "Save Profile"}</button></div></form></InvestorCard>}
    {(active === "Overview" || active === "Investment Focus") && <InvestorCard title="Investment Interests" icon="spark"><form className="ff-investor-edit-form" onSubmit={savePreferences}><label>Preferred Funding Stages<select name="stage" multiple defaultValue={preferences.stages}><option value="pre_seed">Pre-Seed</option><option value="seed">Seed</option><option value="series_a">Series A</option><option value="series_b">Series B</option></select></label><label>Investment Sectors<input name="subsectors" defaultValue={preferences.subsectors.join(", ")} placeholder="FinTech, SaaS"/></label><label>Geography Preferences<input name="geographies" defaultValue={preferences.geographies.join(", ")} placeholder="India, APAC"/></label><label>Investment Style<input defaultValue={profile?.contact_data?.investment_style || ""} placeholder="Lead, co-invest, follow" readOnly/><small>Edit investment style in Edit Profile.</small></label><label>Minimum Ticket (INR)<input name="ticket_min" type="number" min="0" step="1" defaultValue={preferences.ticket_min ?? ""}/></label><label>Maximum Ticket (INR)<input name="ticket_max" type="number" min="0" step="1" defaultValue={preferences.ticket_max ?? ""}/></label><label className="ff-investor-full-row">Thesis Keywords<input name="thesis_terms" defaultValue={preferences.thesis_terms.join(", ")} placeholder="payments, lending, risk analytics"/></label><button className="button ff-investor-full-row" disabled={busy}>{busy ? "Saving…" : "Save Investment Focus"}</button></form><p className="ff-investor-source-note">Matching uses stated preferences and only startups with public profiles and active discovery consent. Fit is not investment likelihood.</p></InvestorCard>}
  </main>;
}
