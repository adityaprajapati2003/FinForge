import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FounderIcon from "../../components/FounderIcons.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";

const readinessItems = [
  ["team_execution", "Team & Execution", (e) => Boolean(e.incorporation_document || e.cap_table)],
  ["traction_growth", "Traction & Growth", (e) => Boolean(e.revenue_evidence || e.customer_evidence)],
  ["market_opportunity", "Market Opportunity", (e, s) => Boolean(s?.thesis || s?.subsector)],
  ["financial_health", "Financial Health", (e) => Boolean(e.financial_statements)],
  ["risk_compliance", "Risk & Compliance", (e) => Boolean(e.compliance_status)],
];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fiscalLabel(row) {
  if (row.fiscal_year) return String(row.fiscal_year).toUpperCase().replace(/^FY(\d{2})$/, "FY$1");
  const [year, month] = row.period.slice(0, 7).split("-").map(Number);
  const endYear = month >= 4 ? year + 1 : year;
  return `FY${String(endYear).slice(-2)}`;
}

function formatValue(value, unit = "as reported") {
  if (!Number.isFinite(Number(value))) return "Data not available";
  const number = Number(value);
  return unit === "INR"
    ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(number)
    : new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(number);
}

function parseMonth(period) {
  const [year, month] = period.slice(0, 7).split("-").map(Number);
  return { year, month, label: months[month - 1] || period };
}

function DataUnavailable({ children, to }) {
  return <div className="ff-data-unavailable"><span>{children}</span>{to && <Link to={to}>Add data <FounderIcon name="arrow" size={15}/></Link>}</div>;
}

function MetricCard({ icon, value, label, detail }) {
  return <article className="ff-kpi-card"><span className="ff-kpi-icon"><FounderIcon name={icon} size={25}/></span><div><strong>{value}</strong><small>{label}</small>{detail && <em>{detail}</em>}</div></article>;
}

function ChartCard({ title, icon, children, className = "", description }) {
  return <section className={`ff-founder-card ff-chart-card ${className}`}>
    <div className="ff-card-heading"><h2><FounderIcon name={icon} size={24}/>{title}</h2><span className="ff-info-tip" tabIndex="0" title={description || "Values are based on the founder-provided account data currently available."} aria-label={description || "Metric information"}><FounderIcon name="info" size={16}/></span></div>
    {children}
  </section>;
}

export default function FounderDashboard() {
  const [profile, setProfile] = useState(null);
  const [companyData, setCompanyData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [financialYear, setFinancialYear] = useState("");
  const [range, setRange] = useState("all");

  useEffect(() => {
    let active = true;
    Promise.allSettled([request("/founders/me/profile"), request("/founders/me/company-data")])
      .then(([founderResult, companyResult]) => {
        if (!active) return;
        if (founderResult.status === "fulfilled") setProfile(founderResult.value);
        if (companyResult.status === "fulfilled") setCompanyData(companyResult.value);
        const errors = [founderResult, companyResult].filter((result) => result.status === "rejected").map((result) => result.reason.message);
        if (errors.length) setError(`Some workspace data is unavailable: ${errors.join(" · ")}`);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const rows = companyData?.sales?.rows || [];
  const years = useMemo(() => [...new Set(rows.map(fiscalLabel))].sort(), [rows]);
  const selectedYear = years.includes(financialYear) ? financialYear : (years.at(-1) || "");
  const selectedRows = useMemo(() => {
    let values = rows.filter((row) => !selectedYear || fiscalLabel(row) === selectedYear);
    if (range === "12m" && values.length) values = values.slice(-12);
    return values.slice().sort((a, b) => a.period.localeCompare(b.period));
  }, [rows, selectedYear, range]);
  const revenueTotal = selectedRows.reduce((sum, row) => sum + Number(row.revenue || 0), 0);
  const revenueUnit = selectedRows[0]?.revenue_unit || "as reported";
  const reportedTotal = (field) => selectedRows.length && selectedRows.every((row) => Number.isFinite(Number(row[field])))
    ? selectedRows.reduce((sum, row) => sum + Number(row[field]), 0)
    : null;
  const grossRevenue = reportedTotal("gross_revenue");
  const netSales = reportedTotal("net_sales");
  const evidence = profile?.startup?.evidence || {};
  const completedReadiness = readinessItems.filter(([, , complete]) => complete(evidence, profile?.startup)).length;
  const completion = profile?.startup ? Math.round((completedReadiness / readinessItems.length) * 100) : null;
  const salesChart = selectedRows.map((row) => ({ ...parseMonth(row.period), revenue: Number(row.revenue), period: row.period }));
  const retentionRows = selectedRows.filter((row) => Number.isFinite(Number(row.retention_rate))).map((row) => ({ ...parseMonth(row.period), retention: Number(row.retention_rate), period: row.period }));
  const transactionRows = selectedRows.map((row) => row.transactions).filter((value) => Number.isFinite(Number(value)));
  const customerRows = selectedRows.map((row) => row.active_customers_end).filter((value) => Number.isFinite(Number(value)));
  const retention = retentionRows.at(-1)?.retention;
  const averageTransactions = transactionRows.length ? transactionRows.reduce((sum, value) => sum + Number(value), 0) / transactionRows.length : null;
  const customerCount = customerRows.at(-1);
  const startup = profile?.startup;

  if (loading) return <main className="ff-founder-dashboard"><LoadingInline /></main>;
  return <main className="ff-founder-dashboard">
    <header className="ff-dashboard-heading">
      <p className="ff-page-eyebrow">FOUNDER WORKSPACE</p>
      <h1>Your business, with clearer context.</h1>
      <p>Track growth, financial performance, and fundraising readiness in one place.</p>
    </header>
    {error && <ErrorBanner message={error}/>}

    <section className="ff-company-context" aria-label="Company context and reporting period">
      <div className="ff-company-context-name">
        <i/><div><strong>{startup?.name || "Add your company profile"}</strong><small>{startup ? `${startup.subsector} · ${startup.stage.replaceAll("_", " ")} · ${startup.geography}` : "Company data is private until you choose to share it."}</small></div>
        {startup && <span className="ff-sector-tag">{startup.subsector}</span>}
      </div>
      <div className="ff-period-controls" aria-label="Select fiscal year">
        {years.slice(-3).map((year) => <button className={selectedYear === year ? "is-selected" : ""} key={year} onClick={() => setFinancialYear(year)}>{year}</button>)}
        {!years.length && <span className="ff-period-empty">Period filters appear after sales data is uploaded.</span>}
        <span className="ff-period-divider"/>
        <label className="ff-range-select"><FounderIcon name="calendar" size={18}/><select value={range} onChange={(event) => setRange(event.target.value)} disabled={!rows.length} aria-label="Sales date range"><option value="all">All uploaded periods</option><option value="12m">Latest 12 periods</option></select><FounderIcon name="chevron" size={15}/></label>
      </div>
      {!startup && <Link className="ff-context-action" to="/founder/profile">Add company <FounderIcon name="arrow" size={15}/></Link>}
    </section>

    <section className="ff-dashboard-grid ff-dashboard-grid-top">
      <ChartCard title="Monthly Sales" icon="chart" className="ff-sales-card" description="Founder-uploaded sales CSV. Values and units are shown as reported; periods follow the uploaded data.">
        {selectedRows.length ? <>
          <div className="ff-sales-summary"><div><small>Start</small><strong>{formatValue(selectedRows[0].revenue, revenueUnit)}</strong></div><div><small>Monthly Avg</small><strong>{formatValue(revenueTotal / selectedRows.length, revenueUnit)}</strong></div><div><small>Peak</small><strong>{formatValue(Math.max(...selectedRows.map((row) => Number(row.revenue))), revenueUnit)}</strong></div></div>
          <div className="ff-chart-plot ff-sales-plot"><ResponsiveContainer width="100%" height="100%"><BarChart data={salesChart} margin={{ top: 6, right: 4, left: -23, bottom: 0 }}><CartesianGrid vertical={false} stroke="#e8efeb" strokeDasharray="3 4"/><XAxis dataKey="label" tick={{ fill: "#46534d", fontSize: 11 }} axisLine={false} tickLine={false}/><YAxis tick={{ fill: "#46534d", fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(value) => revenueUnit === "INR" ? new Intl.NumberFormat("en-IN",{notation:"compact",maximumFractionDigits:1}).format(value) : value}/><Tooltip labelFormatter={(_, payload) => payload?.[0]?.payload?.period || ""} formatter={(value) => [formatValue(value,revenueUnit), "Reported sales"]}/><Bar dataKey="revenue" fill="#18b85b" radius={[4,4,0,0]}/></BarChart></ResponsiveContainer></div>
        </> : <DataUnavailable to="/founder/documents">No sales data for the selected period. Upload a validated sales CSV to populate this chart.</DataUnavailable>}
      </ChartCard>

      <section className="ff-founder-card ff-revenue-card">
        <div className="ff-card-heading"><h2><FounderIcon name="trend" size={24}/>Total Revenue</h2><span className="ff-info-tip" title="This total sums sales reported in your selected uploaded periods; it is not audited financial data."><FounderIcon name="info" size={16}/></span></div>
        <p className="ff-card-subtitle">Selected period · {selectedYear || "No reporting period"}</p>
        {selectedRows.length ? <><strong className="ff-revenue-value">{formatValue(revenueTotal,revenueUnit)}</strong><p className="ff-provenance">Reported sales total · {selectedRows.length} uploaded {selectedRows.length === 1 ? "period" : "periods"}</p></> : <DataUnavailable to="/founder/documents">Revenue metrics unavailable</DataUnavailable>}
        <div className="ff-breakdown-list"><div><span>Gross Revenue</span><strong>{grossRevenue === null ? "Not provided" : formatValue(grossRevenue,revenueUnit)}</strong></div><div><span>Net Sales</span><strong>{netSales === null ? "Not provided" : formatValue(netSales,revenueUnit)}</strong></div><div><span>Profit After Tax</span><strong>Not provided</strong></div></div>
      </section>

      <section className="ff-founder-card ff-readiness-card">
        <div className="ff-card-heading"><h2><FounderIcon name="check" size={24}/>Fundability Matrix</h2><span className="ff-info-tip" title="This matrix shows evidence completeness only. It is not funding probability."><FounderIcon name="info" size={16}/></span></div>
        <div className="ff-readiness-layout">
          <div className="ff-readiness-gauge" style={{ "--readiness": `${completion ?? 0}%` }}><span>{completion === null ? "—" : `${completion}%`}</span><small>Evidence readiness</small></div>
          <ul>{readinessItems.map(([key,label,complete]) => { const done = complete(evidence, startup); return <li key={key}><span className={done ? "is-present" : ""}><FounderIcon name={done ? "check" : "info"} size={14}/></span>{label}</li>; })}</ul>
        </div>
        <p className="ff-provenance">Calculated from saved evidence records · not an ML score</p>
      </section>
    </section>

    <section className="ff-dashboard-grid ff-dashboard-grid-middle">
      <ChartCard title="Customer Retention" icon="trend" className="ff-retention-card" description="Retention rates, if included in the uploaded sales CSV, are shown as reported by the founder.">
        {retentionRows.length ? <><strong className="ff-retention-value">{retention?.toFixed(2)}%</strong><div className="ff-chart-plot ff-retention-plot"><ResponsiveContainer width="100%" height="100%"><AreaChart data={retentionRows} margin={{ top: 5,right: 5,left: -25,bottom: 0 }}><defs><linearGradient id="founderRetentionFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#16b75b" stopOpacity={.3}/><stop offset="100%" stopColor="#16b75b" stopOpacity={0}/></linearGradient></defs><CartesianGrid vertical={false} stroke="#e8efeb" strokeDasharray="3 4"/><XAxis dataKey="label" tick={{ fill:"#46534d",fontSize:10 }} axisLine={false} tickLine={false}/><YAxis domain={[0,100]} tick={{ fill:"#46534d",fontSize:9 }} axisLine={false} tickLine={false}/><Tooltip labelFormatter={(_,payload)=>payload?.[0]?.payload?.period || ""} formatter={(value)=>[`${value}%`,"Retention as reported"]}/><Area dataKey="retention" type="monotone" stroke="#0ca74b" strokeWidth={2.5} fill="url(#founderRetentionFill)"/></AreaChart></ResponsiveContainer></div></> : <DataUnavailable to="/founder/documents">Retention is available when the uploaded sales file includes a retention_rate column.</DataUnavailable>}
      </ChartCard>
      <div className="ff-dashboard-stack">
        <section className="ff-founder-card ff-small-stat-card"><div className="ff-card-heading"><h2><FounderIcon name="chart" size={22}/>Transactions / Month</h2><span className="ff-info-tip" title="From the transactions column in your uploaded sales CSV."><FounderIcon name="info" size={16}/></span></div>{averageTransactions === null ? <DataUnavailable to="/founder/documents">Not included in sales data</DataUnavailable> : <><strong>{Math.round(averageTransactions).toLocaleString("en-IN")}</strong><p>Average across {transactionRows.length} uploaded periods</p></>}</section>
        <section className="ff-founder-card ff-small-stat-card"><div className="ff-card-heading"><h2><FounderIcon name="user" size={22}/>Total Customers Served</h2><span className="ff-info-tip" title="The latest active_customers_end value provided in your sales CSV."><FounderIcon name="info" size={16}/></span></div>{customerCount === undefined ? <DataUnavailable to="/founder/documents">Not included in sales data</DataUnavailable> : <><strong>{Number(customerCount).toLocaleString("en-IN")}</strong><p>Latest reported active customer count</p></>}</section>
      </div>
      <section className="ff-founder-card ff-profit-card">
        <div className="ff-card-heading"><h2><FounderIcon name="layers" size={22}/>Profit &amp; Loss ({selectedYear || "selected period"})</h2><span className="ff-info-tip" title="Profit and loss details require explicit cost and net-profit source data."><FounderIcon name="info" size={16}/></span></div>
        <div className="ff-profit-empty"><div className="ff-profit-empty-icon"><FounderIcon name="chart" size={32}/></div><div><strong>Profit &amp; loss data not available</strong><p>The current sales upload stores reported sales and optional operating metrics. It does not capture operating costs or net profit.</p></div></div>
        <div className="ff-breakdown-list"><div><span>Operating Revenue</span><strong>{selectedRows.length ? formatValue(revenueTotal,revenueUnit) : "Not available"}</strong></div><div><span>Operating Cost</span><strong>Not provided</strong></div><div><span>Net Profit (PAT)</span><strong>Not provided</strong></div><div><span>Profit Margin</span><strong>Not available</strong></div></div>
      </section>
    </section>

    <section className="ff-founder-card ff-testimonials-card">
      <div className="ff-card-heading"><div><h2><FounderIcon name="check" size={23}/>Customer Testimonials</h2><p>Customer statements are not shown without separate display consent and verification.</p></div><Link to="/founder/documents" className="ff-secondary-action">Manage Evidence <FounderIcon name="arrow" size={16}/></Link></div>
      <div className="ff-testimonial-empty"><FounderIcon name="info" size={19}/><span>{companyData?.testimonials?.record_count ? `${companyData.testimonials.record_count} customer statements are stored, but public display consent and testimonial verification are not recorded.` : "No customer statements are available for display."}</span></div>
    </section>
  </main>;
}
