export const WORKSPACE_ROUTES = {
  founder: {
    dashboard: "dashboard", profile: "profile", agent: "agent", investors: "investors",
    documents: "documents", messages: "messages", support: "support", settings: "settings",
  },
  investor: {
    dashboard: "dashboard", profile: "profile", agent: "agents", discover: "discover",
    portfolio: "portfolio", documents: "documents", messages: "messages", support: "support", settings: "settings",
    fundability: "fundability",
  },
};

export const FOUNDER_NAVIGATION = [
  { route: WORKSPACE_ROUTES.founder.dashboard, label: "Dashboard", icon: "home", end: true },
  { route: WORKSPACE_ROUTES.founder.profile, label: "Profile", icon: "user" },
  { route: WORKSPACE_ROUTES.founder.agent, label: "AI Agent", icon: "bot" },
  { route: WORKSPACE_ROUTES.founder.investors, label: "Investor Navigator", icon: "compass" },
  { route: WORKSPACE_ROUTES.founder.documents, label: "Documents", icon: "file" },
  { route: WORKSPACE_ROUTES.founder.messages, label: "Messages", icon: "message" },
  { route: WORKSPACE_ROUTES.founder.support, label: "Support", icon: "help" },
  { route: WORKSPACE_ROUTES.founder.settings, label: "Settings", icon: "settings" },
];

export const INVESTOR_NAVIGATION = [
  { route: WORKSPACE_ROUTES.investor.dashboard, label: "Dashboard", icon: "home", end: true },
  { route: WORKSPACE_ROUTES.investor.profile, label: "Profile", icon: "user" },
  { route: WORKSPACE_ROUTES.investor.agent, label: "AI Agents", icon: "bot" },
  { route: WORKSPACE_ROUTES.investor.discover, label: "Discover Startups", icon: "compass" },
  { route: WORKSPACE_ROUTES.investor.portfolio, label: "Portfolio", icon: "layers" },
  { route: WORKSPACE_ROUTES.investor.documents, label: "Documents", icon: "file" },
  { route: WORKSPACE_ROUTES.investor.messages, label: "Messages", icon: "message" },
  { route: WORKSPACE_ROUTES.investor.support, label: "Support", icon: "help" },
  { route: WORKSPACE_ROUTES.investor.settings, label: "Settings", icon: "settings" },
];
