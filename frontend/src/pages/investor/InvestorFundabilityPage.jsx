import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";

export default function InvestorFundabilityPage() {
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    request("/investors/me/fundability")
      .then(setAnalysis)
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);

  const derived = analysis?.derived_metrics;
  const coverage = analysis?.data_coverage;
  const readiness = analysis?.readiness_summary;

  return (
    <main className="investor-page">
      <p className="eyebrow">FUNDABILITY</p>
      <h1>Evidence-based assessment</h1>
      <p className="muted">
        Inspect source-reported figures, transparent derived calculations, evidence readiness,
        data caveats, and practical recommendations. Descriptive metrics are never presented as
        predictive funding probabilities.
      </p>
      {error && <ErrorBanner message={error} />}
      {loading && <LoadingInline />}
      {analysis && (
        <>
          <section className="panel">
            <p className="eyebrow">PREDICTIVE MODEL STATUS</p>
            <h2>Predictive fundability score: Unavailable</h2>
            <p>{analysis.model_limitation}</p>
            <div className="investor-metric-grid">
              <article className="investor-metric-card">
                <span className="eyebrow">PREDICTED PROBABILITY</span>
                <strong>Unavailable</strong>
                <small>Requires validated historical funding-outcome model</small>
              </article>
              <article className="investor-metric-card">
                <span className="eyebrow">VALIDATION ACCURACY</span>
                <strong>Unavailable</strong>
                <small>No held-out historical dataset evaluated</small>
              </article>
              <article className="investor-metric-card">
                <span className="eyebrow">EVIDENCE READINESS</span>
                <strong>{readiness ? `${readiness.present_count}/${readiness.required_count}` : "—"}</strong>
                <small>Completeness only · not a prediction</small>
              </article>
            </div>
          </section>

          {readiness && (
            <section className="panel">
              <p className="eyebrow">EVIDENCE COMPLETENESS (DISTINCT FROM PREDICTION)</p>
              <h2>Diligence evidence checklist</h2>
              <ul className="evidence-list">
                {readiness.items.map((item) => (
                  <li key={item.key}>
                    <span aria-hidden="true">{item.present ? "✓" : "○"}</span>
                    <strong>{item.label}:</strong> {item.note}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {analysis.metrics ? (
            <>
              <section className="panel">
                <p className="eyebrow">SOURCE-REPORTED METRICS</p>
                <h2>{analysis.company_name || "Uploaded Company"} — Reported values</h2>
                <p className="muted">
                  Direct totals and averages reported in{" "}
                  <code>{analysis.source_reported_metrics?.sales_filename}</code> and{" "}
                  <code>{analysis.source_reported_metrics?.testimonials_filename}</code>.
                </p>
                <div className="investor-metric-grid">
                  <article className="investor-metric-card">
                    <span className="eyebrow">SALES TOTAL</span>
                    <strong>{analysis.metrics.reported_sales_total.toLocaleString("en-IN")} {analysis.metrics.revenue_unit}</strong>
                    <small>{analysis.metrics.period_count} periods · {analysis.metrics.first_period} to {analysis.metrics.last_period}</small>
                  </article>
                  {analysis.metrics.reported_transactions_total !== undefined && (
                    <article className="investor-metric-card">
                      <span className="eyebrow">TRANSACTIONS</span>
                      <strong>{analysis.metrics.reported_transactions_total.toLocaleString("en-IN")}</strong>
                      <small>Sum of uploaded periods</small>
                    </article>
                  )}
                  {analysis.metrics.reported_new_customers_total !== undefined && (
                    <article className="investor-metric-card">
                      <span className="eyebrow">NEW CUSTOMERS</span>
                      <strong>{analysis.metrics.reported_new_customers_total.toLocaleString("en-IN")}</strong>
                      <small>Sum of uploaded periods</small>
                    </article>
                  )}
                  {analysis.metrics.reported_churned_customers_total !== undefined && (
                    <article className="investor-metric-card">
                      <span className="eyebrow">CHURNED CUSTOMERS</span>
                      <strong>{analysis.metrics.reported_churned_customers_total.toLocaleString("en-IN")}</strong>
                      <small>Sum of uploaded periods</small>
                    </article>
                  )}
                  {analysis.metrics.average_reported_retention_percent !== undefined && (
                    <article className="investor-metric-card">
                      <span className="eyebrow">AVG REPORTED RETENTION</span>
                      <strong>{analysis.metrics.average_reported_retention_percent}%</strong>
                      <small>Mean of uploaded period rates</small>
                    </article>
                  )}
                  {analysis.metrics.average_reported_monthly_churn_percent !== undefined && (
                    <article className="investor-metric-card">
                      <span className="eyebrow">AVG MONTHLY CHURN</span>
                      <strong>{analysis.metrics.average_reported_monthly_churn_percent}%</strong>
                      <small>Mean of uploaded period rates</small>
                    </article>
                  )}
                  {analysis.metrics.average_reported_revenue_per_transaction !== undefined && (
                    <article className="investor-metric-card">
                      <span className="eyebrow">REVENUE / TRANSACTION</span>
                      <strong>{analysis.metrics.average_reported_revenue_per_transaction.toLocaleString("en-IN")} {analysis.metrics.revenue_unit}</strong>
                      <small>Mean of uploaded period values</small>
                    </article>
                  )}
                  {analysis.metrics.average_reported_revenue_per_active_customer !== undefined && (
                    <article className="investor-metric-card">
                      <span className="eyebrow">REVENUE / ACTIVE CUSTOMER</span>
                      <strong>{analysis.metrics.average_reported_revenue_per_active_customer.toLocaleString("en-IN")} {analysis.metrics.revenue_unit}</strong>
                      <small>Mean of uploaded period values</small>
                    </article>
                  )}
                  {analysis.metrics.latest_reported_active_customers !== undefined && (
                    <article className="investor-metric-card">
                      <span className="eyebrow">LATEST ACTIVE CUSTOMERS</span>
                      <strong>{analysis.metrics.latest_reported_active_customers.toLocaleString("en-IN")}</strong>
                      <small>Last uploaded period ({analysis.metrics.last_period})</small>
                    </article>
                  )}
                  <article className="investor-metric-card">
                    <span className="eyebrow">CUSTOMER STATEMENTS</span>
                    <strong>{analysis.metrics.testimonial_count}</strong>
                    <small>Count only; unverified</small>
                  </article>
                </div>
              </section>

              {derived && (
                <section className="panel">
                  <p className="eyebrow">DERIVED METRICS &amp; ASSUMPTIONS</p>
                  <h2>Arithmetic derivations</h2>
                  <div className="investor-metric-grid">
                    {Object.entries(derived).map(([key, item]) => (
                      <article className="investor-metric-card" key={key}>
                        <span className="eyebrow">{key.replaceAll("_", " ").toUpperCase()}</span>
                        <strong>
                          {item.value === null || item.value === undefined
                            ? "Unavailable"
                            : `${typeof item.value === "number" ? item.value.toLocaleString("en-IN") : item.value} ${item.unit || ""}`}
                        </strong>
                        <small>{item.basis}</small>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {analysis.explainable_factors?.length > 0 && (
                <section className="panel">
                  <p className="eyebrow">EXPLAINABLE FACTORS</p>
                  <h2>Observed descriptive signals</h2>
                  <div className="matches-list">
                    {analysis.explainable_factors.map((factor) => (
                      <article className="match-card" key={factor.factor}>
                        <div>
                          <strong>{factor.factor}</strong>
                          <span>{factor.signal}</span>
                        </div>
                        <p style={{ margin: "6px 0" }}>{factor.evidence}</p>
                        <small className="muted">Caveat: {factor.caveat}</small>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {coverage?.caveats?.length > 0 && (
                <section className="panel">
                  <p className="eyebrow">SOURCE &amp; DATA CAVEATS</p>
                  <h2>Coverage and limitations</h2>
                  <ul className="evidence-list">
                    {coverage.caveats.map((caveat) => (
                      <li key={caveat}><span aria-hidden="true">!</span>{caveat}</li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          ) : (
            <section className="panel">
              <p className="eyebrow">MISSING INPUTS</p>
              <h2>Analysis requires all three company inputs</h2>
              <ul className="evidence-list">
                {analysis.missing_inputs.map((input) => <li key={input}><span aria-hidden="true">○</span>{input}</li>)}
              </ul>
              <Link className="button button-outline" style={{ marginTop: 14 }} to="/investor/documents">Upload missing documents</Link>
            </section>
          )}

          {(analysis.structured_recommendations?.length > 0 || analysis.recommendations?.length > 0) && (
            <section className="panel">
              <p className="eyebrow">PRACTICAL RECOMMENDATIONS</p>
              <h2>Actions linked to submitted evidence</h2>
              <div className="matches-list">
                {(analysis.structured_recommendations || []).map((rec) => (
                  <article className="match-card" key={rec.id}>
                    <div>
                      <strong>{rec.title}</strong>
                      <span>{rec.priority} priority</span>
                    </div>
                    <p style={{ margin: "6px 0" }}>{rec.detail}</p>
                    <small>
                      Motivating evidence: <code>{rec.motivating_evidence}</code> ·{" "}
                      <Link className="text-link" to={rec.action_route}>Open workspace action →</Link>
                    </small>
                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
