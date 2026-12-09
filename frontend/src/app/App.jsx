import { Link, Navigate, Route, Routes, useOutletContext } from "react-router-dom";
import { AuthProvider, RequireAuth } from "../context/AuthContext.jsx";
import SiteLayout from "../layouts/SiteLayout.jsx";
import AnalyticsPage from "../pages/analytics/AnalyticsPage.jsx";
import Login from "../pages/auth/Login.jsx";
import Register from "../pages/auth/Register.jsx";
import FounderDashboard from "../pages/founder/FounderDashboard.jsx";
import PitchDeckPage from "../pages/founder/PitchDeckPage.jsx";
import FounderWorkspaceLayout from "../layouts/FounderWorkspaceLayout.jsx";
import FounderProfilePage from "../pages/founder/FounderProfilePage.jsx";
import FounderInvestorNavigator from "../pages/founder/FounderInvestorNavigator.jsx";
import FounderSettingsPage from "../pages/founder/FounderSettingsPage.jsx";
import { getFounderOnboardingDestination } from "../pages/founder/founderOnboarding.js";
import { LoadingInline } from "../components/LoadingState.jsx";
import ErrorBanner from "../components/ErrorBanner.jsx";
import InvestorDashboard from "../pages/investor/InvestorDashboard.jsx";
import InvestorAgentPage from "../pages/investor/InvestorAgentPage.jsx";
import InvestorCompanyDataPage from "../pages/investor/InvestorCompanyDataPage.jsx";
import InvestorFundabilityPage from "../pages/investor/InvestorFundabilityPage.jsx";
import InvestorProfilePage from "../pages/investor/InvestorProfilePage.jsx";
import InvestorSupportPage from "../pages/investor/InvestorSupportPage.jsx";
import InvestorWorkspaceLayout from "../layouts/InvestorWorkspaceLayout.jsx";
import Home from "../pages/public/Home.jsx";
import NotificationsPage from "../pages/shared/NotificationsPage.jsx";
import SupportPage from "../pages/shared/SupportPage.jsx";
import { WORKSPACE_ROUTES } from "./workspacePaths.js";

function DashboardRedirect() {
  const role = sessionStorage.getItem("finforge.session.role");
  return <Navigate to={role === "investor" ? "/investor" : "/founder"} replace />;
}

function FounderDashboardGate() {
  const { onboarding, refreshOnboarding } = useOutletContext();
  if (onboarding.loading) return <main className="investor-page"><LoadingInline /></main>;
  if (onboarding.error) {
    return (
      <main className="investor-page">
        <ErrorBanner message={onboarding.error} />
        <button className="button button-small" onClick={() => refreshOnboarding().catch(() => {})}>
          Retry onboarding check
        </button>
      </main>
    );
  }
  const destination = getFounderOnboardingDestination(
    onboarding.profile, onboarding.decks, onboarding.startupIdea,
  );
  if (destination) return <Navigate to={destination} replace />;
  return <FounderDashboard />;
}

function AppRoutes() {
  return <SiteLayout>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/dashboard" element={<RequireAuth><DashboardRedirect /></RequireAuth>} />
      <Route path="/founder" element={<RequireAuth role="founder"><FounderWorkspaceLayout /></RequireAuth>}>
        <Route index element={<Navigate to={WORKSPACE_ROUTES.founder.dashboard} replace />} />
        <Route path={WORKSPACE_ROUTES.founder.dashboard} element={<FounderDashboardGate />} />
        <Route path={WORKSPACE_ROUTES.founder.profile} element={<FounderProfilePage />} />
        <Route path={WORKSPACE_ROUTES.founder.investors} element={<FounderInvestorNavigator />} />
        <Route path={WORKSPACE_ROUTES.founder.documents} element={<PitchDeckPage />} />
        <Route path={WORKSPACE_ROUTES.founder.support} element={<SupportPage />} />
        <Route path={WORKSPACE_ROUTES.founder.settings} element={<FounderSettingsPage />} />
      </Route>
      <Route path="/investor" element={<RequireAuth role="investor"><InvestorWorkspaceLayout /></RequireAuth>}>
        <Route index element={<Navigate to={WORKSPACE_ROUTES.investor.dashboard} replace />} />
        <Route path={WORKSPACE_ROUTES.investor.profile} element={<InvestorProfilePage />} />
        <Route path={WORKSPACE_ROUTES.investor.dashboard} element={<InvestorDashboard />} />
        <Route path={WORKSPACE_ROUTES.investor.agent} element={<InvestorAgentPage />} />
        <Route path={WORKSPACE_ROUTES.investor.documents} element={<InvestorCompanyDataPage />} />
        <Route path={WORKSPACE_ROUTES.investor.support} element={<InvestorSupportPage />} />
        <Route path={WORKSPACE_ROUTES.investor.fundability} element={<InvestorFundabilityPage />} />
      </Route>
      <Route path="/analytics" element={<RequireAuth><AnalyticsPage /></RequireAuth>} />
      <Route path="/upload" element={<RequireAuth role="founder"><Navigate to="/founder/documents" replace /></RequireAuth>} />
      <Route path="/notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />
      <Route path="/support" element={<RequireAuth><SupportPage /></RequireAuth>} />
      <Route path="*" element={<main className="dashboard wrap"><div className="empty-state">Page not found. <Link to="/">Go back home</Link></div></main>} />
    </Routes>
  </SiteLayout>;
}

export default function App() {
  return <AuthProvider><AppRoutes /></AuthProvider>;
}
