import { useEffect, useMemo, useRef, useState } from "react";
import { request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import { InvestorCard, InvestorEmpty, InvestorHeading, InvestorMetric, InvestorTabs } from "./InvestorUi.jsx";

const amount = (value) => value == null ? "Raise amount unavailable" : `Seeking ${new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value)}`;

export default function InvestorDiscoverPage() {
  const [matches, setMatches] = useState(null);
  const [discovery, setDiscovery] = useState({ results: [], total: 0, total_pages: 0 });
  const [saved, setSaved] = useState([]);
  const [pipeline, setPipeline] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  const [sector, setSector] = useState("");
  const [sort, setSort] = useState("name");
  const [page, setPage] = useState(1);
  const [view, setView] = useState("Grid");
  const [tab, setTab] = useState("Discover Startups");
  const [selected, setSelected] = useState(null);
  const [detailError, setDetailError] = useState("");
  const [notes, setNotes] = useState([]);
  const [noteDraft, setNoteDraft] = useState("");
  const [editingNote, setEditingNote] = useState("");
  const [notesLoading, setNotesLoading] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);
  const matchesRefreshStarted = useRef(false);

  async function load() {
    setLoading(true); setError("");
    const params = new URLSearchParams({ page: String(page), page_size: "20", q: query.trim(), sort });
    if (stage) params.set("stage", stage);
    if (sector) params.set("subsector", sector);
    const refreshMatches = !matchesRefreshStarted.current;
    matchesRefreshStarted.current = true;
    const [discoveryResult, matchResult, portfolioResult] = await Promise.allSettled([
      request(`/startups/discover?${params}`),
      refreshMatches ? request("/matches/refresh", { method: "POST" }) : request("/matches"),
      request("/investors/me/portfolio"),
    ]);
    if (discoveryResult.status === "fulfilled") setDiscovery(discoveryResult.value);
    else { setDiscovery({ results: [], total: 0, total_pages: 0 }); setError(discoveryResult.reason.message); }
    if (matchResult.status === "fulfilled") setMatches(matchResult.value.matches || []);
    else {
      setMatches([]);
      setMatchesRefreshStarted(false);
      setError((current) => current || `Matching could not be refreshed: ${matchResult.reason.message}`);
    }
    if (portfolioResult.status === "fulfilled") { setSaved(portfolioResult.value.watchlist || []); setPipeline(portfolioResult.value.pipeline || []); }
    else setSaved([]);
    setLoading(false);
  }
  useEffect(() => { const timer = setTimeout(load, 250); return () => clearTimeout(timer); }, [query, stage, sector, sort, page]);

  const sectors = [...new Set((discovery.results || []).map((item) => item.subsector).filter(Boolean))];
  const stages = [...new Set((discovery.results || []).map((item) => item.stage).filter(Boolean))];
  const savedCards = saved.map((item) => ({ id: item.id, startup_id: item.startup_id, name: item.startup_name, subsector: item.subsector, stage: item.stage }));
  const cards = useMemo(() => tab === "Saved Startups" ? savedCards : tab === "My Matches" ? (matches || []) : (discovery.results || []), [tab, saved, matches, discovery]);

  async function loadNotes(id) {
    setNotesLoading(true);
    try { setNotes(await request(`/investors/me/diligence-notes?startup_id=${encodeURIComponent(id)}`)); setDetailError(""); }
    catch (err) { setNotes([]); setDetailError(err.message); }
    finally { setNotesLoading(false); }
  }
  async function showDetails(id) {
    setDetailError(""); setNotes([]); setNoteDraft(""); setEditingNote("");
    try { setSelected(await request(`/startups/${id}`)); await loadNotes(id); }
    catch (err) { setDetailError(err.message); }
  }
  async function saveNote(event) {
    event.preventDefault(); if (!selected) return;
    setNoteSaving(true); setDetailError("");
    try {
      const options = { method: editingNote ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editingNote ? { content: noteDraft } : { startup_id: selected.startup_id, content: noteDraft }) };
      await request(editingNote ? `/investors/me/diligence-notes/${editingNote}` : "/investors/me/diligence-notes", options);
      setNoteDraft(""); setEditingNote(""); await loadNotes(selected.startup_id);
    } catch (err) { setDetailError(err.message); }
    finally { setNoteSaving(false); }
  }
  async function removeNote(noteId) {
    setDetailError("");
    try { await request(`/investors/me/diligence-notes/${noteId}`, { method: "DELETE" }); await loadNotes(selected.startup_id); }
    catch (err) { setDetailError(err.message); }
  }
  async function toggleSaved(startupId) {
    setSaving(startupId); setError("");
    try {
      const exists = saved.some((item) => item.startup_id === startupId);
      await request(`/investors/me/watchlist/${startupId}`, { method: exists ? "DELETE" : "PUT" });
      const result = await request("/investors/me/portfolio"); setSaved(result.watchlist || []);
    } catch (err) { setError(err.message); } finally { setSaving(""); }
  }
  async function setDealStage(startupId, value) {
    setSaving(`pipeline:${startupId}`); setError("");
    try {
      if (!value) await request(`/investors/me/pipeline/${startupId}`, { method: "DELETE" });
      else await request("/investors/me/pipeline", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ startup_id: startupId, stage: value, note: "" }) });
      const result = await request("/investors/me/portfolio"); setPipeline(result.pipeline || []);
    } catch (err) { setError(err.message); } finally { setSaving(""); }
  }

  return <main className="ff-investor-page">
    <InvestorHeading eyebrow="DISCOVERY" title="Discover" accent="Startups" description="Explore startup profiles whose founders have consented to public discovery."/>
    {error && <ErrorBanner message={error}/>}
    <section className="ff-investor-metric-grid"><InvestorMetric icon="layers" value={matches === null ? "—" : matches.length} label="Eligible Matches"/><InvestorMetric icon="chart" value={discovery.total} label="Public Startups"/><InvestorMetric icon="spark" value={matches === null ? "—" : matches.length} label="Thesis Matches"/><InvestorMetric icon="file" value={saved.length} label="In Watchlist"/></section>
    <div className="ff-investor-discover-toolbar">
      <label className="ff-investor-search-input"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Search public startups..." aria-label="Search public startups"/></label>
      <select value={sector} onChange={(event) => { setSector(event.target.value); setPage(1); }} aria-label="Filter by sector"><option value="">All industries</option>{sectors.map((item) => <option key={item}>{item}</option>)}</select>
      <select value={stage} onChange={(event) => { setStage(event.target.value); setPage(1); }} aria-label="Filter by funding stage"><option value="">All stages</option>{stages.map((item) => <option key={item}>{item}</option>)}</select>
      <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort startups"><option value="name">Name</option><option value="raise_asc">Raise: Low to High</option><option value="raise_desc">Raise: High to Low</option></select>
      <div className="ff-investor-view-toggle">{["Grid", "List"].map((item) => <button key={item} type="button" className={view === item ? "is-active" : ""} onClick={() => setView(item)}>{item}</button>)}</div>
    </div>
    <InvestorTabs items={["Discover Startups", "My Matches", "Saved Startups"]} active={tab} onChange={setTab} label="Startup discovery"/>
    {loading ? <LoadingInline/> : cards.length ? <section className={`ff-investor-startup-grid${view === "List" ? " is-list" : ""}`} aria-label={tab}>
      {cards.map((item) => {
        const startupId = item.startup_id;
        const isSaved = saved.some((entry) => entry.startup_id === startupId);
        return <article className="ff-investor-startup-card" key={item.id || startupId}>
          <div className="ff-investor-startup-mark">{item.name?.slice(0, 1) || "S"}</div>
          <div className="ff-investor-startup-title"><div><h2>{item.name}</h2><span>{item.subsector || "Industry not provided"} · {item.geography || item.stage || "Location not provided"}</span></div>{item.compatibility_score != null && <strong className="ff-match-score">{Math.round(item.compatibility_score)}%<small>Thesis fit</small></strong>}</div>
          {tab !== "Saved Startups" && <><p>{item.thesis || "No public company summary has been provided."}</p><div className="ff-investor-startup-meta"><span>{(item.stage || "Stage unavailable").replaceAll("_", " ")}</span><span>{amount(item.raise_amount)}</span></div>{item.match_reasons?.length > 0 && <small className="ff-investor-source-note">{item.match_reasons.join(" ")}</small>}<small className="ff-investor-source-note">Compatibility reflects stated thesis alignment, not investment probability.</small></>}
          <div className="ff-investor-card-actions"><button type="button" className="button button-outline button-small" disabled={saving === startupId} onClick={() => toggleSaved(startupId)}>{saving === startupId ? "Saving…" : isSaved ? "Remove Saved" : "Shortlist"}</button><button type="button" className="button button-small" onClick={() => showDetails(startupId)}>View Details →</button></div>
          {tab !== "Saved Startups" && <label className="ff-investor-pipeline-select">Deal Pipeline<select aria-label={`Pipeline stage for ${item.name}`} value={pipeline.find((deal) => deal.startup_id === startupId)?.stage || ""} disabled={saving === `pipeline:${startupId}`} onChange={(event) => setDealStage(startupId, event.target.value)}><option value="">Add to pipeline…</option><option value="sourced">Sourced</option><option value="under_review">Under Review</option><option value="due_diligence">Due Diligence</option><option value="term_sheet">Term Sheet</option><option value="invested" disabled>Invested (add a transaction)</option><option value="passed">Passed</option></select></label>}
        </article>;
      })}
    </section> : <InvestorCard title={tab === "Saved Startups" ? "Saved Startups" : "No eligible startups"} icon="compass"><InvestorEmpty>{tab === "Saved Startups" ? "No startups are saved to your watchlist yet." : error || "No public startups are available for the selected filters."}<button type="button" className="ff-investor-inline-button" onClick={load}>Retry</button></InvestorEmpty></InvestorCard>}
    {tab === "Discover Startups" && discovery.total_pages > 1 && <nav className="ff-investor-pagination" aria-label="Startup pages"><button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {page} of {discovery.total_pages}</span><button type="button" disabled={page >= discovery.total_pages} onClick={() => setPage((value) => value + 1)}>Next</button></nav>}
    {selected && <div className="ff-investor-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}><section className="ff-investor-detail-modal" role="dialog" aria-modal="true" aria-label="Startup details"><button type="button" className="ff-investor-modal-close" onClick={() => setSelected(null)} aria-label="Close details">×</button><p className="ff-investor-eyebrow">PUBLIC STARTUP PROFILE</p><h2>{selected.name}</h2><p>{selected.thesis || "No public overview supplied."}</p><dl>{[["Stage", selected.stage?.replaceAll("_", " ") || "Not provided"], ["Industry", selected.subsector || "Not provided"], ["Geography", selected.geography || "Not provided"], ["Funding request", amount(selected.raise_amount)]].map(([key, val]) => <div key={key}><dt>{key}</dt><dd>{val}</dd></div>)}</dl><p className="ff-investor-source-note">Only information from the startup’s public profile is shown. Private founder details and documents are not exposed.</p>{detailError && <ErrorBanner message={detailError}/>}<section className="ff-investor-note-panel" aria-label="Private diligence notes"><h3>My Private Diligence Notes</h3><p className="ff-investor-source-note">Only you can read these notes. They are not shared with founders or other investors.</p>{notesLoading ? <LoadingInline/> : notes.length ? notes.map((note) => <article className="ff-investor-note" key={note.id}><p>{note.content}</p><small>Updated {new Date(note.updated_at).toLocaleString()}</small><button type="button" className="ff-investor-inline-button" onClick={() => { setEditingNote(note.id); setNoteDraft(note.content); }}>Edit</button><button type="button" className="ff-investor-inline-button" onClick={() => removeNote(note.id)}>Delete</button></article>) : <p className="ff-investor-source-note">No private notes for this startup yet.</p>}<form onSubmit={saveNote}><label>{editingNote ? "Edit note" : "Add a private note"}<textarea value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} maxLength={5000} required rows={3}/></label><button className="button button-small" disabled={noteSaving || !noteDraft.trim()}>{noteSaving ? "Saving…" : editingNote ? "Save Note" : "Add Note"}</button>{editingNote && <button type="button" className="button button-outline button-small" onClick={() => { setEditingNote(""); setNoteDraft(""); }}>Cancel</button>}</form></section></section></div>}
  </main>;
}
