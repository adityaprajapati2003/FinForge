import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import { useResolvedTheme } from "../../utils/theme.js";
import { InvestorCard, InvestorEmpty, InvestorHeading, InvestorMetric, InvestorTabs } from "./InvestorUi.jsx";
import { buildPortfolioTimeline, filterPortfolioTimeline } from "./portfolioTimeline.js";

const currency = (value) => value == null
  ? "Unavailable"
  : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);

const formatAxisInr = (value) => {
  if (value == null || !Number.isFinite(Number(value))) return "";
  const num = Number(value);
  const abs = Math.abs(num);
  const sign = num < 0 ? "-" : "";
  if (abs >= 1e7) return `${sign}₹${Number((abs / 1e7).toFixed(1))}Cr`;
  if (abs >= 1e5) return `${sign}₹${Number((abs / 1e5).toFixed(1))}L`;
  if (abs >= 1e3) return `${sign}₹${Number((abs / 1e3).toFixed(0))}K`;
  return `${sign}₹${Math.round(abs)}`;
};

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const formatMonthShort = (period) => {
  if (!period || typeof period !== "string") return "";
  const [year, month] = period.split("-");
  const idx = Number(month) - 1;
  if (!year || !Number.isInteger(idx) || idx < 0 || idx > 11) return period;
  return `${MONTH_NAMES[idx]} ${year}`;
};

const VIZ_OPTIONS = ["Line", "Bar", "Area", "Composed"];

function PortfolioTooltip({ active, payload, label, chartTab }) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  if (!point) return null;
  const value = chartTab === "Value" ? point.portfolio_value : chartTab === "Returns" ? point.returns : point.moic;
  return (
    <div className="ff-investor-chart-tooltip">
      <strong>Recorded month: {formatMonthShort(label)}</strong>
      <div>
        <span>{chartTab}</span>
        <strong>
          {value == null ? "Unavailable" : chartTab === "MOIC" ? `${Number(value).toFixed(2)}x` : currency(value)}
        </strong>
      </div>
      <div>
        <span>Invested capital</span>
        <strong>{currency(point.invested)}</strong>
      </div>
      <div>
        <span>Recorded valuation</span>
        <strong>{currency(point.valuation)}</strong>
      </div>
      {point.proceeds > 0 && (
        <div>
          <span>Realized proceeds</span>
          <strong>{currency(point.proceeds)}</strong>
        </div>
      )}
    </div>
  );
}

export default function InvestorDashboard() {
  const resolvedTheme = useResolvedTheme();
  const isDark = resolvedTheme === "dark";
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
  const [chartViz, setChartViz] = useState("Area");
  const [perfRange, setPerfRange] = useState("all");
  const [perfStart, setPerfStart] = useState("");
  const [perfEnd, setPerfEnd] = useState("");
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
        setMatches(Array.isArray(matchesResult.value?.matches)
          ? matchesResult.value.matches.filter((match) => match && typeof match === "object")
          : []);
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
  const holdings = Array.isArray(portfolio.holdings) ? portfolio.holdings.filter(Boolean) : [];
  const pipeline = Array.isArray(dashboard?.pipeline)
    ? dashboard.pipeline.filter((item) => item && typeof item.stage === "string")
    : [];
  const watchlist = Array.isArray(dashboard?.watchlist) ? dashboard.watchlist.filter(Boolean) : [];
  const allocation = Array.isArray(portfolio.allocation)
    ? portfolio.allocation.filter((item) => item && typeof item.sector === "string")
    : [];
  const chartColors = ["#078f52", "#45bd7d", "#9bdcb4", "#b6c8bf", "#e2eee7"];
  const selectedChartField = chartTab === "Value" ? "portfolio_value" : chartTab === "Returns" ? "returns" : "moic";
  const timelineBounds = useMemo(() => ({
    min: timeline[0]?.period || "",
    max: timeline.at(-1)?.period || "",
  }), [timeline]);
  const { points: filteredTimeline, error: perfRangeError } = useMemo(
    () => filterPortfolioTimeline(timeline, { range: perfRange, customStart: perfStart, customEnd: perfEnd }),
    [timeline, perfRange, perfStart, perfEnd],
  );
  const validChartPoints = useMemo(
    () => filteredTimeline.filter((point) => point[selectedChartField] != null),
    [filteredTimeline, selectedChartField],
  );
  const hasSelectedChartData = validChartPoints.length > 0;
  const isSinglePoint = validChartPoints.length === 1;
  const hasInvestedComparison = useMemo(
    () => validChartPoints.some((point) => point.invested != null && Number(point.invested) > 0),
    [validChartPoints],
  );
  const metricLabel = chartTab === "Value" ? "Portfolio Value" : chartTab === "Returns" ? "Total Returns" : "MOIC";
  const chartPalette = useMemo(() => ({
    grid: isDark ? "#24353d" : "#edf1ef",
    axis: isDark ? "#334852" : "#dce6e0",
    tick: isDark ? "#94a3b8" : "#46534d",
    primary: isDark ? "#22c55e" : "#078f52",
    primaryDark: isDark ? "#16a34a" : "#067542",
    invested: isDark ? "#64748b" : "#9bb8a8",
    investedLine: isDark ? "#cbd5e1" : "#475569",
    negative: isDark ? "#f87171" : "#dc2626",
    refLine: isDark ? "#94a3b8" : "#64748b",
    dotFill: isDark ? "#131d21" : "#ffffff",
  }), [isDark]);
  const formatYAxis = (value) => (
    chartTab === "MOIC" ? `${Number(value).toFixed(2)}x` : formatAxisInr(value)
  );
  const sharedAxisProps = {
    xAxis: (
      <XAxis
        dataKey="period"
        tickFormatter={formatMonthShort}
        tick={{ fill: chartPalette.tick, fontSize: 11 }}
        tickLine={false}
        axisLine={{ stroke: chartPalette.axis }}
        padding={{ left: isSinglePoint ? 24 : 10, right: isSinglePoint ? 24 : 10 }}
      />
    ),
    yAxis: (
      <YAxis
        width={70}
        domain={chartTab === "Returns" ? ["auto", "auto"] : [0, "auto"]}
        tick={{ fill: chartPalette.tick, fontSize: 10.5 }}
        tickFormatter={formatYAxis}
        tickLine={false}
        axisLine={false}
      />
    ),
    grid: <CartesianGrid stroke={chartPalette.grid} strokeDasharray="3 3" vertical={false} />,
    tooltip: <Tooltip content={<PortfolioTooltip chartTab={chartTab} />} cursor={{ fill: isDark ? "rgba(34,197,94,0.08)" : "rgba(7,143,82,0.06)" }} />,
  };
  const renderPerformanceChart = () => {
    const commonMargin = { top: 14, right: chartTab === "MOIC" ? 58 : 18, bottom: 4, left: 6 };
    if (chartViz === "Line") {
      return (
        <LineChart data={validChartPoints} margin={commonMargin}>
          {sharedAxisProps.grid}
          {sharedAxisProps.xAxis}
          {sharedAxisProps.yAxis}
          {sharedAxisProps.tooltip}
          {chartTab === "MOIC" && <ReferenceLine y={1} stroke={chartPalette.refLine} strokeDasharray="4 4" label={{ value: "1.0x cost", position: "right", fill: chartPalette.tick, fontSize: 10 }} />}
          {chartTab === "Returns" && <ReferenceLine y={0} stroke={chartPalette.axis} />}
          <Line
            type="monotone"
            dataKey={selectedChartField}
            name={metricLabel}
            stroke={chartPalette.primary}
            strokeWidth={2.5}
            dot={{ r: isSinglePoint ? 7 : 4.5, fill: chartPalette.dotFill, stroke: chartPalette.primary, strokeWidth: 2.2 }}
            activeDot={{ r: 7, fill: chartPalette.primary, stroke: chartPalette.dotFill, strokeWidth: 2 }}
            connectNulls={false}
            isAnimationActive={false}
          />
        </LineChart>
      );
    }
    if (chartViz === "Bar") {
      return (
        <BarChart data={validChartPoints} margin={commonMargin}>
          {sharedAxisProps.grid}
          {sharedAxisProps.xAxis}
          {sharedAxisProps.yAxis}
          {sharedAxisProps.tooltip}
          {chartTab === "MOIC" && <ReferenceLine y={1} stroke={chartPalette.refLine} strokeDasharray="4 4" label={{ value: "1.0x cost", position: "right", fill: chartPalette.tick, fontSize: 10 }} />}
          {chartTab === "Returns" && <ReferenceLine y={0} stroke={chartPalette.axis} />}
          <Bar
            dataKey={selectedChartField}
            name={metricLabel}
            fill={chartPalette.primary}
            maxBarSize={isSinglePoint ? 58 : 44}
            radius={[6, 6, 0, 0]}
            isAnimationActive={false}
          >
            {validChartPoints.map((entry) => {
              const val = Number(entry[selectedChartField] ?? 0);
              const barColor = chartTab === "Returns" && val < 0
                ? chartPalette.negative
                : chartTab === "MOIC" && val < 1
                  ? chartPalette.negative
                  : chartPalette.primary;
              return <Cell key={entry.period} fill={barColor} />;
            })}
          </Bar>
        </BarChart>
      );
    }
    if (chartViz === "Composed") {
      return (
        <ComposedChart data={validChartPoints} margin={commonMargin}>
          {sharedAxisProps.grid}
          {sharedAxisProps.xAxis}
          {sharedAxisProps.yAxis}
          {sharedAxisProps.tooltip}
          <Legend wrapperStyle={{ fontSize: "10.5px", paddingTop: 4 }} iconSize={10} />
          {chartTab === "Value" && (
            <>
              {hasInvestedComparison && (
                <Bar
                  dataKey="invested"
                  name="Invested Capital"
                  fill={chartPalette.invested}
                  maxBarSize={isSinglePoint ? 52 : 38}
                  radius={[5, 5, 0, 0]}
                  isAnimationActive={false}
                />
              )}
              <Line
                type="monotone"
                dataKey="portfolio_value"
                name="Recorded Valuation"
                stroke={chartPalette.primary}
                strokeWidth={2.5}
                dot={{ r: isSinglePoint ? 7 : 4.5, fill: chartPalette.dotFill, stroke: chartPalette.primary, strokeWidth: 2.2 }}
                activeDot={{ r: 7, fill: chartPalette.primary, stroke: chartPalette.dotFill, strokeWidth: 2 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </>
          )}
          {chartTab === "Returns" && (
            <>
              <ReferenceLine y={0} stroke={chartPalette.axis} />
              <Bar
                dataKey="returns"
                name="Returns"
                fill={chartPalette.primary}
                maxBarSize={isSinglePoint ? 52 : 38}
                radius={[5, 5, 0, 0]}
                isAnimationActive={false}
              >
                {validChartPoints.map((entry) => (
                  <Cell key={entry.period} fill={Number(entry.returns ?? 0) < 0 ? chartPalette.negative : chartPalette.primary} />
                ))}
              </Bar>
              {hasInvestedComparison && (
                <Line
                  type="monotone"
                  dataKey="invested"
                  name="Invested Capital"
                  stroke={chartPalette.investedLine}
                  strokeWidth={2}
                  strokeDasharray="4 3"
                  dot={{ r: isSinglePoint ? 6 : 4, fill: chartPalette.dotFill, stroke: chartPalette.investedLine, strokeWidth: 2 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              )}
            </>
          )}
          {chartTab === "MOIC" && (
            <>
              <ReferenceLine y={1} stroke={chartPalette.refLine} strokeDasharray="4 4" label={{ value: "1.0x cost", position: "right", fill: chartPalette.tick, fontSize: 10 }} />
              <Bar
                dataKey="moic"
                name="MOIC"
                fill={chartPalette.primary}
                maxBarSize={isSinglePoint ? 56 : 42}
                radius={[5, 5, 0, 0]}
                isAnimationActive={false}
              >
                {validChartPoints.map((entry) => (
                  <Cell key={entry.period} fill={Number(entry.moic ?? 0) < 1 ? chartPalette.negative : chartPalette.primary} />
                ))}
              </Bar>
              <Line
                type="monotone"
                dataKey="moic"
                name="MOIC Marker"
                stroke={chartPalette.primaryDark}
                strokeWidth={2}
                dot={{ r: isSinglePoint ? 6 : 4, fill: chartPalette.dotFill, stroke: chartPalette.primaryDark, strokeWidth: 2 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </>
          )}
        </ComposedChart>
      );
    }
    return (
      <AreaChart data={validChartPoints} margin={commonMargin}>
        <defs>
          <linearGradient id="portfolioValueFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={chartPalette.primary} stopOpacity={isDark ? 0.34 : 0.25} />
            <stop offset="100%" stopColor={chartPalette.primary} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        {sharedAxisProps.grid}
        {sharedAxisProps.xAxis}
        {sharedAxisProps.yAxis}
        {sharedAxisProps.tooltip}
        {chartTab === "MOIC" && <ReferenceLine y={1} stroke={chartPalette.refLine} strokeDasharray="4 4" label={{ value: "1.0x cost", position: "right", fill: chartPalette.tick, fontSize: 10 }} />}
        {chartTab === "Returns" && <ReferenceLine y={0} stroke={chartPalette.axis} />}
        <Area
          type="monotone"
          dataKey={selectedChartField}
          name={metricLabel}
          stroke={chartPalette.primary}
          strokeWidth={2.5}
          fill="url(#portfolioValueFill)"
          dot={{ r: isSinglePoint ? 7 : 4.5, fill: chartPalette.dotFill, stroke: chartPalette.primary, strokeWidth: 2.2 }}
          activeDot={{ r: 7, fill: chartPalette.primary, stroke: chartPalette.dotFill, strokeWidth: 2 }}
          connectNulls={false}
          isAnimationActive={false}
        />
      </AreaChart>
    );
  };
  const pipelineCounts = pipeline.reduce((counts, item) => {
    counts[item.stage] = (counts[item.stage] || 0) + 1;
    return counts;
  }, {});
  const pipelineBoxes = [
    ["sourced", "Sourced", "is-sourced"],
    ["under_review", "Under Review", "is-review"],
    ["due_diligence", "Due Diligence", "is-diligence"],
    ["term_sheet", "Term Sheet", "is-term"],
    ["invested", "Invested", "is-invested"],
  ];
  const pipelineCount = pipeline.reduce((sum, item) => sum + Number(item.stage !== "passed"), 0);
  const metrics = [
    { icon: "layers", value: currency(portfolio.total_invested), label: "Total Invested", detail: portfolio.total_invested == null ? "No investment transactions recorded" : "Investor-entered; unverified" },
    { icon: "chart", value: portfolio.active_investments ?? 0, label: "Active Investments", detail: portfolio.active_investments == null ? "No investment records" : "From recorded holdings" },
    { icon: "handshake", value: pipelineCount, label: "Deals in Pipeline", detail: pipeline.length ? "Persistent deal stages" : "No pipeline records" },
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
    <InvestorHeading eyebrow="> Investor Dashboard" title="Investor Dashboard" description="Track your portfolio, discover promising startups, and take smarter investment decisions."/>
    {error && <ErrorBanner message={error}/>}
    <section className="ff-investor-metric-grid" aria-label="Portfolio overview">
      {metrics.map((item) => <InvestorMetric key={item.label} {...item}/>) }
    </section>
    {portfolio.unverified_valuation_count > 0 && <p className="ff-investor-source-note">Portfolio values include {portfolio.unverified_valuation_count} latest investor-entered valuation(s) that have not been independently verified.</p>}
    <section className="ff-investor-dashboard-grid ff-investor-dashboard-primary">
      <InvestorCard
        title="Portfolio Performance"
        icon="trend"
        className="ff-investor-performance"
        action={
          <div className="ff-investor-seg-pills" role="tablist" aria-label="Portfolio performance metric">
            {["Value", "Returns", "MOIC"].map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={chartTab === item}
                className={chartTab === item ? "is-active" : ""}
                onClick={() => setChartTab(item)}
              >
                {item}
              </button>
            ))}
          </div>
        }
      >
        <div className="ff-investor-perf-range-bar">
          <div className="ff-investor-viz-pills" role="group" aria-label="Portfolio chart visualization type">
            {VIZ_OPTIONS.map((viz) => (
              <button
                key={viz}
                type="button"
                aria-pressed={chartViz === viz}
                className={chartViz === viz ? "is-active" : ""}
                onClick={() => setChartViz(viz)}
              >
                {viz}
              </button>
            ))}
          </div>
          <div className="ff-investor-perf-range-controls">
            <span className="ff-investor-perf-range-label">History range</span>
            <select
              className="ff-investor-range-select"
              value={perfRange}
              onChange={(event) => {
                const next = event.target.value;
                if (next === "custom") {
                  if (!perfStart && timelineBounds.min) setPerfStart(timelineBounds.min);
                  if (!perfEnd && timelineBounds.max) setPerfEnd(timelineBounds.max);
                }
                setPerfRange(next);
              }}
              aria-label="Portfolio date range"
            >
              <option value="all">All Time</option>
              <option value="12m">Last 12 Months</option>
              <option value="6m">Last 6 Months</option>
              <option value="custom">Custom Range</option>
            </select>
          </div>
        </div>
        {perfRange === "custom" && (
          <div className="ff-investor-custom-range" aria-label="Portfolio custom date range">
            <label>
              Start
              <input
                type="month"
                aria-label="Portfolio custom start month"
                value={perfStart}
                min={timelineBounds.min || undefined}
                max={timelineBounds.max || undefined}
                onChange={(e) => setPerfStart(e.target.value)}
              />
            </label>
            <label>
              End
              <input
                type="month"
                aria-label="Portfolio custom end month"
                value={perfEnd}
                min={timelineBounds.min || undefined}
                max={timelineBounds.max || undefined}
                onChange={(e) => setPerfEnd(e.target.value)}
              />
            </label>
          </div>
        )}
        {loading || timelineLoading ? (
          <LoadingInline />
        ) : dashboardFailed ? (
          <InvestorEmpty>Portfolio dashboard data is unavailable: {error}</InvestorEmpty>
        ) : timelineError ? (
          <InvestorEmpty>
            Portfolio history could not be loaded: {timelineError}
            <button type="button" className="ff-investor-inline-button" onClick={loadDashboard}>Retry</button>
          </InvestorEmpty>
        ) : perfRangeError ? (
          <InvestorEmpty>{perfRangeError}</InvestorEmpty>
        ) : !hasSelectedChartData ? (
          <InvestorEmpty>
            {timeline.length
              ? `No complete recorded ${chartTab.toLowerCase()} values are available for the selected date range.`
              : "No recorded investment or valuation history is available yet."}{" "}
            No values are synthesized or interpolated for months without data.
          </InvestorEmpty>
        ) : (
          <div className="ff-investor-chart" role="img" aria-label={`Recorded portfolio ${chartTab.toLowerCase()} as ${chartViz.toLowerCase()} chart`}>
            {isSinglePoint && (
              <>
                <p className="ff-investor-single-point-note" role="status">
                  Only one recorded month ({formatMonthShort(validChartPoints[0].period)}) exists in this range. Add more dated valuation or transaction records to view a trend; no values are fabricated or interpolated.
                </p>
                <div className="ff-investor-single-point-summary">
                  <span>
                    {formatMonthShort(validChartPoints[0].period)} {chartTab}:{" "}
                    <strong>
                      {chartTab === "MOIC"
                        ? `${Number(validChartPoints[0][selectedChartField]).toFixed(2)}x`
                        : currency(validChartPoints[0][selectedChartField])}
                    </strong>
                  </span>
                  <span>Invested: <strong>{currency(validChartPoints[0].invested)}</strong></span>
                  <span>Valuation: <strong>{currency(validChartPoints[0].valuation)}</strong></span>
                </div>
              </>
            )}
            <ResponsiveContainer width="100%" height={isSinglePoint ? 212 : 228}>
              {renderPerformanceChart()}
            </ResponsiveContainer>
            <p className="ff-investor-source-note">
              Based strictly on investor-entered, unverified transaction and valuation records. Months without records are omitted; no values are interpolated.
            </p>
          </div>
        )}
      </InvestorCard>
      <InvestorCard title="Portfolio Allocation" icon="chart" className="ff-investor-allocation">
        {loading ? <LoadingInline/> : dashboardFailed ? <InvestorEmpty>Portfolio dashboard data is unavailable: {error}</InvestorEmpty> : allocation.length ? <div className="ff-investor-allocation-body"><div className="ff-investor-chart ff-investor-donut"><ResponsiveContainer width="100%" height={175}><PieChart><Pie data={allocation} dataKey="value" nameKey="sector" innerRadius="54%" outerRadius="82%" paddingAngle={2}>{allocation.map((item, index) => <Cell key={item.sector} fill={chartColors[index % chartColors.length]}/>)}</Pie><Tooltip formatter={(value, name) => [currency(value), name]}/></PieChart></ResponsiveContainer></div><ul className="ff-investor-allocation-legend">{allocation.map((item, index) => <li key={item.sector}><span><i className="ff-investor-legend-dot" style={{ backgroundColor: chartColors[index % chartColors.length] }}/>{item.sector}</span><strong>{item.percent}%</strong></li>)}</ul></div> : <InvestorEmpty>Allocation is unavailable until active holdings have recorded valuations.</InvestorEmpty>}
      </InvestorCard>
      <InvestorCard title="AI Insights" icon="spark" className="ff-investor-insights" action={<span className="ff-investor-badge-soft">New</span>}>
        <div className="ff-investor-insights-body">
          {loading ? <LoadingInline/> : dashboardFailed ? <InvestorEmpty>Dashboard data is unavailable: {error}</InvestorEmpty> : matches.length ? <><ul className="ff-investor-insight-bullets">{matches.slice(0, 3).map((match) => <li key={match.startup_id}><span className="ff-investor-check-dot">✓</span><div><strong>{match.name} ({Number(match.compatibility_score).toFixed(0)}% thesis fit)</strong><small>{(match.reasons || []).join(" ") || "Matched investment criteria."}</small></div></li>)}</ul></> : <InvestorEmpty>{matchesError || "No persisted compatibility results are available yet. Open Discover to refresh matches."}</InvestorEmpty>}
          <Link className="ff-investor-insights-cta" to="/investor/agents">Get Full AI Insights →</Link>
        </div>
      </InvestorCard>
    </section>
    <section className="ff-investor-dashboard-grid ff-investor-dashboard-bento">
      <InvestorCard title="Deal Pipeline" icon="filter" className="ff-investor-pipeline-card" action={<Link className="ff-investor-text-link" to="/investor/discover">View All Deals →</Link>}>
        {loading ? <LoadingInline/> : dashboardFailed ? <InvestorEmpty>Dashboard data is unavailable: {error}</InvestorEmpty> : (
          <div className="ff-investor-pipeline-tiles">
            {pipelineBoxes.map(([key, label, cls]) => (
              <div className={`ff-investor-pipeline-tile ${cls}`} key={key}>
                <strong>{pipelineCounts[key] ?? 0}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
        )}
      </InvestorCard>
      <InvestorCard title="Key Metrics" icon="chart" className="ff-investor-key-metrics-card">
        {loading ? <LoadingInline/> : dashboardFailed ? <InvestorEmpty>Dashboard data is unavailable: {error}</InvestorEmpty> : <dl className="ff-investor-metrics-list">{[["IRR (Annualized)", portfolio.irr == null ? "Unavailable" : `${(portfolio.irr * 100).toFixed(2)}%`], ["Realized Returns", currency(portfolio.realized_returns)], ["Unrealized Returns", currency(portfolio.unrealized_returns)], ["Portfolio Valuation", currency(portfolio.current_valuation)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd className={value !== "Unavailable" ? "is-pill" : undefined}>{value}</dd></div>)}</dl>}
      </InvestorCard>
      <InvestorCard title="Watchlist" icon="file" className="ff-investor-watchlist-card" action={<Link className="ff-investor-text-link" to="/investor/discover">View All →</Link>}>
        {loading ? <LoadingInline/> : dashboardFailed ? <InvestorEmpty>Dashboard data is unavailable: {error}</InvestorEmpty> : watchlist.length ? <ul className="ff-investor-entity-list">{watchlist.slice(0, 5).map((item) => <li key={item.id}><span className="ff-investor-entity-mark">{(item.startup_name || "S").slice(0, 1).toUpperCase()}</span><div className="ff-investor-entity-info"><strong>{item.startup_name}</strong><small>{item.subsector || "FinTech"} · {(item.stage || "").replaceAll("_", " ")}</small></div><button className="ff-investor-inline-button" type="button" disabled={removing === item.startup_id} onClick={() => removeSavedStartup(item.startup_id)}>{removing === item.startup_id ? "…" : "Remove"}</button></li>)}</ul> : <InvestorEmpty>No startups are saved to your watchlist yet.</InvestorEmpty>}
      </InvestorCard>
      <InvestorCard title="Recent Activity" icon="calendar" className="ff-investor-activity-card" action={<Link className="ff-investor-text-link" to="/investor/portfolio">View All →</Link>}>
        {loading ? <LoadingInline/> : dashboard?.recent_activity?.length ? <ul className="ff-investor-activity-list">{dashboard.recent_activity.slice(0, 4).map((item) => <li key={`${item.activity_type}-${item.id}`}><strong>{item.title}</strong><small>{item.body}</small><time>{new Date(item.created_at).toLocaleDateString()}</time></li>)}</ul> : <InvestorEmpty>{dashboard?.activity_status === "unavailable" ? <>Activity could not be loaded. <button type="button" className="ff-investor-inline-button" onClick={loadDashboard}>Retry</button> to check the account activity feed.</> : "No investor activity has been recorded yet."}</InvestorEmpty>}
      </InvestorCard>
      <InvestorCard title="Top Portfolio Companies" icon="layers" className="ff-investor-top-companies-card" action={<Link className="ff-investor-text-link" to="/investor/portfolio">View Portfolio →</Link>}>
        {loading ? <LoadingInline/> : dashboardFailed ? <InvestorEmpty>Dashboard data is unavailable: {error}</InvestorEmpty> : holdings.length ? <ul className="ff-investor-entity-list">{holdings.slice(0, 4).map((item) => <li key={item.startup_id}><span className="ff-investor-entity-mark">{(item.startup_name || "C").slice(0, 1).toUpperCase()}</span><div className="ff-investor-entity-info"><strong>{item.startup_name}</strong><small>{item.subsector || "Sector unavailable"} · {(item.stage || "Stage unavailable").replaceAll("_", " ")}</small></div><strong className="ff-investor-entity-val">{currency(item.current_valuation)}</strong></li>)}</ul> : <InvestorEmpty>No holdings are associated with recorded investment transactions. Sales uploads are company operating evidence and are not portfolio returns.</InvestorEmpty>}
      </InvestorCard>
    </section>
    {dashboard?.company_evidence?.status !== "empty" && <InvestorCard title="Company Operating Evidence" icon="chart" className="ff-investor-operating-evidence"><p>{dashboard?.company_evidence?.company_name || "Uploaded company evidence"} · {dashboard?.company_evidence?.status || "Unavailable"}</p>{dashboard?.company_evidence?.monthly_sales?.length ? <><strong>{currency(dashboard.company_evidence.metrics?.reported_sales_total)} reported sales across {dashboard.company_evidence.monthly_sales.length} periods</strong><p className="ff-investor-source-note">{dashboard.company_evidence.analysis_disclaimer}</p></> : <InvestorEmpty>{dashboard?.company_evidence?.reason || "No monthly sales data is available."}</InvestorEmpty>}{dashboard?.company_evidence?.testimonial_count > 0 && <p>{dashboard.company_evidence.testimonial_count} customer statement(s), unverified and private to this account.</p>}<Link to="/investor/fundability">Open company evidence analysis →</Link></InvestorCard>}
    {dashboard?.portfolio_disclaimer && <p className="ff-investor-source-note">{dashboard.portfolio_disclaimer}</p>}
  </main>;
}
