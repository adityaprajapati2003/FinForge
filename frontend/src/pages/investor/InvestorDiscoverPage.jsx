import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { downloadBlob, jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FounderIcon from "../../components/FounderIcons.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import { InvestorCard, InvestorEmpty, InvestorHeading, InvestorMetric, InvestorTabs } from "./InvestorUi.jsx";

const amount = (value) =>
  value == null
    ? "Unavailable"
    : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);

const STAGE_OPTIONS = [
  ["pre_seed", "Pre-seed"],
  ["seed", "Seed"],
  ["series_a", "Series A"],
  ["series_b", "Series B+"],
];

const DEFAULT_INDUSTRIES = ["FinTech", "HealthTech", "EdTech", "AI / ML", "SaaS"];

export default function InvestorDiscoverPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [matches, setMatches] = useState(null);
  const [discovery, setDiscovery] = useState({ results: [], total: 0, total_pages: 0 });
  const [saved, setSaved] = useState([]);
  const [pipeline, setPipeline] = useState([]);
  const [interests, setInterests] = useState({});
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  const [sector, setSector] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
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
  const [sharedDocs, setSharedDocs] = useState([]);
  const [demoStartups, setDemoStartups] = useState([]);
  const matchesRefreshStarted = useRef(false);

  async function load() {
    setLoading(true);
    setError("");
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
    else {
      setDiscovery({ results: [], total: 0, total_pages: 0 });
      setError(discoveryResult.reason.message);
    }
    if (matchResult.status === "fulfilled") setMatches(matchResult.value.matches || []);
    else {
      setMatches([]);
      matchesRefreshStarted.current = false;
      setError((current) => current || `Matching could not be refreshed: ${matchResult.reason.message}`);
    }
    if (portfolioResult.status === "fulfilled") {
      setSaved(portfolioResult.value.watchlist || []);
      setPipeline(portfolioResult.value.pipeline || []);
    } else {
      setSaved([]);
    }
    request("/investors/me/shared-documents")
      .then((docs) => Array.isArray(docs) && setSharedDocs(docs))
      .catch(() => {});
    request("/demo/workspace")
      .then((demo) => Array.isArray(demo?.startups) && setDemoStartups(demo.startups))
      .catch(() => {});
    setLoading(false);
  }

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [query, stage, sector, sort, page]);

  const sectors = useMemo(
    () => [...new Set([...DEFAULT_INDUSTRIES, ...(discovery.results || []).map((item) => item.subsector).filter(Boolean)])],
    [discovery.results],
  );
  const locations = useMemo(
    () => [...new Set((discovery.results || []).map((item) => item.geography).filter(Boolean))],
    [discovery.results],
  );
  const savedCards = saved.map((item) => ({
    id: item.id,
    startup_id: item.startup_id,
    name: item.startup_name,
    subsector: item.subsector,
    stage: item.stage,
  }));

  const cards = useMemo(() => {
    const base = tab === "Saved Startups" ? savedCards : tab === "My Matches" ? matches || [] : discovery.results || [];
    if (!locationFilter) return base;
    return base.filter((item) => item.geography === locationFilter);
  }, [tab, savedCards, matches, discovery.results, locationFilter]);

  const raisingNowCount = useMemo(
    () => (discovery.results || []).filter((item) => item.raise_amount != null && Number(item.raise_amount) > 0).length,
    [discovery.results],
  );

  async function loadNotes(id) {
    setNotesLoading(true);
    try {
      setNotes(await request(`/investors/me/diligence-notes?startup_id=${encodeURIComponent(id)}`));
      setDetailError("");
    } catch (err) {
      setNotes([]);
      setDetailError(err.message);
    } finally {
      setNotesLoading(false);
    }
  }

  async function loadInterests() {
    try {
      const res = await request("/interests");
      const map = {};
      for (const item of res?.interests || []) {
        map[item.startup_id] = item;
      }
      setInterests(map);
    } catch {
      // Non-blocking if investor_matching consent is not granted
    }
  }

  useEffect(() => {
    loadInterests();
  }, []);

  useEffect(() => {
    const deepStartupId = searchParams.get("startup");
    if (deepStartupId) {
      showDetails(deepStartupId);
    }
  }, [searchParams]);

  async function submitInterest(startupId, startupName, status) {
    setSaving(`${status}:${startupId}`);
    setError("");
    setNotice("");
    try {
      const res = await request("/interests", jsonRequest("POST", { startup_id: startupId, status }));
      setInterests((prev) => ({ ...prev, [startupId]: res }));
      setNotice(
        status === "intro_requested"
          ? `Introduction requested for ${startupName}.`
          : `Interest recorded for ${startupName}.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving("");
    }
  }

  async function showDetails(id) {
    setDetailError("");
    setNotes([]);
    setNoteDraft("");
    setEditingNote("");
    try {
      setSelected(await request(`/startups/${id}`));
      await loadNotes(id);
    } catch (err) {
      setDetailError(err.message);
    }
  }

  async function saveNote(event) {
    event.preventDefault();
    if (!selected) return;
    setNoteSaving(true);
    setDetailError("");
    try {
      const options = {
        method: editingNote ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingNote ? { content: noteDraft } : { startup_id: selected.startup_id, content: noteDraft }),
      };
      await request(editingNote ? `/investors/me/diligence-notes/${editingNote}` : "/investors/me/diligence-notes", options);
      setNoteDraft("");
      setEditingNote("");
      await loadNotes(selected.startup_id);
    } catch (err) {
      setDetailError(err.message);
    } finally {
      setNoteSaving(false);
    }
  }

  async function removeNote(noteId) {
    setDetailError("");
    try {
      await request(`/investors/me/diligence-notes/${noteId}`, { method: "DELETE" });
      await loadNotes(selected.startup_id);
    } catch (err) {
      setDetailError(err.message);
    }
  }

  async function toggleSaved(startupId) {
    setSaving(startupId);
    setError("");
    try {
      const exists = saved.some((item) => item.startup_id === startupId);
      await request(`/investors/me/watchlist/${startupId}`, { method: exists ? "DELETE" : "PUT" });
      const result = await request("/investors/me/portfolio");
      setSaved(result.watchlist || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving("");
    }
  }

  async function setDealStage(startupId, value) {
    setSaving(`pipeline:${startupId}`);
    setError("");
    try {
      if (!value) await request(`/investors/me/pipeline/${startupId}`, { method: "DELETE" });
      else {
        await request("/investors/me/pipeline", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ startup_id: startupId, stage: value, note: "" }),
        });
      }
      const result = await request("/investors/me/portfolio");
      setPipeline(result.pipeline || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving("");
    }
  }

  function resetFilters() {
    setQuery("");
    setStage("");
    setSector("");
    setLocationFilter("");
    setSort("name");
    setPage(1);
  }

  return (
    <main className="ff-investor-page">
      <InvestorHeading
        eyebrow="Investor Dashboard"
        title="Discover"
        accent="Startups"
        description="Find, analyze, and invest in high-potential startups aligned with your thesis."
      />
      {error && <ErrorBanner message={error} />}
      {notice && <p role="status" className="inline-notice">{notice}</p>}

      <section className="ff-investor-metric-grid">
        <InvestorMetric icon="layers" value={discovery.total} label="Total Startups" />
        <InvestorMetric icon="chart" value={raisingNowCount} label="Raising Now" />
        <InvestorMetric icon="spark" value={matches === null ? "—" : matches.length} label="AI Shortlisted" />
        <InvestorMetric icon="file" value={saved.length} label="In Your Watchlist" />
      </section>

      <div className="ff-investor-discover-toolbar">
        <label className="ff-investor-search-input">
          <FounderIcon name="search" size={16} />
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Search startups..."
            aria-label="Search public startups"
          />
        </label>
        <select
          value={sector}
          onChange={(event) => {
            setSector(event.target.value);
            setPage(1);
          }}
          aria-label="Filter by sector"
        >
          <option value="">Industry</option>
          {sectors.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select
          value={stage}
          onChange={(event) => {
            setStage(event.target.value);
            setPage(1);
          }}
          aria-label="Filter by funding stage"
        >
          <option value="">Funding Stage</option>
          {STAGE_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={locationFilter}
          onChange={(event) => setLocationFilter(event.target.value)}
          aria-label="Filter by location"
        >
          <option value="">Location</option>
          {locations.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort startups">
          <option value="name">Sort by: Name</option>
          <option value="raise_asc">Sort by: Raise Low–High</option>
          <option value="raise_desc">Sort by: Raise High–Low</option>
        </select>
        <div className="ff-investor-view-toggle">
          {["Grid", "List"].map((item) => (
            <button key={item} type="button" className={view === item ? "is-active" : ""} onClick={() => setView(item)}>
              {item}
            </button>
          ))}
        </div>
      </div>

      <InvestorTabs
        items={["Discover Startups", "My Matches", "Saved Startups", `Demo Startups (${demoStartups.length})`, `Shared Documents (${sharedDocs.length})`]}
        active={
          tab.startsWith("Shared Documents")
            ? `Shared Documents (${sharedDocs.length})`
            : tab.startsWith("Demo Startups")
              ? `Demo Startups (${demoStartups.length})`
              : tab
        }
        onChange={(next) =>
          setTab(
            next.startsWith("Shared Documents")
              ? "Shared Documents"
              : next.startsWith("Demo Startups")
                ? "Demo Startups"
                : next,
          )
        }
        label="Startup discovery"
      />

      {tab === "Demo Startups" ? (
        <section className="ff-investor-discover-results">
          <p className="inline-notice">
            DEMO / SIMULATED STARTUPS — Isolated from real registered startups, watchlists, and portfolios.{" "}
            <Link to="/data-explorer">Open Data Explorer →</Link>
          </p>
          <section className="ff-investor-startup-grid ff-investor-startup-grid-3" aria-label="Demo startups">
            {demoStartups.map((item) => (
              <article className="ff-investor-startup-card" key={item.external_record_id}>
                <div className="ff-investor-startup-top">
                  <div className="ff-investor-startup-mark">D</div>
                  <div className="ff-investor-startup-title">
                    <h2>{item.name}</h2>
                    <span>{item.geography || "Global"}</span>
                  </div>
                  <strong className="ff-match-score">DEMO<small>Simulated</small></strong>
                </div>
                <p className="ff-investor-startup-desc">{item.thesis}</p>
                <div className="ff-investor-chip-row">
                  {item.sector && <span>{item.sector}</span>}
                  {item.stage && <span>{item.stage.replaceAll("_", " ")}</span>}
                </div>
                <div className="ff-investor-startup-meta">
                  <div>
                    <small>Simulated Raise</small>
                    <strong>{item.currency || "INR"} {Number(item.amount || 0).toLocaleString("en-IN")}</strong>
                  </div>
                  <div>
                    <small>Stage</small>
                    <strong>{(item.stage || "N/A").replaceAll("_", " ")}</strong>
                  </div>
                </div>
              </article>
            ))}
          </section>
        </section>
      ) : tab === "Shared Documents" ? (
        <InvestorCard title="Documents Shared With You" icon="file">
          {sharedDocs.length ? (
            <ul className="ff-investor-activity-list">
              {sharedDocs.map((doc) => (
                <li key={doc.share_id}>
                  <strong>{doc.filename}</strong>
                  <small>
                    {doc.document_type.replaceAll("_", " ")} · Shared by {doc.founder_name || "Founder"}
                  </small>
                  <button
                    type="button"
                    className="ff-investor-inline-button"
                    onClick={() =>
                      downloadBlob(`/investors/me/shared-documents/${doc.share_id}/download`, doc.filename).catch((e) =>
                        setError(e.message),
                      )
                    }
                  >
                    Download
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <InvestorEmpty>No private founder documents have been shared with your account.</InvestorEmpty>
          )}
        </InvestorCard>
      ) : (
        <section className="ff-investor-discover-layout">
          <aside className="ff-investor-filter-sidebar" aria-label="Startup filters">
            <div className="ff-investor-filter-head">
              <strong>Filters</strong>
              <button type="button" className="ff-investor-text-link ff-investor-link-btn" onClick={resetFilters}>
                Reset
              </button>
            </div>
            <div className="ff-investor-filter-group">
              <h4>Funding Stage</h4>
              {STAGE_OPTIONS.map(([value, label]) => {
                const count = (discovery.results || []).filter((item) => item.stage === value).length;
                return (
                  <label key={value} className="ff-investor-filter-check">
                    <input
                      type="checkbox"
                      checked={stage === value}
                      onChange={() => {
                        setStage((prev) => (prev === value ? "" : value));
                        setPage(1);
                      }}
                    />
                    <span>{label}</span>
                    <small>({count})</small>
                  </label>
                );
              })}
            </div>
            <div className="ff-investor-filter-group">
              <h4>Industry</h4>
              {sectors.slice(0, 6).map((item) => {
                const count = (discovery.results || []).filter((entry) => entry.subsector === item).length;
                return (
                  <label key={item} className="ff-investor-filter-check">
                    <input
                      type="checkbox"
                      checked={sector === item}
                      onChange={() => {
                        setSector((prev) => (prev === item ? "" : item));
                        setPage(1);
                      }}
                    />
                    <span>{item}</span>
                    <small>({count})</small>
                  </label>
                );
              })}
            </div>
          </aside>

          <div className="ff-investor-discover-results">
            <p className="ff-investor-results-count">
              Showing {cards.length} of {tab === "Discover Startups" ? discovery.total : cards.length} startups
            </p>
            {loading ? (
              <LoadingInline />
            ) : cards.length ? (
              <section className={`ff-investor-startup-grid ff-investor-startup-grid-3${view === "List" ? " is-list" : ""}`} aria-label={tab}>
                {cards.map((item) => {
                  const startupId = item.startup_id;
                  const isSaved = saved.some((entry) => entry.startup_id === startupId);
                  return (
                    <article className="ff-investor-startup-card" key={item.id || startupId}>
                      <div className="ff-investor-startup-top">
                        <div className="ff-investor-startup-mark">{item.name?.slice(0, 1) || "S"}</div>
                        <div className="ff-investor-startup-title">
                          <h2>{item.name}</h2>
                          <span>{item.geography || "Location not provided"}</span>
                        </div>
                        {item.compatibility_score != null && (
                          <strong className="ff-match-score">
                            {Math.round(item.compatibility_score)}%<small>Thesis fit</small>
                          </strong>
                        )}
                      </div>
                      {tab !== "Saved Startups" && (
                        <>
                          <p className="ff-investor-startup-desc">{item.thesis || "No public company summary has been provided."}</p>
                          <div className="ff-investor-chip-row">
                            {item.subsector && <span>{item.subsector}</span>}
                            {item.stage && <span>{item.stage.replaceAll("_", " ")}</span>}
                          </div>
                          <div className="ff-investor-startup-meta">
                            <div>
                              <small>Raising</small>
                              <strong>{amount(item.raise_amount)}</strong>
                            </div>
                            <div>
                              <small>Stage</small>
                              <strong>{(item.stage || "Unavailable").replaceAll("_", " ")}</strong>
                            </div>
                          </div>
                        </>
                      )}
                      <div className="ff-investor-card-actions">
                        <button
                          type="button"
                          className="button button-outline button-small"
                          disabled={saving === startupId}
                          onClick={() => toggleSaved(startupId)}
                        >
                          {saving === startupId ? "Saving…" : isSaved ? "Shortlisted" : "Shortlist"}
                        </button>
                        <button type="button" className="button button-small ff-investor-green-btn" onClick={() => showDetails(startupId)}>
                          View Details →
                        </button>
                      </div>
                      {!item.is_demo && (
                        <div className="ff-investor-card-actions" style={{ marginTop: "6px", flexWrap: "wrap" }}>
                          {interests[startupId] ? (
                            <>
                              <span className="ff-investor-status-pill" aria-label={`Interest status for ${item.name}`}>
                                {interests[startupId].status.replaceAll("_", " ")}
                              </span>
                              {interests[startupId].conversation_id ? (
                                <Link
                                  className="button button-small ff-investor-green-btn"
                                  to={`/investor/messages?conversation=${encodeURIComponent(interests[startupId].conversation_id)}`}
                                >
                                  Message Founder
                                </Link>
                              ) : ["interested", "intro_requested"].includes(interests[startupId].status) ? (
                                <small className="ff-investor-source-note" style={{ margin: 0 }}>Awaiting founder acceptance</small>
                              ) : null}
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="button button-outline button-small"
                                disabled={saving === `interested:${startupId}`}
                                onClick={() => submitInterest(startupId, item.name, "interested")}
                              >
                                Express interest
                              </button>
                              <button
                                type="button"
                                className="button button-outline button-small"
                                disabled={saving === `intro_requested:${startupId}`}
                                onClick={() => submitInterest(startupId, item.name, "intro_requested")}
                              >
                                Request intro
                              </button>
                            </>
                          )}
                        </div>
                      )}
                      {tab !== "Saved Startups" && (
                        <label className="ff-investor-pipeline-select">
                          Deal Pipeline
                          <select
                            aria-label={`Pipeline stage for ${item.name}`}
                            value={pipeline.find((deal) => deal.startup_id === startupId)?.stage || ""}
                            disabled={saving === `pipeline:${startupId}`}
                            onChange={(event) => setDealStage(startupId, event.target.value)}
                          >
                            <option value="">Add to pipeline…</option>
                            <option value="sourced">Sourced</option>
                            <option value="under_review">Under Review</option>
                            <option value="due_diligence">Due Diligence</option>
                            <option value="term_sheet">Term Sheet</option>
                            <option value="invested" disabled>
                              Invested (add a transaction)
                            </option>
                            <option value="passed">Passed</option>
                          </select>
                        </label>
                      )}
                    </article>
                  );
                })}
              </section>
            ) : (
              <InvestorCard title={tab === "Saved Startups" ? "Saved Startups" : "No eligible startups"} icon="compass">
                <InvestorEmpty>
                  {tab === "Saved Startups"
                    ? "No startups are saved to your watchlist yet."
                    : tab === "My Matches"
                      ? `No matching startups found (${discovery.total} public registered startup(s) exist). Save your Investment Focus in Profile or browse Demo Startups (DEMO) and Data Explorer.`
                      : error || "No public startups are available for the selected filters."}
                  <button type="button" className="ff-investor-inline-button" onClick={load}>
                    Retry
                  </button>
                </InvestorEmpty>
              </InvestorCard>
            )}
            {tab === "Discover Startups" && discovery.total_pages > 1 && (
              <nav className="ff-investor-pagination" aria-label="Startup pages">
                <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
                  Previous
                </button>
                <span>
                  Page {page} of {discovery.total_pages}
                </span>
                <button type="button" disabled={page >= discovery.total_pages} onClick={() => setPage((value) => value + 1)}>
                  Next
                </button>
              </nav>
            )}
          </div>
        </section>
      )}

      {selected && (
        <div
          className="ff-investor-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelected(null);
          }}
        >
          <section className="ff-investor-detail-modal" role="dialog" aria-modal="true" aria-label="Startup details">
            <button
          type="button"
          className="ff-investor-modal-close"
          onClick={() => {
            setSelected(null);
            if (searchParams.has("startup")) {
              const next = new URLSearchParams(searchParams);
              next.delete("startup");
              setSearchParams(next, { replace: true });
            }
          }}
          aria-label="Close details"
        >
              ×
            </button>
            <p className="ff-investor-eyebrow">PUBLIC STARTUP PROFILE</p>
            <h2>{selected.name}</h2>
            <p>{selected.thesis || "No public overview supplied."}</p>
            <dl>
              {[
                ["Stage", selected.stage?.replaceAll("_", " ") || "Not provided"],
                ["Industry", selected.subsector || "Not provided"],
                ["Geography", selected.geography || "Not provided"],
                ["Funding request", amount(selected.raise_amount)],
              ].map(([key, val]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{val}</dd>
                </div>
              ))}
            </dl>
            <p className="ff-investor-source-note">
              Only information from the startup’s public profile is shown. Private founder details and documents are not exposed.
            </p>
            {notice && <p role="status" className="inline-notice">{notice}</p>}
            <div className="ff-investor-card-actions" style={{ marginBottom: "12px", flexWrap: "wrap" }}>
              {interests[selected.startup_id] ? (
                <>
                  <span className="ff-investor-status-pill">
                    Status: {interests[selected.startup_id].status.replaceAll("_", " ")}
                  </span>
                  {interests[selected.startup_id].conversation_id ? (
                    <Link
                      className="button button-small ff-investor-green-btn"
                      to={`/investor/messages?conversation=${encodeURIComponent(interests[selected.startup_id].conversation_id)}`}
                    >
                      Message Founder →
                    </Link>
                  ) : ["interested", "intro_requested"].includes(interests[selected.startup_id].status) ? (
                    <small className="ff-investor-source-note" style={{ margin: 0 }}>
                      Messaging opens once the founder accepts your request.
                    </small>
                  ) : null}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="button button-outline button-small"
                    disabled={saving === `interested:${selected.startup_id}`}
                    onClick={() => submitInterest(selected.startup_id, selected.name, "interested")}
                  >
                    Express interest
                  </button>
                  <button
                    type="button"
                    className="button button-small ff-investor-green-btn"
                    disabled={saving === `intro_requested:${selected.startup_id}`}
                    onClick={() => submitInterest(selected.startup_id, selected.name, "intro_requested")}
                  >
                    Request intro
                  </button>
                </>
              )}
            </div>
            {detailError && <ErrorBanner message={detailError} />}
            <section className="ff-investor-note-panel" aria-label="Private diligence notes">
              <h3>My Private Diligence Notes</h3>
              <p className="ff-investor-source-note">Only you can read these notes. They are not shared with founders or other investors.</p>
              {notesLoading ? (
                <LoadingInline />
              ) : notes.length ? (
                notes.map((note) => (
                  <article className="ff-investor-note" key={note.id}>
                    <p>{note.content}</p>
                    <small>Updated {new Date(note.updated_at).toLocaleString()}</small>
                    <button
                      type="button"
                      className="ff-investor-inline-button"
                      onClick={() => {
                        setEditingNote(note.id);
                        setNoteDraft(note.content);
                      }}
                    >
                      Edit
                    </button>
                    <button type="button" className="ff-investor-inline-button" onClick={() => removeNote(note.id)}>
                      Delete
                    </button>
                  </article>
                ))
              ) : (
                <p className="ff-investor-source-note">No private notes for this startup yet.</p>
              )}
              <form onSubmit={saveNote}>
                <label>
                  {editingNote ? "Edit note" : "Add a private note"}
                  <textarea value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} maxLength={5000} required rows={3} />
                </label>
                <button className="button button-small" disabled={noteSaving || !noteDraft.trim()}>
                  {noteSaving ? "Saving…" : editingNote ? "Save Note" : "Add Note"}
                </button>
                {editingNote && (
                  <button
                    type="button"
                    className="button button-outline button-small"
                    onClick={() => {
                      setEditingNote("");
                      setNoteDraft("");
                    }}
                  >
                    Cancel
                  </button>
                )}
              </form>
            </section>
          </section>
        </div>
      )}
    </main>
  );
}
