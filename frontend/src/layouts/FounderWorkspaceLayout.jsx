import { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { request } from "../api/client.js";
import ErrorBanner from "../components/ErrorBanner.jsx";
import { LoadingInline } from "../components/LoadingState.jsx";
import { FOUNDER_NAVIGATION, WORKSPACE_ROUTES } from "../app/workspacePaths.js";
import { hasCompleteFounderProfile, hasRequiredFounderDocuments } from "../pages/founder/founderOnboarding.js";

export default function FounderWorkspaceLayout() {
  const [startupDraft, setStartupDraft] = useState(null);
  const [requiredConsent, setRequiredConsent] = useState(null);
  const [onboarding, setOnboarding] = useState({ loading: true, error: "", profile: null, decks: [], startupIdea: null });
  const location = useLocation();

  const refreshOnboarding = useCallback(async () => {
    setOnboarding((current) => ({ ...current, loading: true, error: "" }));
    try {
      const [profile, decks, startupIdea] = await Promise.all([
        request("/founders/me/profile"),
        request("/pitch-decks"),
        request("/founders/me/startup-idea"),
      ]);
      setOnboarding({ loading: false, error: "", profile, decks, startupIdea });
      return { profile, decks, startupIdea };
    } catch (error) {
      setOnboarding((current) => ({ ...current, loading: false, error: error.message }));
      throw error;
    }
  }, []);

  useEffect(() => {
    refreshOnboarding().catch(() => {});
  }, [refreshOnboarding]);

  const profileComplete = hasCompleteFounderProfile(onboarding.profile);
  const documentsComplete = hasRequiredFounderDocuments(onboarding.decks, onboarding.startupIdea);
  const dashboardUnlocked = profileComplete && documentsComplete;
  const completedSteps = Number(profileComplete) + Number(documentsComplete);

  return (
    <div className="investor-shell founder-shell">
      <aside className="investor-sidebar founder-sidebar" aria-label="Founder workspace">
        <div className="investor-sidebar-heading">
          <span className="eyebrow">FOUNDER WORKSPACE</span>
          <strong>{onboarding.profile?.startup?.name || "Your startup profile"}</strong>
          <small className="muted">
            {onboarding.loading ? "Checking onboarding…" : `${completedSteps}/2 onboarding steps complete`}
          </small>
        </div>
        <nav className="investor-sidebar-nav" aria-label="Founder pages">
          {FOUNDER_NAVIGATION.map((item) => item.route === WORKSPACE_ROUTES.founder.dashboard && !dashboardUnlocked ? (
            <span className="investor-nav-link is-disabled" aria-disabled="true" key={item.route} title={
              profileComplete ? "Upload a pitch deck and startup-idea PDF to unlock" : "Complete your founder and startup profile to unlock"
            }>
              <span aria-hidden="true">{item.icon}</span>
              {item.label} <small>Locked</small>
            </span>
          ) : (
            <NavLink
              className={({ isActive }) => `investor-nav-link${isActive ? " is-active" : ""}`}
              to={`/founder/${item.route}`}
              end={item.end}
              key={item.route}
            >
              <span aria-hidden="true">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="investor-sidebar-note">
          Your company details stay private unless you opt in to investor discovery.
        </div>
      </aside>
      <div className="investor-content">
        {onboarding.error && !location.pathname.endsWith("/dashboard") && (
          <div className="investor-page">
            <ErrorBanner message={onboarding.error} />
            <button type="button" className="button button-small" onClick={() => refreshOnboarding().catch(() => {})}>
              Retry onboarding check
            </button>
          </div>
        )}
        {onboarding.loading && location.pathname.endsWith("/dashboard") ? (
          <main className="investor-page"><LoadingInline /></main>
        ) : (
          <Outlet context={{
            startupDraft, setStartupDraft, requiredConsent, setRequiredConsent,
            onboarding, refreshOnboarding, dashboardUnlocked,
          }} />
        )}
      </div>
    </div>
  );
}
