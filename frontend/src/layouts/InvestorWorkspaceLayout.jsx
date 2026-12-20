import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { INVESTOR_NAVIGATION } from "../app/workspacePaths.js";
import { request } from "../api/client.js";
import { subscribeNotifications } from "../api/notificationsStream.js";
import { useAuth } from "../context/AuthContext.jsx";
import FounderIcon from "../components/FounderIcons.jsx";
import { t } from "../i18n/translations.js";
import { applyInvestorTheme, fetchInvestorPhotoUrl } from "../pages/investor/investorTheme.js";

const pages = [
  ["Dashboard", "/investor/dashboard", "portfolio overview deals metrics"],
  ["Profile", "/investor/profile", "account thesis investment focus"],
  ["AI Agents", "/investor/agents", "assistant analysis risk"],
  ["Discover Startups", "/investor/discover", "matches discover deals"],
  ["Messages", "/investor/messages", "messages conversations chat inbox intro requests"],
  ["Portfolio", "/investor/portfolio", "investments companies returns"],
  ["Documents", "/investor/documents", "files upload"],
  ["Support", "/investor/support", "help ticket"],
  ["Settings", "/investor/settings", "preferences privacy security"],
  ["Data Explorer & Demo", "/data-explorer", "datasets world bank sec demo explorer"],
];

export default function InvestorWorkspaceLayout() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const searchRef = useRef(null);
  const [account, setAccount] = useState(null);
  const [photoUrl, setPhotoUrl] = useState(null);
  const [language, setLanguage] = useState("English");
  const [currencyPref, setCurrencyPref] = useState("INR");
  const [fxData, setFxData] = useState(null);
  const [companyData, setCompanyData] = useState(null);
  const [unread, setUnread] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const refreshCompanyData = useCallback(async () => {
    const result = await request("/investors/me/company-data");
    setCompanyData(result);
    return result;
  }, []);

  const refreshPhoto = useCallback(async () => {
    const nextUrl = await fetchInvestorPhotoUrl();
    setPhotoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
    return nextUrl;
  }, []);

  const refreshUnreadCounts = useCallback(() => {
    request("/notifications")
      .then((items) => setUnread(Array.isArray(items) ? items.filter((item) => !item.read).length : 0))
      .catch(() => {});
    request("/conversations")
      .then((res) => {
        const list = Array.isArray(res?.conversations) ? res.conversations : [];
        setUnreadMessages(list.reduce((sum, item) => sum + Number(item?.unread_count || 0), 0));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      request("/investors/me/profile"),
      request("/notifications"),
      request("/investors/me/company-data"),
      request("/investors/me/account-preferences"),
      request("/conversations"),
    ]).then(([profile, notifications, company, prefs, convRes]) => {
      if (!active) return;
      if (profile.status === "fulfilled") {
        setAccount(profile.value);
        if (profile.value?.has_profile_photo) {
          refreshPhoto();
        } else {
          setPhotoUrl(null);
        }
      }
      if (notifications.status === "fulfilled") setUnread(notifications.value.filter((item) => !item.read).length);
      if (convRes.status === "fulfilled") {
        const list = Array.isArray(convRes.value?.conversations) ? convRes.value.conversations : [];
        setUnreadMessages(list.reduce((sum, item) => sum + Number(item?.unread_count || 0), 0));
      }
      if (company.status === "fulfilled") setCompanyData(company.value);
      if (prefs.status === "fulfilled" && prefs.value) {
        if (prefs.value.theme) applyInvestorTheme(prefs.value.theme);
        if (prefs.value.language) setLanguage(prefs.value.language);
        if (prefs.value.currency) {
          setCurrencyPref(prefs.value.currency);
          if (prefs.value.currency.toUpperCase().startsWith("USD")) {
            request("/currency/rates").then(setFxData).catch(() => {});
          }
        }
      }
    });
    return () => { active = false; };
  }, [location.pathname, refreshPhoto]);

  useEffect(() => {
    const unsubscribe = subscribeNotifications({
      onEvent: () => refreshUnreadCounts(),
    });
    const onNotificationsUpdated = () => refreshUnreadCounts();
    window.addEventListener("finforge:notifications-updated", onNotificationsUpdated);
    return () => {
      unsubscribe();
      window.removeEventListener("finforge:notifications-updated", onNotificationsUpdated);
    };
  }, [refreshUnreadCounts]);

  useEffect(() => {
    const refreshSharedInvestorState = (event) => {
      request("/notifications").then((items) => {
        setUnread(items.filter((item) => !item.read).length);
      }).catch(() => {});
      if (event.detail?.path?.startsWith("/investors/me/company-data")) {
        refreshCompanyData().catch(() => {});
      }
      if (event.detail?.path?.startsWith("/investors/me/profile")) {
        request("/investors/me/profile").then(setAccount).catch(() => {});
        refreshPhoto();
      }
      if (event.detail?.path?.startsWith("/investors/me/account-preferences")) {
        request("/investors/me/account-preferences").then((prefs) => {
          if (prefs?.theme) applyInvestorTheme(prefs.theme);
          if (prefs?.language) setLanguage(prefs.language);
          if (prefs?.currency) {
            setCurrencyPref(prefs.currency);
            if (prefs.currency.toUpperCase().startsWith("USD")) {
              request("/currency/rates").then(setFxData).catch(() => {});
            }
          }
        }).catch(() => {});
      }
    };
    window.addEventListener("finforge:investor-data-changed", refreshSharedInvestorState);
    return () => window.removeEventListener("finforge:investor-data-changed", refreshSharedInvestorState);
  }, [refreshCompanyData, refreshPhoto]);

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
          <FounderIcon name={item.icon} size={22}/><span>{item.route === "messages" ? "Messages" : t(`nav.${item.route === "agents" ? "agents" : item.route}`, language)}</span>{item.route === "messages" && unreadMessages > 0 && <b className="ff-nav-badge" aria-label={`${unreadMessages} unread messages`}>{unreadMessages > 99 ? "99+" : unreadMessages}</b>}
        </NavLink>)}
      </nav>
      <section className="ff-investor-promo"><FounderIcon name="spark" size={32}/><h2>{t("promo.title", language)}</h2><p>{t("promo.body", language)}</p><button type="button" onClick={() => go("/investor/discover")}>{t("promo.cta", language)} <FounderIcon name="arrow" size={16}/></button></section>
    </aside>
    <div className="ff-investor-main">
      <header className="ff-investor-topbar">
        <button className="ff-investor-menu" type="button" aria-label="Open navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><FounderIcon name="menu"/></button>
        <button className="ff-investor-search" type="button" onClick={() => setSearchOpen(true)}><FounderIcon name="search" size={21}/><span>{t("search.placeholder", language)}</span><kbd>Ctrl + K</kbd></button>
        <div className="ff-investor-top-actions">
          <button className="ff-investor-icon-button" type="button" aria-label="Notifications" onClick={() => go("/investor/notifications")}><FounderIcon name="bell" size={22}/>{unread > 0 && <i aria-label={`${unread} unread notifications`}/>}</button>
          <button className="ff-investor-icon-button" type="button" aria-label="Help and support" onClick={() => go("/investor/support")}><FounderIcon name="help" size={22}/></button>
          <div className="ff-investor-account-wrap"><button className="ff-investor-account" type="button" aria-expanded={accountOpen} onClick={() => setAccountOpen((open) => !open)}><span className="ff-investor-avatar">{photoUrl ? <img src={photoUrl} alt="" className="ff-investor-avatar-img" /> : initial}</span><strong>{name}</strong><span>(Investor)</span><FounderIcon name="chevron" size={16}/></button>
            {accountOpen && <div className="ff-investor-account-menu"><button onClick={() => go("/investor/profile")}>View Profile</button><button onClick={() => go("/investor/settings")}>Settings</button><button onClick={() => { auth.signOut(); navigate("/login", { replace: true }); }}>Log out</button></div>}
          </div>
        </div>
      </header>
      <div className="ff-investor-route"><Outlet context={{ companyData, refreshCompanyData, photoUrl, refreshPhoto, language, currencyPref, fxData }} /></div>
    </div>
    {searchOpen && <div className="ff-investor-search-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSearchOpen(false); }}><section className="ff-investor-search-dialog" role="dialog" aria-modal="true" aria-label="Search Investor Workspace"><label><FounderIcon name="search"/><input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search workspace pages..." aria-label="Search workspace pages"/><kbd>ESC</kbd></label><div>{results.map(([label, path]) => <button key={path} onClick={() => go(path)}><span>{label}</span><FounderIcon name="arrow" size={17}/></button>)}{!results.length && <p>No matching workspace pages.</p>}</div></section></div>}
  </div>;
}
