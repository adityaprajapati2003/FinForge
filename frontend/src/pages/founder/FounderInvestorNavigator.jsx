import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FounderIcon from "../../components/FounderIcons.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";

const perPage = 5;
const disabledTabs = ["My Matches", "Saved Investors", "Outreach", "Interaction History"];

function formatTicket(min, max) {
  if (min == null && max == null) return "Ticket size not provided";
  const fmt = (value) => value == null ? "—" : `₹${Number(value).toLocaleString("en-IN")} Cr`;
  return `${fmt(min)} – ${fmt(max)}`;
}

export default function FounderInvestorNavigator() {
  const [matches, setMatches] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [sector, setSector] = useState("");
  const [stage, setStage] = useState("");
  const [location, setLocation] = useState("");
  const [sort, setSort] = useState("best");
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState(null);

  async function loadMatches(isRefresh = false) {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const result = await request("/founders/me/investor-matches");
      setMatches(result.matches || []);
      setPage(1);
    } catch (requestError) { setError(requestError.message); setMatches(null); }
    finally { setLoading(false); setRefreshing(false); }
  }

  useEffect(() => { loadMatches(); }, []);

  const filterOptions = useMemo(() => {
    const all = matches || [];
    const collect = (key) => [...new Set(all.flatMap((item) => item.preferences?.[key] || []).filter(Boolean))].sort();
    return { sectors: collect("subsectors"), stages: collect("stages"), locations: collect("geographies") };
  }, [matches]);

  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    const list = (matches || []).filter((item) => {
      const prefs = item.preferences || {};
      const search = [item.name,item.organization,...prefs.subsectors,...prefs.stages,...prefs.geographies,...prefs.thesis_terms].filter(Boolean).join(" ").toLowerCase();
      return (!text || search.includes(text))
        && (!sector || (prefs.subsectors || []).includes(sector))
        && (!stage || (prefs.stages || []).includes(stage))
        && (!location || (prefs.geographies || []).includes(location));
    });
    return list.sort((a,b) => sort === "name" ? a.name.localeCompare(b.name) : b.compatibility_score-a.compatibility_score);
  }, [matches,query,sector,stage,location,sort]);
  const totalPages = Math.max(1,Math.ceil(filtered.length/perPage));
  const visible = filtered.slice((page-1)*perPage,page*perPage);
  const fintechCount = (matches || []).filter((item) => (item.preferences?.subsectors || []).some((value) => value.toLowerCase().includes("fintech"))).length;
  const topScore = matches?.length ? `${matches[0].compatibility_score}/100` : "—";

  return <main className="ff-founder-navigator">
    <header className="ff-page-heading"><p className="ff-page-eyebrow">FOUNDER WORKSPACE <span>›</span> INVESTOR NAVIGATOR</p><h1 className="ff-page-title">Investor Navigator</h1><p className="ff-page-subtitle">Discover, analyze, and connect with the right investors for your startup.</p></header>
    {error && <div className="ff-navigator-error"><ErrorBanner message={error}/><p>Investor discovery requires a saved public startup profile and active profile discovery consent. Your matches include only investors who opted in.</p><Link to={error.includes("Create a startup") ? "/founder/profile" : "/founder/settings"} className="button button-outline button-small">{error.includes("Create a startup") ? "Create company profile" : "Review discovery settings"}</Link></div>}

    <section className="ff-navigator-kpis"><article><span><FounderIcon name="user" size={25}/></span><div><strong>{matches?.length ?? "—"}</strong><small>Consented Matches</small></div></article><article><span><FounderIcon name="layers" size={25}/></span><div><strong>{matches ? fintechCount : "—"}</strong><small>FinTech Focus Matches</small></div></article><article><span><FounderIcon name="calendar" size={25}/></span><div><strong>—</strong><small>Investor Activity</small><em>Not available</em></div></article><article><span><FounderIcon name="trend" size={25}/></span><div><strong>{topScore}</strong><small>Top Thesis Fit</small></div></article></section>

    <div className="ff-navigator-layout">
      <div className="ff-navigator-main">
        <nav className="ff-navigator-tabs" aria-label="Investor navigator views"><button className="is-active"><FounderIcon name="search" size={18}/>Discover Investors</button>{disabledTabs.map((tab) => <button key={tab} type="button" disabled title={`${tab} requires additional backend storage and workflow support.`}>{tab}<span>Unavailable</span></button>)}</nav>
        <section className="ff-navigator-filters"><label className="ff-navigator-search"><FounderIcon name="search" size={19}/><input placeholder="Search investor name, firm, or thesis..." value={query} onChange={(event)=>{setQuery(event.target.value);setPage(1);}} aria-label="Search investor matches"/></label><label><span>Sector</span><select value={sector} onChange={(event)=>{setSector(event.target.value);setPage(1);}}><option value="">All sectors</option>{filterOptions.sectors.map((value)=><option key={value}>{value}</option>)}</select></label><label><span>Stage</span><select value={stage} onChange={(event)=>{setStage(event.target.value);setPage(1);}}><option value="">All stages</option>{filterOptions.stages.map((value)=><option key={value}>{value}</option>)}</select></label><label><span>Location</span><select value={location} onChange={(event)=>{setLocation(event.target.value);setPage(1);}}><option value="">All locations</option>{filterOptions.locations.map((value)=><option key={value}>{value}</option>)}</select></label><label><span>Sort</span><select value={sort} onChange={(event)=>setSort(event.target.value)}><option value="best">Best Match</option><option value="name">Name</option></select></label></section>
        <div className="ff-navigator-results-head"><span>{loading ? "Loading consented matches…" : `Showing ${filtered.length ? (page-1)*perPage+1 : 0}–${Math.min(page*perPage,filtered.length)} of ${filtered.length} matches`}</span><button type="button" className="ff-text-action" onClick={()=>{setQuery("");setSector("");setStage("");setLocation("");setSort("best");setPage(1);}}>Reset Filters</button></div>
        {loading ? <LoadingInline/> : visible.length ? <div className="ff-investor-list">{visible.map((item) => <article className="ff-investor-result" key={`${item.rank}-${item.name}`}>
          <div className="ff-investor-mark">{item.name?.trim().charAt(0).toUpperCase() || "I"}</div><div className="ff-investor-details"><div className="ff-investor-title"><h2>{item.name}</h2>{item.organization && <small>{item.organization}</small>}</div><div className="ff-investor-tags">{(item.preferences?.stages || []).map((value)=><span key={`stage-${value}`}>{value.replaceAll("_"," ")}</span>)}</div><div className="ff-investor-data"><span><FounderIcon name="layers" size={15}/>{formatTicket(item.preferences?.ticket_min,item.preferences?.ticket_max)}</span><span><FounderIcon name="building" size={15}/>{(item.preferences?.geographies || []).join(", ") || "Geography not provided"}</span><span><FounderIcon name="compass" size={15}/>{(item.preferences?.subsectors || []).join(", ") || "Sector not provided"}</span></div>{expanded===item.rank && <div className="ff-match-explanation"><strong>Why this profile matched</strong><ul>{item.reasons.map((reason)=><li key={reason}>{reason}</li>)}</ul><small>Compatibility ranks preference overlap only; it does not indicate investment likelihood. Investor contact details remain private.</small></div>}</div>
          <div className="ff-investor-actions"><span className="ff-match-score">{item.compatibility_score}<small>Compatibility</small></span><button type="button" disabled title="Saved investor records are not supported yet."><FounderIcon name="lock" size={17}/>Save</button><button type="button" className="button" onClick={()=>setExpanded((current)=>current===item.rank?null:item.rank)}>{expanded===item.rank?"Hide Details":"View Details"}<FounderIcon name="arrow" size={16}/></button></div>
        </article>)}</div> : <div className="ff-founder-card ff-empty-panel"><FounderIcon name="info" size={25}/><p>{error ? "Investor matching is unavailable until the required consented profile conditions are met." : "No opted-in investor matches are available for the current filters."}</p>{!error && <Link to="/founder/profile" className="ff-secondary-action">Review company profile <FounderIcon name="arrow" size={15}/></Link>}</div>}
        {!loading && filtered.length>perPage && <div className="ff-navigator-pagination"><button disabled={page<=1} onClick={()=>setPage((value)=>value-1)}>‹ Previous</button><span>{page} / {totalPages}</span><button disabled={page>=totalPages} onClick={()=>setPage((value)=>value+1)}>Next ›</button></div>}
      </div>
      <aside className="ff-navigator-rail">
        <section className="ff-founder-card"><div className="ff-card-heading"><h2><FounderIcon name="bot" size={22}/>AI Investor Match</h2></div><p className="ff-navigator-rail-copy">Ranked using only investor preferences and your consented, discoverable company profile.</p>{matches?.length ? <ol className="ff-top-matches">{matches.slice(0,3).map((item,index)=><li key={`${item.rank}-${item.name}`}><span>{index+1}</span><strong>{item.name}</strong><em>{item.compatibility_score}/100</em></li>)}</ol> : <div className="ff-rail-empty">No eligible matches available.</div>}<button type="button" className="ff-refresh-matches" onClick={()=>loadMatches(true)} disabled={refreshing}>{refreshing?"Refreshing…":"Refresh Matches"}<FounderIcon name="arrow" size={16}/></button></section>
        <section className="ff-founder-card"><div className="ff-card-heading"><h2><FounderIcon name="calendar" size={22}/>Recent Activity</h2></div><div className="ff-rail-empty">Investor interaction history is not currently recorded.</div></section>
      </aside>
    </div>
  </main>;
}
