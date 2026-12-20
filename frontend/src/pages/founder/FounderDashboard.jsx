import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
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
export const isReportedNumber = (value) => value !== undefined && value !== null && value !== "" && Number.isFinite(Number(value));

export function fiscalLabel(row) {
  if (row.fiscal_year) return String(row.fiscal_year).toUpperCase().replace(/^FY(\d{2})$/, "FY$1");
  const [year, month] = String(row.period || "").slice(0, 7).split("-").map(Number);
  if (!year || !month) return "FY";
  const endYear = month >= 4 ? year + 1 : year;
  return `FY${String(endYear).slice(-2)}`;
}

export function formatValue(value, unit = "as reported") {
  if (!isReportedNumber(value)) return "Data not available";
  const number = Number(value);
  return unit === "INR"
    ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(number)
    : new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(number);
}

export function formatCompactCurrency(value, unit = "as reported") {
  if (!isReportedNumber(value)) return "Unavailable";
  const number = Number(value);
  if (unit !== "INR") {
    if (unit === "INR_CRORE") return `₹${number.toFixed(2)} Cr`;
    if (unit === "INR_LAKH") return `₹${number.toFixed(2)} L`;
    if (unit === "INR_THOUSAND") return `₹${number.toFixed(1)}K`;
    return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(number);
  }
  const abs = Math.abs(number);
  const sign = number < 0 ? "-" : "";
  if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
  if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1)}K`;
  return `${sign}₹${Math.round(abs).toLocaleString("en-IN")}`;
}

function formatAxisTickInr(value) {
  if (!isReportedNumber(value)) return "";
  const abs = Math.abs(Number(value));
  const sign = Number(value) < 0 ? "-" : "";
  if (abs >= 1e7) return `${sign}₹${Number((abs / 1e7).toFixed(1))}Cr`;
  if (abs >= 1e5) return `${sign}₹${Number((abs / 1e5).toFixed(1))}L`;
  if (abs >= 1e3) return `${sign}₹${Number((abs / 1e3).toFixed(0))}K`;
  return `${sign}₹${Math.round(abs)}`;
}

export function formatFinancialValue(value, unit) {
  if (!isReportedNumber(value)) return "Not provided";
  if (unit === "INR") return formatCompactCurrency(value, "INR");
  if (unit === "INR_CRORE") return `₹${Number(value).toFixed(2)} Cr`;
  if (unit === "INR_LAKH") return `₹${Number(value).toFixed(1)} L`;
  if (unit === "INR_THOUSAND") return `₹${Number(value).toFixed(1)}K`;
  return `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(Number(value))} as reported`;
}

export function parseMonth(period) {
  const [year, month] = String(period || "").slice(0, 7).split("-").map(Number);
  return { year, month, label: months[month - 1] || period };
}

function formatPeriodShort(period) {
  if (!period) return "";
  const { year, label } = parseMonth(period);
  return year ? `${label} ${year}` : label;
}

function shiftPeriodMonths(period, deltaMonths) {
  const [y, m] = String(period || "").slice(0, 7).split("-").map(Number);
  if (!y || !m) return "";
  const total = y * 12 + (m - 1) + deltaMonths;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, "0")}`;
}

export function fiscalQuarterInfo(row) {
  const { year, month } = parseMonth(row.period);
  const fy = fiscalLabel(row);
  if (!month) return { key: fy, label: fy, period: row.period };
  const q = month >= 4 && month <= 6 ? 1 : month >= 7 && month <= 9 ? 2 : month >= 10 && month <= 12 ? 3 : 4;
  return { key: `${fy}-Q${q}`, label: `Q${q}`, fullLabel: `Q${q} ${fy}`, year, q };
}

export function aggregateSalesSeries(rows = [], grouping = "monthly") {
  const sorted = rows.slice().sort((a, b) => String(a.period || "").localeCompare(String(b.period || "")));
  if (!sorted.length) return [];
  const multiYear = new Set(sorted.map(fiscalLabel)).size > 1;
  const groupType = grouping === "quarterly" || grouping === "yearly" ? grouping : "monthly";

  let items;
  if (groupType === "monthly") {
    items = sorted.map((row) => {
      const p = parseMonth(row.period);
      return {
        key: row.period,
        period: row.period,
        label: multiYear ? `${p.label} ${String(p.year).slice(-2)}` : p.label,
        tooltipLabel: `${p.label} ${p.year || ""}`.trim(),
        revenue: Number(row.revenue),
        monthCount: 1,
      };
    });
  } else if (groupType === "quarterly") {
    const map = new Map();
    for (const row of sorted) {
      const info = fiscalQuarterInfo(row);
      const existing = map.get(info.key) || {
        key: info.key,
        period: info.key,
        label: multiYear ? `${info.label} ${info.key.split("-")[0]}` : info.label,
        startPeriod: row.period,
        endPeriod: row.period,
        revenue: 0,
        monthCount: 0,
        fullLabel: info.fullLabel,
      };
      existing.revenue += Number(row.revenue || 0);
      existing.monthCount += 1;
      existing.endPeriod = row.period;
      map.set(info.key, existing);
    }
    items = [...map.values()].map((item) => ({
      ...item,
      tooltipLabel: `${item.fullLabel} (${formatPeriodShort(item.startPeriod)} – ${formatPeriodShort(item.endPeriod)}, ${item.monthCount} mo)`,
    }));
  } else {
    const map = new Map();
    for (const row of sorted) {
      const fy = fiscalLabel(row);
      const existing = map.get(fy) || {
        key: fy,
        period: fy,
        label: fy,
        startPeriod: row.period,
        endPeriod: row.period,
        revenue: 0,
        monthCount: 0,
      };
      existing.revenue += Number(row.revenue || 0);
      existing.monthCount += 1;
      existing.endPeriod = row.period;
      map.set(fy, existing);
    }
    items = [...map.values()].map((item) => ({
      ...item,
      tooltipLabel: `${item.label} (${formatPeriodShort(item.startPeriod)} – ${formatPeriodShort(item.endPeriod)}, ${item.monthCount} mo)`,
    }));
  }

  const peakVal = Math.max(...items.map((item) => item.revenue));
  return items.map((item) => ({ ...item, isPeak: item.revenue === peakVal }));
}

export function computeDashboardMetrics(rows = [], requestedYear = "", range = "current_fy", customStart = "", customEnd = "") {
  const sortedAll = rows.slice().sort((a, b) => String(a.period || "").localeCompare(String(b.period || "")));
  const years = [...new Set(sortedAll.map(fiscalLabel))];
  const latestYear = years.at(-1) || "";
  const prevOfLatestYear = years.length >= 2 ? years.at(-2) : null;

  let selectedYear = years.includes(requestedYear) ? requestedYear : latestYear;
  let rangeError = "";
  let selectedRows = [];
  let prevRows = [];
  let comparisonLabel = "Prior FY";
  let periodBadge = selectedYear || "No FY";

  if (range === "12m") {
    selectedRows = sortedAll.slice(-12);
    selectedYear = "";
    periodBadge = "Latest 12M";
    comparisonLabel = "Prior 12M";
    const priorKeys = new Set(selectedRows.map((row) => shiftPeriodMonths(row.period, -12)).filter(Boolean));
    const matchedPrev = sortedAll.filter((row) => priorKeys.has(String(row.period || "").slice(0, 7)));
    if (selectedRows.length && matchedPrev.length === selectedRows.length) prevRows = matchedPrev;
  } else if (range === "6m") {
    selectedRows = sortedAll.slice(-6);
    selectedYear = "";
    periodBadge = "Last 6M";
    comparisonLabel = "Prior 6M";
    const priorKeys = new Set(selectedRows.map((row) => shiftPeriodMonths(row.period, -12)).filter(Boolean));
    const matchedPrev = sortedAll.filter((row) => priorKeys.has(String(row.period || "").slice(0, 7)));
    if (selectedRows.length && matchedPrev.length === selectedRows.length) prevRows = matchedPrev;
  } else if (range === "custom") {
    selectedYear = "";
    const startKey = String(customStart || "").slice(0, 7);
    const endKey = String(customEnd || "").slice(0, 7);
    if (startKey && endKey && startKey > endKey) {
      rangeError = "Start date cannot be after end date.";
      selectedRows = [];
      periodBadge = "Invalid range";
      comparisonLabel = "Prior period";
    } else {
      selectedRows = sortedAll.filter((row) => {
        const p = String(row.period || "").slice(0, 7);
        if (startKey && p < startKey) return false;
        if (endKey && p > endKey) return false;
        return true;
      });
      periodBadge = startKey || endKey ? `${startKey || "Start"} – ${endKey || "End"}` : "Custom range";
      comparisonLabel = "Prior year period";
      const priorKeys = new Set(selectedRows.map((row) => shiftPeriodMonths(row.period, -12)).filter(Boolean));
      const matchedPrev = sortedAll.filter((row) => priorKeys.has(String(row.period || "").slice(0, 7)));
      if (selectedRows.length && matchedPrev.length === selectedRows.length) prevRows = matchedPrev;
    }
  } else if (range === "prev_fy") {
    selectedYear = prevOfLatestYear || "";
    selectedRows = selectedYear ? sortedAll.filter((row) => fiscalLabel(row) === selectedYear) : [];
    periodBadge = selectedYear || "No prior FY";
    const yearIdx = years.indexOf(selectedYear);
    const priorFy = yearIdx > 0 ? years[yearIdx - 1] : null;
    prevRows = priorFy ? sortedAll.filter((row) => fiscalLabel(row) === priorFy) : [];
    comparisonLabel = priorFy ? `vs. ${priorFy}` : "Prior FY";
  } else {
    // "current_fy", "all", or "fy" (explicit fiscal year pill selection)
    if (range === "current_fy") selectedYear = latestYear;
    const yearIdx = years.indexOf(selectedYear);
    const priorFy = yearIdx > 0 ? years[yearIdx - 1] : null;
    selectedRows = sortedAll.filter((row) => !selectedYear || fiscalLabel(row) === selectedYear);
    prevRows = priorFy ? sortedAll.filter((row) => fiscalLabel(row) === priorFy) : [];
    periodBadge = selectedYear || "No FY";
    comparisonLabel = priorFy ? `vs. ${priorFy}` : "Prior FY";
  }

  const prevYear = range === "12m" || range === "6m" || range === "custom"
    ? (prevRows.length ? comparisonLabel : null)
    : (years.indexOf(selectedYear) > 0 ? years[years.indexOf(selectedYear) - 1] : null);

  const revenueUnits = [...new Set(selectedRows.map((row) => row.revenue_unit || "as reported"))];
  const revenueUnit = revenueUnits.length === 1 ? revenueUnits[0] : "as reported";
  const canSumRevenue = selectedRows.length > 0 && revenueUnits.length === 1;
  const revenueTotal = canSumRevenue ? selectedRows.reduce((sum, row) => sum + Number(row.revenue || 0), 0) : null;

  const prevRevenueUnits = [...new Set(prevRows.map((row) => row.revenue_unit || "as reported"))];
  const prevRevenueTotal =
    prevRows.length > 0 && prevRevenueUnits.length === 1 && prevRevenueUnits[0] === revenueUnit
      ? prevRows.reduce((sum, row) => sum + Number(row.revenue || 0), 0)
      : null;

  const yoyGrowthPct =
    canSumRevenue && revenueTotal !== null && prevRevenueTotal !== null && prevRevenueTotal > 0
      ? ((revenueTotal - prevRevenueTotal) / prevRevenueTotal) * 100
      : null;

  const reportedTotal = (targetRows, field) =>
    targetRows.length && targetRows.every((row) => isReportedNumber(row[field]))
      ? targetRows.reduce((sum, row) => sum + Number(row[field]), 0)
      : null;

  const financialUnits = [...new Set(selectedRows.map((row) => row.financial_unit).filter(Boolean))];
  const financialUnit = financialUnits.length === 1 ? financialUnits[0] : "AS_REPORTED";
  const reportedFinancialTotal = (field) => (financialUnits.length === 1 ? reportedTotal(selectedRows, field) : null);

  const grossRevenue = canSumRevenue ? reportedTotal(selectedRows, "gross_revenue") : null;
  const netSales = canSumRevenue ? reportedTotal(selectedRows, "net_sales") : null;
  const operatingRevenue = reportedFinancialTotal("operating_revenue");
  const operatingCost = reportedFinancialTotal("operating_cost");
  const profitAfterTax = reportedFinancialTotal("profit_after_tax");

  const reportedMargins = selectedRows.map((row) => row.profit_margin).filter(isReportedNumber).map(Number);
  const profitMargin =
    reportedMargins.length === selectedRows.length && selectedRows.length && reportedMargins.every(Number.isFinite)
      ? reportedMargins.reduce((sum, value) => sum + value, 0) / reportedMargins.length
      : operatingRevenue !== null && operatingRevenue > 0 && profitAfterTax !== null
        ? (profitAfterTax / operatingRevenue) * 100
        : null;

  const hasProfitAndLoss = selectedRows.some((row) =>
    ["operating_revenue", "operating_cost", "profit_after_tax", "profit_margin"].some((field) => isReportedNumber(row[field]))
  );

  const startRow = selectedRows[0] || null;
  const peakRow = selectedRows.length
    ? selectedRows.reduce((best, row) => (Number(row.revenue || 0) > Number(best.revenue || 0) ? row : best), selectedRows[0])
    : null;
  const monthlyAvg = revenueTotal !== null && selectedRows.length ? revenueTotal / selectedRows.length : null;

  const retentionRows = selectedRows
    .filter((row) => isReportedNumber(row.retention_rate))
    .map((row) => ({ ...parseMonth(row.period), retention: Number(row.retention_rate), period: row.period }));
  const retention = retentionRows.at(-1)?.retention ?? null;

  const transactionRows = selectedRows.map((row) => row.transactions).filter(isReportedNumber).map(Number);
  const prevTransactionRows = prevRows.map((row) => row.transactions).filter(isReportedNumber).map(Number);
  const averageTransactions = transactionRows.length
    ? transactionRows.reduce((sum, val) => sum + val, 0) / transactionRows.length
    : null;
  const peakTransactions = transactionRows.length ? Math.max(...transactionRows) : null;
  const prevAvgTransactions = prevTransactionRows.length
    ? prevTransactionRows.reduce((sum, val) => sum + val, 0) / prevTransactionRows.length
    : null;
  const transactionDelta =
    averageTransactions !== null && prevAvgTransactions !== null
      ? Math.round(averageTransactions) - Math.round(prevAvgTransactions)
      : null;

  const customerRows = selectedRows.filter((row) => isReportedNumber(row.active_customers_end));
  const prevCustomerRows = prevRows.filter((row) => isReportedNumber(row.active_customers_end));
  const latestCustomerRow = customerRows.at(-1) || null;
  const customerCount = latestCustomerRow ? Number(latestCustomerRow.active_customers_end) : null;
  const prevCustomerCount = prevCustomerRows.length ? Number(prevCustomerRows.at(-1).active_customers_end) : null;
  const customerDelta = customerCount !== null && prevCustomerCount !== null ? customerCount - prevCustomerCount : null;

  return {
    years,
    latestYear,
    prevOfLatestYear,
    selectedYear,
    prevYear,
    periodBadge,
    comparisonLabel,
    rangeError,
    selectedRows,
    revenueUnit,
    revenueTotal,
    yoyGrowthPct,
    grossRevenue,
    netSales,
    financialUnit,
    operatingRevenue,
    operatingCost,
    profitAfterTax,
    profitMargin,
    hasProfitAndLoss,
    startRow,
    peakRow,
    monthlyAvg,
    retentionRows,
    retention,
    transactionRows,
    averageTransactions,
    peakTransactions,
    transactionDelta,
    customerCount,
    latestCustomerRow,
    customerDelta,
  };
}

function DataUnavailable({ children, to }) {
  return (
    <div className="ff-data-unavailable">
      <span>{children}</span>
      {to && (
        <Link to={to}>
          Add data <FounderIcon name="arrow" size={14} />
        </Link>
      )}
    </div>
  );
}

function ChartCard({ title, children, className = "", description, badge }) {
  return (
    <section className={`ff-founder-card ff-chart-card ${className}`}>
      <div className="ff-card-heading">
        <div className="ff-card-heading-title">
          <h2>{title}</h2>
          <span
            className="ff-info-tip"
            tabIndex="0"
            title={description || "Values are based on the founder-provided account data currently available."}
            aria-label={description || "Metric information"}
          >
            <FounderIcon name="info" size={15} />
          </span>
        </div>
        {badge}
      </div>
      {children}
    </section>
  );
}

function ReadinessArcGauge({ completion }) {
  const pct = completion === null ? 0 : Math.max(0, Math.min(100, completion));
  const radius = 66;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 0.75; // 270-degree open-bottom arc
  const arcLength = circumference * arcFraction;
  const activeLength = (pct / 100) * arcLength;

  return (
    <div className="ff-readiness-arc-wrap">
      <svg className="ff-readiness-svg" viewBox="0 0 164 148" role="img" aria-label={`Evidence readiness ${completion === null ? "unavailable" : `${completion}%`}`}>
        <g transform="translate(82 82) rotate(135)">
          <circle
            r={radius}
            cx={0}
            cy={0}
            fill="none"
            stroke="#e4efe8"
            strokeWidth={11}
            strokeLinecap="round"
            strokeDasharray={`${arcLength} ${circumference}`}
          />
          {pct > 0 && (
            <circle
              r={radius}
              cx={0}
              cy={0}
              fill="none"
              stroke="#12af50"
              strokeWidth={11}
              strokeLinecap="round"
              strokeDasharray={`${activeLength} ${circumference}`}
            />
          )}
        </g>
      </svg>
      <div className="ff-readiness-center">
        <span>{completion === null ? "—" : `${completion}%`}</span>
        <small>Readiness</small>
      </div>
    </div>
  );
}

export default function FounderDashboard() {
  const [profile, setProfile] = useState(null);
  const [companyData, setCompanyData] = useState(null);
  const [readinessData, setReadinessData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [financialYear, setFinancialYear] = useState("");
  const [range, setRange] = useState("current_fy");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [salesGrouping, setSalesGrouping] = useState("monthly");
  const [salesChartType, setSalesChartType] = useState("bar");

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      request("/founders/me/profile"),
      request("/founders/me/company-data"),
      request("/founders/me/readiness"),
    ])
      .then(([founderResult, companyResult, readinessResult]) => {
        if (!active) return;
        if (founderResult.status === "fulfilled") setProfile(founderResult.value);
        if (companyResult.status === "fulfilled") setCompanyData(companyResult.value);
        if (readinessResult.status === "fulfilled") setReadinessData(readinessResult.value);
        const errors = [founderResult, companyResult]
          .filter((result) => result.status === "rejected")
          .map((result) => result.reason.message);
        if (errors.length) setError(`Some workspace data is unavailable: ${errors.join(" · ")}`);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const rows = companyData?.sales?.rows || [];
  const availableBounds = useMemo(() => {
    const periods = rows.map((r) => String(r.period || "").slice(0, 7)).filter(Boolean).sort();
    return { min: periods[0] || "", max: periods.at(-1) || "" };
  }, [rows]);
  const metrics = useMemo(
    () => computeDashboardMetrics(rows, financialYear, range, customStart, customEnd),
    [rows, financialYear, range, customStart, customEnd],
  );
  const {
    years,
    latestYear,
    prevOfLatestYear,
    selectedYear,
    prevYear,
    periodBadge,
    comparisonLabel,
    rangeError,
    selectedRows,
    revenueUnit,
    revenueTotal,
    yoyGrowthPct,
    grossRevenue,
    netSales,
    financialUnit,
    operatingRevenue,
    operatingCost,
    profitAfterTax,
    profitMargin,
    hasProfitAndLoss,
    startRow,
    peakRow,
    monthlyAvg,
    retentionRows,
    retention,
    transactionRows,
    averageTransactions,
    peakTransactions,
    transactionDelta,
    customerCount,
    latestCustomerRow,
    customerDelta,
  } = metrics;

  const evidence = profile?.startup?.evidence || {};
  const completedReadiness = readinessItems.filter(([, , complete]) => complete(evidence, profile?.startup)).length;
  const completion =
    readinessData && typeof readinessData.completeness === "number"
      ? Math.round(readinessData.completeness * (readinessData.completeness <= 1 ? 100 : 1))
      : profile?.startup
        ? Math.round((completedReadiness / readinessItems.length) * 100)
        : null;
  const readinessTier =
    completion === null
      ? "Not assessed"
      : completion >= 80
        ? "Strong Evidence Readiness"
        : completion >= 40
          ? "Moderate Readiness"
          : "Early Readiness";

  const salesChart = useMemo(
    () => aggregateSalesSeries(selectedRows, salesGrouping),
    [selectedRows, salesGrouping],
  );

  const pnlSegments = useMemo(() => {
    const rev = operatingRevenue !== null ? operatingRevenue : revenueTotal;
    const cost = operatingCost !== null ? Math.max(0, operatingCost) : 0;
    const pat = profitAfterTax !== null ? Math.max(0, profitAfterTax) : 0;
    const segments = [
      rev && rev > 0 ? { name: "Operating Revenue", value: rev, color: "#15803d" } : null,
      cost > 0 ? { name: "Operating Cost", value: cost, color: "#4ade80" } : null,
      pat > 0 ? { name: "Net Profit (PAT)", value: pat, color: "#eab308" } : null,
    ].filter(Boolean);
    return segments;
  }, [operatingRevenue, revenueTotal, operatingCost, profitAfterTax]);

  const startup = profile?.startup;
  const organization = profile?.contact_data?.organization;
  const contextParts = startup
    ? [
        organization && organization !== startup.name ? organization : null,
        startup.stage ? startup.stage.replaceAll("_", " ") : null,
        startup.geography || null,
      ].filter(Boolean)
    : [];

  const periodRangeText = selectedRows.length
    ? `${formatPeriodShort(selectedRows[0].period)} – ${formatPeriodShort(selectedRows.at(-1).period)}`
    : "All uploaded periods";

  if (loading) return <main className="ff-founder-dashboard"><LoadingInline /></main>;

  return (
    <main className="ff-founder-dashboard">
      <header className="ff-dashboard-heading">
        <p className="ff-page-eyebrow">FOUNDER WORKSPACE</p>
        <h1>Your business, with clearer context.</h1>
        <p>Track growth, financial performance, and fundraising readiness in one place.</p>
      </header>
      {error && <ErrorBanner message={error} />}
      {companyData?.sales?.data_classification === "synthetic_demo" && (
        <p role="status" className="inline-notice">
          Synthetic demo sales dataset active ({companyData.sales.filename}). Values are illustrative and not verified real company performance.
        </p>
      )}

      <section className="ff-company-context" aria-label="Company context and reporting period">
        <div className="ff-company-context-name">
          <i />
          <div>
            <div className="ff-company-title-line">
              <strong>{startup?.name || "Add your company profile"}</strong>
              {startup?.subsector && <span className="ff-sector-tag">{startup.subsector}</span>}
            </div>
            <small>
              {contextParts.length ? contextParts.join(" • ") : "Company data is private until you choose to share it."}
            </small>
          </div>
        </div>
        <div className="ff-period-controls" aria-label="Select fiscal year">
          {years.slice(-3).map((year) => (
            <button
              type="button"
              className={selectedYear === year && ["current_fy", "prev_fy", "fy", "all"].includes(range) ? "is-selected" : ""}
              key={year}
              onClick={() => {
                setFinancialYear(year);
                if (year === latestYear) setRange("current_fy");
                else if (year === prevOfLatestYear) setRange("prev_fy");
                else setRange("fy");
              }}
            >
              {year}
            </button>
          ))}
          {!years.length && <span className="ff-period-empty">Period filters appear after sales data is uploaded.</span>}
          <span className="ff-period-divider" />
          <label className="ff-range-select">
            <FounderIcon name="calendar" size={16} />
            <select
              value={range === "fy" ? `fy:${selectedYear}` : range}
              onChange={(event) => {
                const value = event.target.value;
                if (value.startsWith("fy:")) {
                  setFinancialYear(value.slice(3));
                  setRange("fy");
                } else if (value === "current_fy") {
                  setFinancialYear(latestYear);
                  setRange("current_fy");
                } else if (value === "prev_fy") {
                  if (prevOfLatestYear) setFinancialYear(prevOfLatestYear);
                  setRange("prev_fy");
                } else if (value === "custom") {
                  if (!customStart && availableBounds.min) setCustomStart(availableBounds.min);
                  if (!customEnd && availableBounds.max) setCustomEnd(availableBounds.max);
                  setRange("custom");
                } else {
                  setRange(value);
                }
              }}
              disabled={!rows.length}
              aria-label="Sales date range"
            >
              <option value="12m">Latest 12 Months</option>
              <option value="6m">Last 6 Months</option>
              <option value="current_fy">Current Financial Year{latestYear ? ` (${latestYear})` : ""}</option>
              <option value="prev_fy" disabled={!prevOfLatestYear}>Previous Financial Year{prevOfLatestYear ? ` (${prevOfLatestYear})` : ""}</option>
              <option value="custom">Custom Date Range</option>
              {years.length > 3 && (
                <optgroup label="All fiscal years">
                  {years.slice().reverse().map((year) => (
                    <option key={year} value={`fy:${year}`}>
                      {year}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <FounderIcon name="chevron" size={14} />
          </label>
        </div>
        {!startup && (
          <Link className="ff-context-action" to="/founder/profile">
            Add company <FounderIcon name="arrow" size={15} />
          </Link>
        )}
      </section>
      {range === "custom" && (
        <div className="ff-custom-range-bar" role="region" aria-label="Custom date range selector">
          <label>
            Start month
            <input
              type="month"
              aria-label="Custom start month"
              value={customStart}
              min={availableBounds.min || undefined}
              max={availableBounds.max || undefined}
              onChange={(e) => setCustomStart(e.target.value)}
            />
          </label>
          <label>
            End month
            <input
              type="month"
              aria-label="Custom end month"
              value={customEnd}
              min={availableBounds.min || undefined}
              max={availableBounds.max || undefined}
              onChange={(e) => setCustomEnd(e.target.value)}
            />
          </label>
          {rangeError ? (
            <span className="ff-range-error" role="alert">{rangeError}</span>
          ) : (
            <span className="ff-range-meta">Showing {selectedRows.length} month(s): {periodRangeText}</span>
          )}
        </div>
      )}

      <section className="ff-dashboard-grid ff-dashboard-grid-top">
        <ChartCard
          title="Monthly Sales"
          className="ff-sales-card"
          description="Founder-uploaded sales CSV. Values and units are shown as reported; periods follow the selected range and grouping."
          badge={<span className="ff-card-pill">{periodBadge}</span>}
        >
          <div className="ff-sales-controls" aria-label="Sales chart controls">
            <div className="ff-seg-group" role="group" aria-label="Time grouping">
              {[["monthly", "Monthly"], ["quarterly", "Quarterly"], ["yearly", "Yearly"]].map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  className={salesGrouping === val ? "is-active" : ""}
                  aria-pressed={salesGrouping === val}
                  onClick={() => setSalesGrouping(val)}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="ff-seg-group" role="group" aria-label="Chart type">
              {[["bar", "Bar"], ["line", "Line"], ["area", "Area"]].map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  className={salesChartType === val ? "is-active" : ""}
                  aria-pressed={salesChartType === val}
                  onClick={() => setSalesChartType(val)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
          {rangeError ? (
            <DataUnavailable>{rangeError}</DataUnavailable>
          ) : selectedRows.length ? (
            <>
              <div className="ff-sales-summary-row">
                <div className="ff-sales-summary">
                  <div>
                    <small>Start ({parseMonth(startRow.period).label})</small>
                    <strong>{formatCompactCurrency(startRow.revenue, revenueUnit)}</strong>
                  </div>
                  <div>
                    <small>Monthly Avg</small>
                    <strong>{formatCompactCurrency(monthlyAvg, revenueUnit)}</strong>
                  </div>
                  <div>
                    <small>Peak ({parseMonth(peakRow.period).label})</small>
                    <strong>{formatCompactCurrency(peakRow.revenue, revenueUnit)}</strong>
                  </div>
                </div>
                <div className="ff-sales-badges">
                  <span className={`ff-yoy-pill${yoyGrowthPct === null ? " is-muted" : yoyGrowthPct < 0 ? " is-down" : ""}`}>
                    {yoyGrowthPct === null
                      ? "YoY unavailable"
                      : `${yoyGrowthPct >= 0 ? "▲ +" : "▼ "}${yoyGrowthPct.toFixed(1)}% YoY`}
                  </span>
                  <span className="ff-total-chip">Total: {formatCompactCurrency(revenueTotal, revenueUnit)}</span>
                </div>
              </div>
              <div className="ff-chart-plot ff-sales-plot">
                <ResponsiveContainer width="100%" height="100%">
                  {salesChartType === "line" ? (
                    <LineChart data={salesChart} margin={{ top: 10, right: 12, left: 6, bottom: 2 }}>
                      <CartesianGrid vertical={false} stroke="#e8efeb" strokeDasharray="3 4" />
                      <XAxis dataKey="label" tick={{ fill: "#46534d", fontSize: 10.5 }} axisLine={false} tickLine={false} minTickGap={2} />
                      <YAxis
                        width={68}
                        tick={{ fill: "#46534d", fontSize: 10.5 }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(value) => (revenueUnit === "INR" ? formatAxisTickInr(value) : String(value))}
                      />
                      <Tooltip
                        labelFormatter={(_, payload) => payload?.[0]?.payload?.tooltipLabel || payload?.[0]?.payload?.period || ""}
                        formatter={(value) => [formatValue(value, revenueUnit), "Reported sales"]}
                      />
                      <Line
                        dataKey="revenue"
                        type="monotone"
                        stroke="#0b883f"
                        strokeWidth={2.5}
                        isAnimationActive={false}
                        dot={{ r: salesChart.length === 1 ? 6 : 3.5, fill: "#ffffff", stroke: "#0b883f", strokeWidth: 2 }}
                        activeDot={{ r: 5.5, fill: "#0b6e35", stroke: "#ffffff", strokeWidth: 2 }}
                      />
                    </LineChart>
                  ) : salesChartType === "area" ? (
                    <AreaChart data={salesChart} margin={{ top: 10, right: 12, left: 6, bottom: 2 }}>
                      <defs>
                        <linearGradient id="ffSalesAreaFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#16b75b" stopOpacity={0.28} />
                          <stop offset="100%" stopColor="#16b75b" stopOpacity={0.03} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} stroke="#e8efeb" strokeDasharray="3 4" />
                      <XAxis dataKey="label" tick={{ fill: "#46534d", fontSize: 10.5 }} axisLine={false} tickLine={false} minTickGap={2} />
                      <YAxis
                        width={68}
                        tick={{ fill: "#46534d", fontSize: 10.5 }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(value) => (revenueUnit === "INR" ? formatAxisTickInr(value) : String(value))}
                      />
                      <Tooltip
                        labelFormatter={(_, payload) => payload?.[0]?.payload?.tooltipLabel || payload?.[0]?.payload?.period || ""}
                        formatter={(value) => [formatValue(value, revenueUnit), "Reported sales"]}
                      />
                      <Area
                        dataKey="revenue"
                        type="monotone"
                        stroke="#0b883f"
                        strokeWidth={2.5}
                        fill="url(#ffSalesAreaFill)"
                        isAnimationActive={false}
                        dot={{ r: salesChart.length === 1 ? 6 : 3.5, fill: "#ffffff", stroke: "#0b883f", strokeWidth: 2 }}
                        activeDot={{ r: 5.5, fill: "#0b6e35", stroke: "#ffffff", strokeWidth: 2 }}
                      />
                    </AreaChart>
                  ) : (
                    <BarChart data={salesChart} margin={{ top: 10, right: 12, left: 6, bottom: 2 }}>
                      <defs>
                        <pattern id="ffSalesHatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                          <rect width="6" height="6" fill="#e9f9ef" />
                          <line x1="0" y1="0" x2="0" y2="6" stroke="#22c55e" strokeWidth="3.2" />
                        </pattern>
                      </defs>
                      <CartesianGrid vertical={false} stroke="#e8efeb" strokeDasharray="3 4" />
                      <XAxis dataKey="label" tick={{ fill: "#46534d", fontSize: 10.5 }} axisLine={false} tickLine={false} minTickGap={2} />
                      <YAxis
                        width={68}
                        tick={{ fill: "#46534d", fontSize: 10.5 }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(value) => (revenueUnit === "INR" ? formatAxisTickInr(value) : String(value))}
                      />
                      <Tooltip
                        labelFormatter={(_, payload) => payload?.[0]?.payload?.tooltipLabel || payload?.[0]?.payload?.period || ""}
                        formatter={(value) => [formatValue(value, revenueUnit), "Reported sales"]}
                      />
                      <Bar dataKey="revenue" radius={[4, 4, 0, 0]} maxBarSize={56} isAnimationActive={false}>
                        {salesChart.map((entry) => (
                          <Cell key={entry.key} fill={entry.isPeak ? "#0b6e35" : "url(#ffSalesHatch)"} />
                        ))}
                      </Bar>
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            </>
          ) : (
            <DataUnavailable to="/founder/documents">
              No sales data for the selected period. Upload a validated sales CSV to populate this chart.
            </DataUnavailable>
          )}
        </ChartCard>

        <section className="ff-founder-card ff-revenue-card">
          <div className="ff-card-heading">
            <div className="ff-card-heading-title">
              <h2>Total Revenue</h2>
              <span
                className="ff-info-tip"
                title="This total sums sales reported in your selected uploaded periods; it is not audited financial data."
              >
                <FounderIcon name="info" size={15} />
              </span>
            </div>
          </div>
          {selectedRows.length ? (
            <>
              <div className="ff-revenue-headline">
                <strong className="ff-revenue-value">{formatCompactCurrency(revenueTotal, revenueUnit)}</strong>
                <span className={`ff-yoy-pill${yoyGrowthPct === null ? " is-muted" : yoyGrowthPct < 0 ? " is-down" : ""}`}>
                  {yoyGrowthPct === null
                    ? "YoY unavailable"
                    : `${yoyGrowthPct >= 0 ? "▲ +" : "▼ "}${yoyGrowthPct.toFixed(1)}% YoY`}
                </span>
              </div>
              <p className="ff-card-subtitle">
                Reported revenue ({periodBadge})
              </p>
            </>
          ) : (
            <>
              <p className="ff-card-subtitle">Selected period · {periodBadge}</p>
              <DataUnavailable to="/founder/documents">Revenue metrics unavailable</DataUnavailable>
            </>
          )}
          <div className="ff-breakdown-list">
            <div>
              <span className="ff-breakdown-label">
                <i className="ff-row-badge"><FounderIcon name="layers" size={12} /></i>
                Gross Revenue
              </span>
              <strong>{grossRevenue === null ? "Not provided" : formatCompactCurrency(grossRevenue, revenueUnit)}</strong>
            </div>
            <div>
              <span className="ff-breakdown-label">
                <i className="ff-row-badge"><FounderIcon name="chart" size={12} /></i>
                Net Sales
              </span>
              <strong>{netSales === null ? "Not provided" : formatCompactCurrency(netSales, revenueUnit)}</strong>
            </div>
            <div>
              <span className="ff-breakdown-label">
                <i className="ff-row-badge"><FounderIcon name="trend" size={12} /></i>
                Profit After Tax
              </span>
              <strong className={profitAfterTax !== null && profitAfterTax > 0 ? "is-positive" : ""}>
                {profitAfterTax === null ? "Not provided" : formatFinancialValue(profitAfterTax, financialUnit)}
              </strong>
            </div>
          </div>
        </section>

        <section className="ff-founder-card ff-readiness-card">
          <div className="ff-card-heading">
            <div className="ff-card-heading-title">
              <h2>Fundability Matrix</h2>
              <span className="ff-info-tip" title="This matrix shows evidence completeness only. It is not an ML funding prediction.">
                <FounderIcon name="info" size={15} />
              </span>
            </div>
          </div>
          <div className="ff-readiness-layout">
            <div className="ff-readiness-gauge-col">
              <ReadinessArcGauge completion={completion} />
              <span className={`ff-readiness-pill${completion === null ? " is-muted" : ""}`}>{readinessTier}</span>
            </div>
            <ul>
              {readinessItems.map(([key, label, complete]) => {
                const done = complete(evidence, startup);
                return (
                  <li key={key}>
                    <span className={done ? "is-present" : ""}>
                      <FounderIcon name={done ? "check" : "info"} size={12} />
                    </span>
                    {label}
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="ff-provenance">Calculated from saved evidence records · not an ML score</p>
        </section>
      </section>

      <section className="ff-dashboard-grid ff-dashboard-grid-middle">
        <ChartCard
          title="Customer Retention"
          className="ff-retention-card"
          description="Retention rates, if included in the uploaded sales CSV, are shown as reported by the founder."
          badge={
            <span className={`ff-retention-badge${retention === null ? " is-muted" : ""}`}>
              {retention === null ? "Unavailable" : `${retention.toFixed(2)}%`}
            </span>
          }
        >
          <p className="ff-card-subtitle">Monthly retention rate</p>
          {retentionRows.length ? (
            <div className="ff-chart-plot ff-retention-plot">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={retentionRows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="founderRetentionFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#16b75b" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#16b75b" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="#e8efeb" strokeDasharray="3 4" />
                  <XAxis dataKey="label" tick={{ fill: "#46534d", fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis
                    width={46}
                    domain={["auto", 100]}
                    tick={{ fill: "#46534d", fontSize: 9.5 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    labelFormatter={(_, payload) => payload?.[0]?.payload?.period || ""}
                    formatter={(value) => [`${value}%`, "Retention as reported"]}
                  />
                  <Area
                    dataKey="retention"
                    type="monotone"
                    stroke="#0ca74b"
                    strokeWidth={2.5}
                    fill="url(#founderRetentionFill)"
                    isAnimationActive={false}
                    dot={{ r: 3, fill: "#ffffff", stroke: "#0ca74b", strokeWidth: 2 }}
                    activeDot={{ r: 4.5, fill: "#0ca74b", stroke: "#ffffff", strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <DataUnavailable to="/founder/documents">
              Retention is available when the uploaded sales file includes a retention_rate column.
            </DataUnavailable>
          )}
        </ChartCard>

        <div className="ff-dashboard-stack">
          <section className="ff-founder-card ff-small-stat-card">
            <div className="ff-card-heading">
              <div className="ff-card-heading-title">
                <h2>Transactions / Month</h2>
                <span className="ff-info-tip" title="From the transactions column in your uploaded sales CSV.">
                  <FounderIcon name="info" size={14} />
                </span>
              </div>
              {peakTransactions !== null && (
                <span className="ff-card-pill">Peak: {Math.round(peakTransactions).toLocaleString("en-IN")}</span>
              )}
            </div>
            {averageTransactions === null ? (
              <DataUnavailable to="/founder/documents">Not included in sales data</DataUnavailable>
            ) : (
              <div className="ff-stat-split">
                <div>
                  <strong>{Math.round(averageTransactions).toLocaleString("en-IN")}</strong>
                  <p>
                    {periodBadge || `${transactionRows.length} periods`} Avg. Transactions
                  </p>
                </div>
                <div className="ff-stat-delta">
                  <small>{comparisonLabel}</small>
                  {transactionDelta === null ? (
                    <span className="is-muted">Unavailable</span>
                  ) : (
                    <span className={transactionDelta < 0 ? "is-down" : "is-up"}>
                      {transactionDelta >= 0 ? `+${transactionDelta.toLocaleString("en-IN")}` : transactionDelta.toLocaleString("en-IN")}
                    </span>
                  )}
                </div>
              </div>
            )}
          </section>

          <section className="ff-founder-card ff-small-stat-card">
            <div className="ff-card-heading">
              <div className="ff-card-heading-title">
                <h2>Total Customers Served</h2>
                <span className="ff-info-tip" title="The latest active_customers_end value provided in your sales CSV.">
                  <FounderIcon name="info" size={14} />
                </span>
              </div>
              {latestCustomerRow && (
                <span className="ff-card-pill">
                  {parseMonth(latestCustomerRow.period).label}: {Number(customerCount).toLocaleString("en-IN")}
                </span>
              )}
            </div>
            {customerCount === null ? (
              <DataUnavailable to="/founder/documents">Not included in sales data</DataUnavailable>
            ) : (
              <div className="ff-stat-split">
                <div>
                  <strong>{Number(customerCount).toLocaleString("en-IN")}</strong>
                  <p>Active customers ({selectedYear ? `${selectedYear} end` : periodBadge})</p>
                </div>
                <div className="ff-stat-delta">
                  <small>{comparisonLabel}</small>
                  {customerDelta === null ? (
                    <span className="is-muted">Unavailable</span>
                  ) : (
                    <span className={customerDelta < 0 ? "is-down" : "is-up"}>
                      {customerDelta >= 0 ? `+${customerDelta.toLocaleString("en-IN")}` : customerDelta.toLocaleString("en-IN")}
                    </span>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>

        <section className="ff-founder-card ff-profit-card">
          <div className="ff-card-heading">
            <div className="ff-card-heading-title">
              <h2>Profit &amp; Loss ({periodBadge})</h2>
              <span className="ff-info-tip" title="Profit and loss details require explicit cost and net-profit source data.">
                <FounderIcon name="info" size={15} />
              </span>
            </div>
          </div>
          {!hasProfitAndLoss ? (
            <>
              <div className="ff-profit-empty">
                <div className="ff-profit-empty-icon">
                  <FounderIcon name="chart" size={28} />
                </div>
                <div>
                  <strong>Profit &amp; loss data not available</strong>
                  <p>The current sales upload does not capture operating costs or net profit.</p>
                </div>
              </div>
              <div className="ff-breakdown-list">
                <div>
                  <span>Operating Revenue</span>
                  <strong>{!selectedRows.length ? "Not available" : operatingRevenue === null ? formatCompactCurrency(revenueTotal, revenueUnit) : formatFinancialValue(operatingRevenue, financialUnit)}</strong>
                </div>
                <div>
                  <span>Operating Cost</span>
                  <strong>Not provided</strong>
                </div>
                <div>
                  <span>Net Profit (PAT)</span>
                  <strong>Not provided</strong>
                </div>
                <div>
                  <span>Profit Margin</span>
                  <strong>Not provided</strong>
                </div>
              </div>
            </>
          ) : (
            <div className="ff-profit-layout">
              <div className="ff-profit-donut-wrap">
                {pnlSegments.length > 0 ? (
                  <ResponsiveContainer width={136} height={136}>
                    <PieChart>
                      <Pie
                        data={pnlSegments}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={42}
                        outerRadius={62}
                        paddingAngle={2}
                        stroke="none"
                        isAnimationActive={false}
                      >
                        {pnlSegments.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => formatFinancialValue(value, financialUnit)} />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="ff-profit-empty-icon" />
                )}
                <div className="ff-profit-donut-center">
                  <strong>{profitAfterTax === null ? "—" : formatFinancialValue(profitAfterTax, financialUnit)}</strong>
                  <small>PAT</small>
                </div>
              </div>
              <div className="ff-breakdown-list">
                <div>
                  <span className="ff-pnl-dot-label"><i style={{ background: "#15803d" }} />Operating Revenue</span>
                  <strong>
                    {operatingRevenue === null
                      ? formatCompactCurrency(revenueTotal, revenueUnit)
                      : formatFinancialValue(operatingRevenue, financialUnit)}
                  </strong>
                </div>
                <div>
                  <span className="ff-pnl-dot-label"><i style={{ background: "#4ade80" }} />Operating Cost</span>
                  <strong>{operatingCost === null ? "Not provided" : formatFinancialValue(operatingCost, financialUnit)}</strong>
                </div>
                <div>
                  <span className="ff-pnl-dot-label"><i style={{ background: "#eab308" }} />Net Profit (PAT)</span>
                  <strong>{profitAfterTax === null ? "Not provided" : formatFinancialValue(profitAfterTax, financialUnit)}</strong>
                </div>
                <div>
                  <span>Profit Margin</span>
                  <strong className={profitMargin !== null && profitMargin > 0 ? "is-positive" : ""}>
                    {profitMargin === null ? "Not provided" : `${profitMargin.toFixed(1)}%`}
                  </strong>
                </div>
              </div>
            </div>
          )}
        </section>
      </section>

      <section className="ff-founder-card ff-testimonials-card">
        <div className="ff-card-heading">
          <div>
            <h2>Customer Testimonials</h2>
            <p>What our users say about {startup?.name || "your business"}</p>
          </div>
          <Link to="/founder/documents" className="ff-secondary-action ff-view-all-pill">
            {companyData?.testimonials?.record_count ? "Manage Evidence" : "View All"} <FounderIcon name="arrow" size={14} />
          </Link>
        </div>
        <div className="ff-testimonial-empty">
          <FounderIcon name="info" size={18} />
          <span>
            {companyData?.testimonials?.record_count
              ? `${companyData.testimonials.record_count} customer statements are stored, but public display consent, author verification, and attribution metadata are not recorded.`
              : "No customer testimonials with display consent are available yet."}
          </span>
        </div>
      </section>
    </main>
  );
}
