import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";

export default function InvestorDashboard() {
  const { companyData, loading: loadingCompanyData } = useOutletContext();
  const [analysis, setAnalysis] = useState(null);
  const [analysisError, setAnalysisError] = useState("");
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);
  const [matches, setMatches] = useState([]);
  const [matchesError, setMatchesError] = useState("");
  const [matchesLoading, setMatchesLoading] = useState(false);
  const [selectedStartup, setSelectedStartup] = useState(null);
  const [testimonialPage, setTestimonialPage] = useState(0);

  useEffect(() => {
    if (!companyData?.dashboard_enabled) return;
    let active = true;
    setLoadingAnalysis(true);
    request("/investors/me/fundability")
      .then((result) => {
        if (active) {
          setAnalysis(result);
          setAnalysisError("");
        }
      })
      .catch((requestError) => {
        if (active) {
          setAnalysis(null);
          setAnalysisError(requestError.message);
        }
      })
      .finally(() => {
        if (active) setLoadingAnalysis(false);
      });
    return () => {
      active = false;
    };
  }, [companyData?.dashboard_enabled, companyData?.sales?.uploaded_at, companyData?.testimonials?.uploaded_at]);

  async function loadMatches() {
    setMatchesLoading(true);
    setMatchesError("");
    try {
      const result = await request("/matches");
      setMatches(result.matches || []);
    } catch (error) {
      setMatchesError(error.message);
    } finally {
      setMatchesLoading(false);
    }
  }

  async function inspectStartup(startupId) {
    setMatchesError("");
    try {
      setSelectedStartup(await request(`/startups/${startupId}`));
    } catch (error) {
      setMatchesError(error.message);
    }
  }

  if (loadingCompanyData && !companyData) {
    return <main className="investor-page"><LoadingInline /></main>;
  }

  if (!companyData?.dashboard_enabled) {
    return (
      <main className="investor-page">
        <p className="eyebrow">INVESTOR DASHBOARD · LOCKED</p>
        <h1>Upload your company details to unlock the dashboard.</h1>
        <p className="muted">
          The company-details PDF is required before investor company metrics are shown. Sales
          and customer feedback charts remain locked until validated data has been uploaded.
        </p>
        <Link className="button" to="/investor/documents">Go to Company Documents</Link>
      </main>
    );
  }

  const metrics = analysis?.metrics;
  const salesRows = companyData.sales?.rows || [];
  const hasRetentionSeries = salesRows.some((row) => row.retention_rate != null);
  const testimonialItems = companyData.testimonials?.items || [];
  const pageItems = testimonialItems.slice(testimonialPage * 3, testimonialPage * 3 + 3);

  return (
    <main className="investor-page">
      <p className="eyebrow">INVESTOR DASHBOARD</p>
      <h1>{companyData.company_details.company_name}</h1>
      <p className="muted">
        Metrics and charts below are generated exclusively from your validated uploads. Unverified
        self-reported files are never presented as audited benchmarks or funding predictions.
      </p>

      <section className="investor-metric-grid" aria-label="Company data availability">
        <article className="investor-metric-card">
          <span className="eyebrow">COMPANY DETAILS PDF</span>
          <strong>{companyData.company_details.filename}</strong>
          <small>Required PDF · uploaded</small>
        </article>
        <article className="investor-metric-card">
          <span className="eyebrow">SALES HISTORY</span>
          <strong>{companyData.sales?.record_count ?? "Locked"}</strong>
          <small>{companyData.sales ? `Reported periods (${companyData.sales.filename})` : "Upload a validated sales CSV"}</small>
        </article>
        <article className="investor-metric-card">
          <span className="eyebrow">CUSTOMER FEEDBACK</span>
          <strong>{companyData.testimonials?.record_count ?? "Locked"}</strong>
          <small>{companyData.testimonials ? `Uploaded statements (${companyData.testimonials.filename})` : "Upload testimonials"}</small>
        </article>
      </section>

      <section className="panel investor-analysis-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">UPLOADED-DATA SUMMARY</p>
            <h2>Evidence-backed company metrics</h2>
          </div>
          <Link className="text-link" to="/investor/fundability">View fundability &amp; caveats →</Link>
        </div>
        {analysisError && <ErrorBanner message={analysisError} />}
        {loadingAnalysis ? <LoadingInline /> : metrics ? (
          <>
            <div className="investor-metric-grid">
              <article className="investor-metric-card">
                <span className="eyebrow">REPORTED SALES TOTAL</span>
                <strong>{metrics.reported_sales_total.toLocaleString("en-IN")} {metrics.revenue_unit}</strong>
                <small>{metrics.period_count} periods · {metrics.first_period} to {metrics.last_period}</small>
              </article>
              <article className="investor-metric-card">
                <span className="eyebrow">FIRST-TO-LAST CHANGE</span>
                <strong>{metrics.change_first_to_last_percent !== null ? `${metrics.change_first_to_last_percent}%` : "Unavailable"}</strong>
                <small>Arithmetic comparison, not a forecast</small>
              </article>
              {metrics.reported_transactions_total !== undefined && (
                <article className="investor-metric-card">
                  <span className="eyebrow">REPORTED TRANSACTIONS</span>
                  <strong>{metrics.reported_transactions_total.toLocaleString("en-IN")}</strong>
                  <small>Sum of uploaded periods</small>
                </article>
              )}
              {metrics.latest_reported_active_customers !== undefined && (
                <article className="investor-metric-card">
                  <span className="eyebrow">LATEST ACTIVE CUSTOMERS</span>
                  <strong>{metrics.latest_reported_active_customers.toLocaleString("en-IN")}</strong>
                  <small>Last uploaded period ({metrics.last_period})</small>
                </article>
              )}
              {metrics.average_reported_retention_percent !== undefined && (
                <article className="investor-metric-card">
                  <span className="eyebrow">AVG REPORTED RETENTION</span>
                  <strong>{metrics.average_reported_retention_percent}%</strong>
                  <small>Mean of uploaded period rates</small>
                </article>
              )}
            </div>

            <div className="two-column" style={{ marginTop: 18 }}>
              <div className="ff-bento-card">
                <div className="ff-card-head">
                  <div>
                    <h3>Uploaded Sales by Period</h3>
                    <p className="ff-card-sub">Source: {companyData.sales.filename}</p>
                  </div>
                  <span className="pill">{metrics.revenue_unit}</span>
                </div>
                <div className="chart-wrap">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={salesRows}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf0ed" />
                      <XAxis dataKey="period" tick={{ fontSize: 10, fill: "#6c7772" }} />
                      <YAxis tick={{ fontSize: 10, fill: "#6c7772" }} />
                      <Tooltip formatter={(val) => [Number(val).toLocaleString("en-IN"), "Reported Revenue"]} />
                      <Bar dataKey="revenue" fill="#18382f" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="ff-bento-card">
                <div className="ff-card-head">
                  <div>
                    <h3>Customer Retention Trend</h3>
                    <p className="ff-card-sub">Source: {companyData.sales.filename}</p>
                  </div>
                  <span className="ff-pink-badge">
                    {hasRetentionSeries ? `${metrics.average_reported_retention_percent ?? "—"}% avg` : "Not in CSV"}
                  </span>
                </div>
                {hasRetentionSeries ? (
                  <div className="chart-wrap">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={salesRows}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1e8ec" />
                        <XAxis dataKey="period" tick={{ fontSize: 10, fill: "#6c7772" }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: "#6c7772" }} tickFormatter={(v) => `${v}%`} />
                        <Tooltip formatter={(val) => [`${val}%`, "Retention Rate"]} />
                        <Area type="monotone" dataKey="retention_rate" stroke="#e05288" fill="#fcebf2" strokeWidth={2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="empty-state">
                    Retention rate column was not supplied in {companyData.sales.filename}. Add a{" "}
                    <code>Customer_Retention_Rate</code> column to render this chart.
                  </div>
                )}
              </div>
            </div>

            {testimonialItems.length > 0 && (
              <div style={{ marginTop: 18 }}>
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">CUSTOMER STATEMENTS ({testimonialItems.length})</p>
                    <h3>Uploaded customer feedback</h3>
                  </div>
                  {testimonialItems.length > 3 && (
                    <div className="button-row">
                      <button
                        type="button"
                        className="button button-outline button-small"
                        disabled={testimonialPage === 0}
                        onClick={() => setTestimonialPage((p) => Math.max(0, p - 1))}
                      >
                        ← Previous
                      </button>
                      <button
                        type="button"
                        className="button button-outline button-small"
                        disabled={(testimonialPage + 1) * 3 >= testimonialItems.length}
                        onClick={() => setTestimonialPage((p) => p + 1)}
                      >
                        Next →
                      </button>
                    </div>
                  )}
                </div>
                <div className="ff-three-cols" style={{ marginTop: 10 }}>
                  {pageItems.map((text, idx) => (
                    <article className="ff-quote-card" key={`${testimonialPage}-${idx}`}>
                      <p className="ff-quote-body">“{text}”</p>
                      <small className="muted">
                        Source: {companyData.testimonials.filename} · User-supplied, unverified
                      </small>
                    </article>
                  ))}
                </div>
              </div>
            )}

            <p className="investor-data-disclaimer">
              All values reflect user-uploaded files and direct arithmetic only. They are not market
              benchmarks, predictive probabilities, or audited verifications.
            </p>
          </>
        ) : (
          <div className="investor-locked-card">
            <strong>Sales and customer feedback analysis is locked.</strong>
            <p>
              Upload both a validated sales CSV (at least 2 dated periods) and customer testimonials
              to unlock charts and metrics. Your company-details PDF alone is stored without text extraction.
            </p>
            <Link className="button button-outline button-small" to="/investor/documents">
              Upload company documents
            </Link>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">DEAL DISCOVERY</p>
            <h2>Investor thesis matches</h2>
          </div>
          <button className="button button-outline button-small" onClick={loadMatches} disabled={matchesLoading}>
            {matchesLoading ? "Loading…" : "Refresh matches"}
          </button>
        </div>
        <p className="muted">
          Matches rank consented public founder profiles against the thesis preferences saved in your Profile.
          Compatibility describes mandate alignment, not investment likelihood.
        </p>
        {matchesError && <ErrorBanner message={matchesError} />}
        {matches.length > 0 ? (
          <div className="matches-list">
            {matches.map((match) => (
              <article className="match-card" key={match.startup_id}>
                <div>
                  <button
                    type="button"
                    className="match-name"
                    onClick={() => inspectStartup(match.startup_id)}
                  >
                    {match.name || match.startup_id}
                  </button>
                  <span>{match.compatibility_score}/100 fit</span>
                </div>
                <p className="muted" style={{ margin: "4px 0" }}>
                  {[match.stage?.replaceAll("_", " "), match.subsector, match.geography, match.raise_amount ? `₹${match.raise_amount} Cr` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p>{match.reasons.join(" · ") || "No matching reasons returned."}</p>
                <small>{match.disclaimer}</small>
              </article>
            ))}
          </div>
        ) : (
          <p className="empty-state">No matching startups loaded. Save preferences in Profile and refresh to check eligible public profiles.</p>
        )}
        {selectedStartup && (
          <div className="selected-startup" role="region" aria-label="Selected startup summary">
            <strong>{selectedStartup.name}</strong>
            <p style={{ margin: "6px 0" }}>
              {selectedStartup.stage?.replaceAll("_", " ")} · {selectedStartup.subsector} · {selectedStartup.geography}
              {selectedStartup.raise_amount ? ` · Target raise ₹${selectedStartup.raise_amount} Cr` : ""}
            </p>
            {selectedStartup.thesis && <p style={{ margin: 0 }}>{selectedStartup.thesis}</p>}
          </div>
        )}
      </section>
    </main>
  );
}
