export const WORKSPACE_ROUTES = {
  founder: {
    profile: "profile",
    dashboard: "dashboard",
    investors: "investors",
    documents: "documents",
    support: "support",
    settings: "settings",
  },
  investor: {
    profile: "profile",
    dashboard: "dashboard",
    agent: "agent",
    documents: "documents",
    support: "support",
    fundability: "fundability",
  },
};

export const FOUNDER_NAVIGATION = [
  { route: WORKSPACE_ROUTES.founder.profile, label: "Profile", icon: "◉" },
  { route: WORKSPACE_ROUTES.founder.dashboard, label: "Dashboard", icon: "⌂", end: true },
  { route: WORKSPACE_ROUTES.founder.investors, label: "Investor Navigator", icon: "⌕" },
  { route: WORKSPACE_ROUTES.founder.documents, label: "Documents", icon: "▤" },
  { route: WORKSPACE_ROUTES.founder.support, label: "Support", icon: "?" },
  { route: WORKSPACE_ROUTES.founder.settings, label: "Settings", icon: "⚙" },
];

export const INVESTOR_NAVIGATION = [
  { route: WORKSPACE_ROUTES.investor.profile, label: "Profile", icon: "◉" },
  { route: WORKSPACE_ROUTES.investor.dashboard, label: "Dashboard", icon: "▦", requiresCompanyPdf: true },
  { route: WORKSPACE_ROUTES.investor.agent, label: "AI Agent", icon: "✦" },
  { route: WORKSPACE_ROUTES.investor.documents, label: "Company Documents", icon: "▤" },
  { route: WORKSPACE_ROUTES.investor.support, label: "Support", icon: "?" },
  { route: WORKSPACE_ROUTES.investor.fundability, label: "Fundability", icon: "↗" },
];
