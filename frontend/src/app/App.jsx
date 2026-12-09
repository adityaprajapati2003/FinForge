import { Link, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, RequireAuth } from "../context/AuthContext.jsx";
import SiteLayout from "../layouts/SiteLayout.jsx";
import AnalyticsPage from "../pages/analytics/AnalyticsPage.jsx";
import Login from "../pages/auth/Login.jsx";
import Register from "../pages/auth/Register.jsx";
import FounderDashboard from "../pages/founder/FounderDashboard.jsx";
import PitchDeckPage from "../pages/founder/PitchDeckPage.jsx";
import InvestorDashboard from "../pages/investor/InvestorDashboard.jsx";
import InvestorAgentPage from "../pages/investor/InvestorAgentPage.jsx";
import InvestorCompanyDataPage from "../pages/investor/InvestorCompanyDataPage.jsx";
import InvestorFundabilityPage from "../pages/investor/InvestorFundabilityPage.jsx";
import InvestorProfilePage from "../pages/investor/InvestorProfilePage.jsx";
import InvestorSupportPage from "../pages/investor/InvestorSupportPage.jsx";
import InvestorWorkspaceLayout from "../layouts/InvestorWorkspaceLayout.jsx";
import Home from "../pages/public/Home.jsx";
import AssistantPage from "../pages/shared/AssistantPage.jsx";
import NotificationsPage from "../pages/shared/NotificationsPage.jsx";
import SupportPage from "../pages/shared/SupportPage.jsx";

function DashboardRedirect() {
  const role = sessionStorage.getItem("finforge.session.role");
  return <Navigate to={role === "investor" ? "/investor" : "/founder"} replace />;
}

function AppRoutes() {
  return <SiteLayout>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/dashboard" element={<RequireAuth><DashboardRedirect /></RequireAuth>} />
      <Route path="/founder" element={<RequireAuth role="founder"><FounderDashboard /></RequireAuth>} />
      <Route path="/investor" element={<RequireAuth role="investor"><InvestorWorkspaceLayout /></RequireAuth>}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="profile" element={<InvestorProfilePage />} />
        <Route path="dashboard" element={<InvestorDashboard />} />
        <Route path="agent" element={<InvestorAgentPage />} />
        <Route path="documents" element={<InvestorCompanyDataPage />} />
        <Route path="support" element={<InvestorSupportPage />} />
        <Route path="fundability" element={<InvestorFundabilityPage />} />
      </Route>
      <Route path="/analytics" element={<RequireAuth><AnalyticsPage /></RequireAuth>} />
      <Route path="/upload" element={<RequireAuth role="founder"><PitchDeckPage /></RequireAuth>} />
      <Route path="/assistant" element={<RequireAuth><AssistantPage /></RequireAuth>} />
      <Route path="/notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />
      <Route path="/support" element={<RequireAuth><SupportPage /></RequireAuth>} />
      <Route path="*" element={<main className="dashboard wrap"><div className="empty-state">Page not found. <Link to="/">Go back home</Link></div></main>} />
    </Routes>
  </SiteLayout>;
}

export default function App() {
  return <AuthProvider><AppRoutes /></AuthProvider>;
}
