import { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { request } from "../api/client.js";
import ErrorBanner from "../components/ErrorBanner.jsx";
import { LoadingInline } from "../components/LoadingState.jsx";
import { INVESTOR_NAVIGATION } from "../app/workspacePaths.js";

export default function InvestorWorkspaceLayout() {
  const [companyData, setCompanyData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refreshCompanyData = useCallback(async () => {
    try {
      setCompanyData(await request("/investors/me/company-data"));
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshCompanyData();
  }, [refreshCompanyData]);

  const uploadedCount = [
    Boolean(companyData?.company_details?.available),
    Boolean(companyData?.sales?.record_count >= 2),
    Boolean(companyData?.testimonials?.record_count >= 1),
  ].filter(Boolean).length;

  return (
    <div className="investor-shell">
      <aside className="investor-sidebar" aria-label="Investor workspace">
        <div className="investor-sidebar-heading">
          <span className="eyebrow">INVESTOR WORKSPACE</span>
          <strong>{companyData?.company_details?.company_name || "Company analysis"}</strong>
          <small className="muted">
            {loading ? "Checking documents…" : `${uploadedCount}/3 evidence inputs uploaded`}
          </small>
        </div>
        <nav className="investor-sidebar-nav" aria-label="Investor pages">
          {INVESTOR_NAVIGATION.map((item) => {
            if (item.requiresCompanyPdf && !companyData?.dashboard_enabled) {
              return (
                <span
                  className="investor-nav-link is-disabled"
                  aria-disabled="true"
                  title="Upload the required company-details PDF under Company Documents to unlock."
                  key={item.route}
                >
                  <span aria-hidden="true">{item.icon}</span>
                  {item.label}
                  <small>{loading ? "Checking…" : "PDF required"}</small>
                </span>
              );
            }
            return (
              <NavLink
                className={({ isActive }) => `investor-nav-link${isActive ? " is-active" : ""}`}
                to={`/investor/${item.route}`}
                key={item.route}
              >
                <span aria-hidden="true">{item.icon}</span>
                {item.label}
              </NavLink>
            );
          })}
        </nav>
        <div className="investor-sidebar-note">
          Uploaded files are private to your account. Reported-data calculations are descriptive, not forecasts.
        </div>
      </aside>
      <div className="investor-content">
        {loading && <div className="investor-content-loading"><LoadingInline /></div>}
        {error && <ErrorBanner message={error} />}
        <Outlet context={{ companyData, loading, refreshCompanyData }} />
      </div>
    </div>
  );
}
