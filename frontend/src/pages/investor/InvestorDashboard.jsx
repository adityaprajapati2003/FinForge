import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import { InvestorCard, InvestorEmpty, InvestorHeading, InvestorMetric, InvestorTabs } from "./InvestorUi.jsx";

const currency = (value) => value == null
  ? "Unavailable"
  : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);

function buildPortfolioTimeline(portfolio) {
  const transactions = Array.isArray(portfolio?.transactions) ? portfolio.transactions : [];
  const valuations = Array.isArray(portfolio?.valuations) ? portfolio.valuations : [];
  const parseDate = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  };
  const periods = new Set();
  [...transactions.map((item) => item.transacted_at), ...valuations.map((item) => item.valued_at)].forEach((value) => {
    const date = parseDate(value);
    if (date) periods.add(`${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`);
  });

  return [...periods].sort().map((period) => {
    const [year, month] = period.split("-").map(Number);
    const through = Date.UTC(year, month, 0, 23, 59, 59, 999);
    let invested = 0;
    let proceeds = 0;
    const capital = new Map();
    const costBasis = new Map();
    for (const item of transactions) {
      const date = parseDate(item.transacted_at);
      const amount = Number(item.amount);
      if (!date || date.getTime() > through || !Number.isFinite(amount)) continue;
      if (["investment", "follow_on"].includes(item.transaction_type)) {
        invested += amount;
        capital.set(item.startup_id, (capital.get(item.startup_id) || 0) + amount);
      } else if (item.transaction_type === "realization") {
        proceeds += amount;
        costBasis.set(item.startup_id, (costBasis.get(item.startup_id) || 0) + Number(item.cost_basis || 0));
      }
    }
    const latest = new Map();
    for (const item of valuations) {
      const date = parseDate(item.valued_at);
      const value = Number(item.value);
      if (!date || date.getTime() > through || !Number.isFinite(value)) continue;
      const previous = latest.get(item.startup_id);
      if (!previous || date.getTime() > previous.date.getTime()) latest.set(item.startup_id, { date, value });
    }
    const active = [...capital.entries()].filter(([startupId, amount]) => amount - (costBasis.get(startupId) || 0) > 0.005);
    const complete = active.length > 0 && active.every(([startupId]) => latest.has(startupId));
    const valuation = complete ? active.reduce((total, [startupId]) => total + latest.get(startupId).value, 0) : null;
    const grossValue = valuation == null ? null : valuation + proceeds;
    return {
      period,
      portfolio_value: valuation,
      returns: grossValue == null || (!invested && !proceeds) ? null : grossValue - invested,
      moic: grossValue == null || !invested ? null : grossValue / invested,
    };
  });
}

export default function InvestorDashboard() {
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dashboardFailed, setDashboardFailed] = useState(false);
  const [timeline, setTimeline] = useState([]);
  const [timelineLoading, setTimelineLoading] = useState(true);
  const [timelineError, setTimelineError] = useState("");
  const [matches, setMatches] = useState([]);
  const [matchesError, setMatchesError] = useState("");
  const [chartTab, setChartTab] = useState("Value");
  const [removing, setRemoving] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setTimelineLoading(true);
    setError("");
    try {
      const [dashboardResult, companyDataResult, analysisResult, portfolioResult, matchesResult] = await Promise.allSettled([
        request("/investors/me/dashboard"),
        request("/investors/me/company-data"),
        request("/investors/me/fundability"),
        request("/investors/me/portfolio"),
        request("/matches"),
      ]);
      if (dashboardResult.status === "rejected") throw dashboardResult.reason;
      setDashboardFailed(false);
      const evidence = companyDataResult.status === "fulfilled" ? companyDataResult.value : null;
      const analysis = analysisResult.status === "fulfilled" ? analysisResult.value : null;
      if (portfolioResult.status === "fulfilled") {
        setTimeline(buildPortfolioTimeline(portfolioResult.value));
        setTimelineError("");
      } else {
        setTimeline([]);
        setTimelineError(portfolioResult.reason.message || "Portfolio history request failed.");
      }
      setTimelineLoading(false);
      if (matchesResult.status === "fulfilled") {
        setMatches(Array.isArray(matchesResult.value?.matches) ? matchesResult.value.matches : []);
        setMatchesError("");
      } else {
        setMatches([]);
        setMatchesError(matchesResult.reason.status === 403
          ? "Active investor matching and startup discovery consent are required to access persisted matches."
          : matchesResult.reason.status === 409
            ? "Add investment preferences before refreshing matches."
            : matchesResult.reason.message || "Persisted matches could not be loaded.");
      }
      setDashboard({ ...dashboardResult.value,
        recent_activity: Array.isArray(dashboardResult.value.recent_activity) ? dashboardResult.value.recent_activity : [],
        company_evidence: evidence ? {
          status: analysis?.analysis_ready ? "available" : evidence.analysis_ready ? "available" : "incomplete",
          company_name: evidence.company_details?.company_name,
          monthly_sales: evidence.sales?.rows || [],
          testimonial_count: analysis?.metrics?.testimonial_count ?? evidence.testimonials?.record_count ?? 0,
          metrics: analysis?.metrics || null,
          reason: analysisResult.status === "rejected" ? analysisResult.reason.message : "No company operating analysis is available yet.",
          analysis_disclaimer: "Uploaded company sales and testimonials are owner-provided, unverified business evidence. They are not investor returns or investment capital.",
        } : { status: "unavailable", reason: companyDataResult.status === "rejected" ? companyDataResult.reason.message : "No investor-owned company evidence is available." },
      });
    } catch (requestError) {
      setDashboardFailed(true);
      setDashboard({ recent_activity: [], activity_status: "unavailable" });
      setError(requestError.message);
    } finally {
      setLoading(false);
      setTimelineLoading(false);
    }
  }, []);

  useEffect(() => { loadDashboard(); }, [loadDashboard]);

  const portfolio = dashboard?.portfolio || {};
  const holdings = Array.isArray(portfolio.holdings) ? portfolio.holdings : [];
  const pipeline = dashboard?.pipeline || [];
  const allocation = Array.isArray(portfolio.allocation) ? portfolio.allocation : [];
  const chartColors = ["#078f52", "#45bd7d", "#9bdcb4", "#b6c8bf", "#e2eee7"];
  const selectedChartField = chartTab === "Value" ? "portfolio_value" : chartTab === "Returns" ? "returns" : "moic";
  const hasSelectedChartData = timeline.some((point) => point[selectedChartField] != null);
  const pipelineStages = Object.entries(pipeline.reduce((counts, item) => {
    counts[item.stage] = (counts[item.stage] || 0) + 1;
    return counts;
  }, {})).map(([stage, deals]) => ({ stage: stage.replaceAll("_", " "), deals }));
  const pipelineCount = pipeline.reduce((sum, item) => sum + Number(item.stage !== "passed"), 0);
  const metrics = [
    { icon: "layers", value: currency(portfolio.total_invested), label: "Total Invested", detail: portfolio.total_invested == null ? "No investment transactions recorded" : "Investor-entered; unverified" },
    { icon: "chart", value: portfolio.active_investments ?? "Unavailable", label: "Active Investments", detail: portfolio.active_investments == null ? "No investment records" : "From recorded holdings" },
    { icon: "handshake", value: pipeline.length ? pipelineCount : "Unavailable", label: "Deals in Pipeline", detail: pipeline.length ? "Persistent deal stages" : "No pipeline records" },
    { icon: "trend", value: portfolio.moic == null ? "Unavailable" : `${Number(portfolio.moic).toFixed(2)}x`, label: "Portfolio Multiple (MOIC)", detail: portfolio.moic == null ? "Requires complete valuations" : "Based on investor-entered values" },
  ];

  async function removeSavedStartup(startupId) {
    setRemoving(startupId);
    setError("");
    try {
      await request(`/investors/me/watchlist/${startupId}`, { method: "DELETE" });
      await loadDashboard();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRemoving("");
    }
  }

  return <main className="ff-investor-page">
    <InvestorHeading eyebrow="INVESTOR WORKSPACE" title="Investor Dashboard" description="Track your portfolio, discover promising startups, and make informed investment decisions."/>
    {error && <ErrorBanner message={error}/>}
    <section className="ff-investor-metric-grid" aria-label="Portfolio overview">
      {metrics.map((item) => <InvestorMetric key={item.label} {...item}/>) }
    </section>
    {portfolio.unverified_valuation_count > 0 && <p className="ff-investor-source-note">Portfolio values include {portfolio.unverified_valuation_count} latest investor-entered valuation(s) that have not been independently verified.</p>}
    <section className="ff-investor-dashboard-grid ff-investor-dashboard-primary">
      <InvestorCard title="Portfolio Performance" icon="trend" className="ff-investor-performance">
        <InvestorTabs items={["Value", "Returns", "MOIC"]} active={chartTab} onChange={setChartTab} label="Portfolio performance metric"/>
        {loading || timelineLoading ? <LoadingInline/> : dashboardFailed ? <InvestorEmpty>Portfolio dashboard data is unavailable: {error}</InvestorEmpty> : timelineError ? <InvestorEmpty>Portfolio history could not be loaded: {timelineError}<button type="button" className="ff-investor-inline-button" onClick={loadDashboard}>Retry</button></InvestorEmpty> : !hasSelectedChartData ? <InvestorEmpty>{timeline.length ? `No complete recorded ${chartTab.toLowerCase()} values are available for this history.` : "No recorded investment or valuation history is available yet."} No values are interpolated for months without data.</InvestorEmpty> : <div className="ff-investor-chart" role="img" aria-label={`Recorded portfolio ${chartTab.toLowerCase()} over time`}><ResponsiveContainer width="100%" height={190}><AreaChart data={timeline} margin={{ top: 8, right: 12, bottom: 2, left: 0 }}><defs><linearGradient id="portfolioValueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#078f52" stopOpacity={0.25}/><stop offset="100%" stopColor="#078f52" stopOpacity={0.02}/></linearGradient></defs><CartesianGrid stroke="#edf1ef" strokeDasharray="3 3"/><XAxis dataKey="period" tick={{ fontSize: 10 }} tickLine={false} axisLine={{ stroke: "#dce6e0" }}/><YAxis width={64} tick={{ fontSize: 10 }} tickFormatter={(value) => chartTab === "MOIC" ? `${Number(value).toFixed(1)}x` : new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(value)} tickLine={false} axisLine={false}/><Tooltip labelFormatter={(period) => `Recorded month: ${period}`} formatter={(value) => [value == null ? "Unavailable" : chartTab === "MOIC" ? `${Number(value).toFixed(2)}x` : currency(value), chartTab]}/><Area type="monotone" dataKey={selectedChartField} stroke="#078f52" strokeWidth={2} fill="url(#portfolioValueFill)" dot={{ r: 3, fill: "#078f52" }} activeDot={{ r: 5 }} connectNulls={false}/></AreaChart></ResponsiveContainer><p className="ff-investor-source-note">Monthly points use recorded transaction and valuation history. Months without records are omitted; no values are interpolated.</p></div>}
      </InvestorCard>
      <InvestorCard title="Portfolio Allocation" icon="chart" className="ff-investor-allocation">
        {loading ? <LoadingInline/> : dashboardFailed ? <InvestorEmpty>Portfolio dashboard data is unavailable: {error}</InvestorEmpty> : allocation.length ? <><div className="ff-investor-chart ff-investor-donut"><ResponsiveContainer width="100%" height={180}><PieChart><Pie data={allocation} dataKey="value" nameKey="sector" innerRadius="52%" outerRadius="78%" paddingAngle={2}>{allocation.map((item, index) => <Cell key={item.sector} fill={chartColors[index % chartColors.length]}/>)}</Pie><Tooltip formatter={(value, name) => [currency(value), name]}/></PieChart></ResponsiveContainer></div><ul className="ff-investor-activity-list">{allocation.map((item, index) => <li key={item.sector}><strong><span className="ff-investor-legend-dot" style={{ backgroundColor: chartColors[index % chartColors.length] }}/> {item.sector}</strong><small>{currency(item.value)}</small><time>{item.percent}%</time></li>)}</ul></> : <InvestorEmpty>Allocation is unavailable until active holdings have recorded valuations.</InvestorEmpty>}
      </InvestorCard>
      <InvestorCard title="AI Insights" icon="spark" className="ff-investor-insights">
        {loading ? <LoadingInline/> : dashboardFailed ? <InvestorEmpty>Dashboard data is unavailable: {error}</InvestorEmpty> : matches.length ? <><p className="ff-investor-source-note">Top {matches.length} of {dashboard.match_count} persisted compatibility result(s). Compatibility is not investment probability.</p><ul className="ff-investor-activity-list">{matches.map((match) => <li key={match.startup_id}><strong>{match.name}</strong><small>{Number(match.compatibility_score).toFixed(1)}% thesis fit · {(match.reasons || []).join(" ") || "No criteria matched."}</small><Link className="ff-investor-text-link" to="/investor/discover">Review</Link></li>)}</ul><Link className="ff-investor-text-link" to="/investor/discover">View all matches →</Link></> : <InvestorEmpty>{matchesError || "No persisted compatibility results are available. Open Discover to refresh results from current preferences and consented public profiles."}<Link to="/investor/discover">Open Discover →</Link></InvestorEmpty>}
      </InvestorCard>
    </section>
    <section className="ff-investor-dashboard-grid ff-investor-dashboard-secondary">
      <InvestorCard title="Deal Pipeline" icon="filter">
        {loading ? <LoadingInline/> : dashboardFailed ? <InvestorEmpty>Dashboard data is unavailable: {error}</InvestorEmpty> : pipeline.length ? <div className="ff-investor-chart ff-investor-pipeline-chart" role="img" aria-label="Deal counts by pipeline stage"><ResponsiveContainer width="100%" height={190}><BarChart data={pipelineStages} margin={{ top: 8, right: 8, bottom: 20, left: -18 }}><CartesianGrid stroke="#edf1ef" strokeDasharray="3 3" vertical={false}/><XAxis dataKey="stage" angle={-25} textAnchor="end" interval={0} tick={{ fontSize: 9 }} tickLine={false} axisLine={{ stroke: "#dce6e0" }}/><YAxis allowDecimals={false} width={36} tick={{ fontSize: 10 }} tickLine={false} axisLine={false}/><Tooltip formatter={(value) => [value, "Deals"]}/><Bar dataKey="deals" name="Deals" fill="#078f52" radius={[5, 5, 0, 0]}/></BarChart></ResponsiveContainer><p className="ff-investor-source-note">Counts reflect persisted pipeline stages, including passed deals.</p></div> : <InvestorEmpty>No pipeline records are available yet.</InvestorEmpty>}
        <Link className="ff-investor-text-link" to="/investor/discover">Discover eligible startups →</Link>
      </InvestorCard>
      <InvestorCard title="Key Metrics" icon="chart">{loading ? <LoadingInline/> : dashboardFailed ? <InvestorEmpty>Dashboard data is unavailable: {error}</InvestorEmpty> : <dl className="ff-investor-metrics-list">{[["IRR (Annualized)", portfolio.irr == null ? "Unavailable" : `${(portfolio.irr * 100).toFixed(2)}%`], ["Realized Returns", currency(portfolio.realized_returns)], ["Unrealized Returns", currency(portfolio.unrealized_returns)], ["Portfolio Valuation", currency(portfolio.current_valuation)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}</InvestorCard>
      <InvestorCard title="Watchlist" icon="file">
        {loading ? <LoadingInline/> : dashboardFailed ? <InvestorEmpty>Dashboard data is unavailable: {error}</InvestorEmpty> : dashboard?.watchlist?.length ? <ul className="ff-investor-activity-list">{dashboard.watchlist.slice(0, 4).map((item) => <li key={item.id}><strong>{item.startup_name}</strong><small>{item.subsector} · {item.stage}</small><button className="ff-investor-inline-button" type="button" disabled={removing === item.startup_id} onClick={() => removeSavedStartup(item.startup_id)}>{removing === item.startup_id ? "Removing…" : "Remove"}</button></li>)}</ul> : <InvestorEmpty>No startups are saved to your watchlist yet.</InvestorEmpty>}
        <Link className="ff-investor-text-link" to="/investor/discover">Browse startups →</Link>
      </InvestorCard>
      <InvestorCard title="Recent Activity" icon="calendar">
        {loading ? <LoadingInline/> : dashboard?.recent_activity?.length ? <ul className="ff-investor-activity-list">{dashboard.recent_activity.slice(0, 5).map((item) => <li key={`${item.activity_type}-${item.id}`}><strong>{item.title}</strong><small>{item.body}</small><time>{new Date(item.created_at).toLocaleDateString()}</time></li>)}</ul> : <InvestorEmpty>{dashboard?.activity_status === "unavailable" ? <>Activity could not be loaded. <button type="button" className="ff-investor-inline-button" onClick={loadDashboard}>Retry</button> to check the account activity feed.</> : "No investor activity has been recorded yet."}</InvestorEmpty>}
      </InvestorCard>
    </section>
    <InvestorCard title="Top Portfolio Companies" icon="layers">
      {loading ? <LoadingInline/> : dashboardFailed ? <InvestorEmpty>Dashboard data is unavailable: {error}</InvestorEmpty> : holdings.length ? <ul className="ff-investor-activity-list">{holdings.map((item) => <li key={item.startup_id}><strong>{item.startup_name}</strong><small>{item.subsector || "Sector unavailable"} · {item.stage || "Stage unavailable"}</small><time>{currency(item.current_valuation)}</time></li>)}</ul> : <InvestorEmpty>No holdings are associated with recorded investment transactions. Sales uploads are company operating evidence and are not portfolio returns.</InvestorEmpty>}
    </InvestorCard>
    {dashboard?.company_evidence?.status !== "empty" && <InvestorCard title="Company Operating Evidence" icon="chart" className="ff-investor-operating-evidence"><p>{dashboard?.company_evidence?.company_name || "Uploaded company evidence"} · {dashboard?.company_evidence?.status || "Unavailable"}</p>{dashboard?.company_evidence?.monthly_sales?.length ? <><strong>{currency(dashboard.company_evidence.metrics?.reported_sales_total)} reported sales across {dashboard.company_evidence.monthly_sales.length} periods</strong><p className="ff-investor-source-note">{dashboard.company_evidence.analysis_disclaimer}</p></> : <InvestorEmpty>{dashboard?.company_evidence?.reason || "No monthly sales data is available."}</InvestorEmpty>}{dashboard?.company_evidence?.testimonial_count > 0 && <p>{dashboard.company_evidence.testimonial_count} customer statement(s), unverified and private to this account.</p>}<Link to="/investor/fundability">Open company evidence analysis →</Link></InvestorCard>}
    {dashboard?.portfolio_disclaimer && <p className="ff-investor-source-note">{dashboard.portfolio_disclaimer}</p>}
  </main>;
}
