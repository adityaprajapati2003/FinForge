import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { INVESTOR_NAVIGATION } from "../app/workspacePaths.js";
import { request } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import FounderIcon from "../components/FounderIcons.jsx";

const pages = [
  ["Dashboard", "/investor/dashboard", "portfolio overview deals metrics"],
  ["Profile", "/investor/profile", "account thesis investment focus"],
  ["AI Agents", "/investor/agents", "assistant analysis risk"],
  ["Discover Startups", "/investor/discover", "matches discover deals"],
  ["Portfolio", "/investor/portfolio", "investments companies returns"],
  ["Documents", "/investor/documents", "files upload"],
  ["Support", "/investor/support", "help ticket"],
  ["Settings", "/investor/settings", "preferences privacy security"],
];

export default function InvestorWorkspaceLayout() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const searchRef = useRef(null);
  const [account, setAccount] = useState(null);
  const [companyData, setCompanyData] = useState(null);
  const [unread, setUnread] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const refreshCompanyData = useCallback(async () => {
    const result = await request("/investors/me/company-data");
    setCompanyData(result);
    return result;
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled([request("/investors/me/profile"), request("/notifications"), request("/investors/me/company-data")]).then(([profile, notifications, company]) => {
      if (!active) return;
      if (profile.status === "fulfilled") setAccount(profile.value);
      if (notifications.status === "fulfilled") setUnread(notifications.value.filter((item) => !item.read).length);
      if (company.status === "fulfilled") setCompanyData(company.value);
    });
    return () => { active = false; };
  }, [location.pathname]);

  useEffect(() => {
    const refreshSharedInvestorState = (event) => {
      request("/notifications").then((items) => {
        setUnread(items.filter((item) => !item.read).length);
      }).catch(() => {});
      if (event.detail?.path?.startsWith("/investors/me/company-data")) {
        refreshCompanyData().catch(() => {});
      }
    };
    window.addEventListener("finforge:investor-data-changed", refreshSharedInvestorState);
    return () => window.removeEventListener("finforge:investor-data-changed", refreshSharedInvestorState);
  }, [refreshCompanyData]);

  useEffect(() => { if (searchOpen) searchRef.current?.focus(); }, [searchOpen]);
  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setSearchOpen(true); }
      if (event.key === "Escape") { setSearchOpen(false); setAccountOpen(false); setMobileOpen(false); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    return pages.filter(([name, , keywords]) => !term || `${name} ${keywords}`.toLowerCase().includes(term));
  }, [query]);
  const name = account?.display_name || "Investor";
  const initial = name.trim().slice(0, 1).toUpperCase() || "I";
  function go(path) { navigate(path); setSearchOpen(false); setAccountOpen(false); setMobileOpen(false); setQuery(""); }

  return <div className="ff-investor-app">
    {mobileOpen && <button className="ff-investor-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
    <aside className={`ff-investor-sidebar${mobileOpen ? " is-open" : ""}`} aria-label="Investor workspace">
      <NavLink className="ff-investor-brand" to="/investor/dashboard" aria-label="FinForge Investor Workspace">
        <img src="/assets/finforge-fox.png" alt="" /><span><strong>FinForge</strong><small>FINTECH FUNDRAISING</small></span>
      </NavLink>
      <nav className="ff-investor-nav" aria-label="Investor pages">
        {INVESTOR_NAVIGATION.map((item) => <NavLink key={item.route} to={`/investor/${item.route}`} end={item.end}
          className={({ isActive }) => `ff-investor-nav-link${isActive ? " is-active" : ""}`} onClick={() => setMobileOpen(false)}>
          <FounderIcon name={item.icon} size={22}/><span>{item.label}</span>
        </NavLink>)}
      </nav>
      <section className="ff-investor-promo"><FounderIcon name="spark" size={32}/><h2>Find &amp; invest in high-potential startups.</h2><p>Use consented startup profiles and your investment thesis to explore compatible opportunities.</p><button type="button" onClick={() => go("/investor/discover")}>Explore Startups <FounderIcon name="arrow" size={16}/></button></section>
    </aside>
    <div className="ff-investor-main">
      <header className="ff-investor-topbar">
        <button className="ff-investor-menu" type="button" aria-label="Open navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><FounderIcon name="menu"/></button>
        <button className="ff-investor-search" type="button" onClick={() => setSearchOpen(true)}><FounderIcon name="search" size={21}/><span>Search startups, founders, or sectors...</span><kbd>Ctrl + K</kbd></button>
        <div className="ff-investor-top-actions">
          <button className="ff-investor-icon-button" type="button" aria-label="Notifications" onClick={() => go("/investor/notifications")}><FounderIcon name="bell" size={22}/>{unread > 0 && <i aria-label={`${unread} unread notifications`}/>}</button>
          <button className="ff-investor-icon-button" type="button" aria-label="Help and support" onClick={() => go("/investor/support")}><FounderIcon name="help" size={22}/></button>
          <div className="ff-investor-account-wrap"><button className="ff-investor-account" type="button" aria-expanded={accountOpen} onClick={() => setAccountOpen((open) => !open)}><span className="ff-investor-avatar">{initial}</span><strong>{name}</strong><span>(Investor)</span><FounderIcon name="chevron" size={16}/></button>
            {accountOpen && <div className="ff-investor-account-menu"><button onClick={() => go("/investor/profile")}>View Profile</button><button onClick={() => go("/investor/settings")}>Settings</button><button onClick={() => { auth.signOut(); navigate("/login", { replace: true }); }}>Log out</button></div>}
          </div>
        </div>
      </header>
      <Outlet context={{ companyData, refreshCompanyData }} />
    </div>
    {searchOpen && <div className="ff-investor-search-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSearchOpen(false); }}><section className="ff-investor-search-dialog" role="dialog" aria-modal="true" aria-label="Search Investor Workspace"><label><FounderIcon name="search"/><input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search workspace pages..." aria-label="Search workspace pages"/><kbd>ESC</kbd></label><div>{results.map(([label, path]) => <button key={path} onClick={() => go(path)}><span>{label}</span><FounderIcon name="arrow" size={17}/></button>)}{!results.length && <p>No matching workspace pages.</p>}</div></section></div>}
  </div>;
}
