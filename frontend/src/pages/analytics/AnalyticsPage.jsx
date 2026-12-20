import { useEffect, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import Feature from "../../components/Feature.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import DashboardLayout from "../../layouts/DashboardLayout.jsx";

export default function AnalyticsPage() {
  const { role } = useAuth();
  const [companyData, setCompanyData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const endpoint = role === "investor" ? "/investors/me/company-data" : "/founders/me/company-data";
    request(endpoint)
      .then(setCompanyData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [role]);

  const series = (companyData?.sales?.monthly_series || []).map((row) => ({
    month: row.month,
    revenue: Number(row.revenue || 0),
  }));

  return (
    <DashboardLayout
      eyebrow="ANALYTICS & CONTEXT"
      title="Numbers with proper context."
      intro="Charts here reflect only dated, uploaded records from your account. No sample or synthetic market figures are shown."
    >
      {error && <ErrorBanner message={error} />}
      <div className="two-column">
        <section className="panel">
          <p className="eyebrow">UPLOADED SALES SERIES</p>
          <h2>Monthly revenue from your CSV</h2>
          {loading ? (
            <LoadingInline />
          ) : series.length === 0 ? (
            <div className="empty-state">
              No dated sales records uploaded yet. Upload a company sales CSV in Documents / Company Data to view your monthly revenue chart.
            </div>
          ) : (
            <div className="chart-wrap analytics-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series}>
                  <CartesianGrid stroke="#e8ece8" vertical={false} />
                  <XAxis dataKey="month" />
                  <YAxis />
                  <Tooltip />
                  <Area dataKey="revenue" stroke="#24735f" fill="#d9ebe4" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
          <small>
            {companyData?.sales?.filename
              ? `Source: ${companyData.sales.filename} (${companyData.sales.record_count} rows)`
              : "No external market feed connected."}
          </small>
        </section>
        <section className="panel">
          <p className="eyebrow">SOURCES</p>
          <h2>Data source log</h2>
          {companyData?.sales?.filename || companyData?.testimonials?.filename ? (
            <ul className="matches-list">
              {companyData?.sales?.filename && (
                <li className="match-card">
                  <strong>{companyData.sales.filename}</strong>
                  <span>Sales CSV · {companyData.sales.record_count} records</span>
                </li>
              )}
              {companyData?.testimonials?.filename && (
                <li className="match-card">
                  <strong>{companyData.testimonials.filename}</strong>
                  <span>Customer statements · {companyData.testimonials.record_count} records</span>
                </li>
              )}
            </ul>
          ) : (
            <div className="empty-state">
              No uploaded datasets recorded yet. When uploaded, each source file and record count is listed here.
            </div>
          )}
        </section>
      </div>
      <div className="feature-grid compact-grid">
        <Feature title="Source-backed metrics" text="Every figure traces directly to your uploaded CSV or portfolio records." icon="⌕" />
        <Feature title="Dated periods" text="Monthly series are grouped strictly by recorded transaction dates without interpolation." icon="◷" />
        <Feature title="Plain-spoken assistant" text="Won’t guess market numbers or give pushy financial advice." icon="✳" />
      </div>
    </DashboardLayout>
  );
}
