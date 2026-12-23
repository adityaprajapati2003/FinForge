import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { FOUNDER_NAVIGATION } from "../app/workspacePaths.js";
import { request } from "../api/client.js";
import { subscribeNotifications } from "../api/notificationsStream.js";
import { useAuth } from "../context/AuthContext.jsx";
import FounderIcon from "../components/FounderIcons.jsx";
import { applyTheme } from "../utils/theme.js";

const searchablePages = [
  ["Dashboard", "/founder/dashboard", "workspace metrics evidence"],
  ["Profile", "/founder/profile", "founder company profile"],
  ["AI Agent", "/founder/agent", "assistant analysis readiness"],
  ["Investor Navigator", "/founder/investors", "matches investor discovery"],
  ["Messages", "/founder/messages", "messages conversations chat inbox intro requests"],
  ["Documents", "/founder/documents", "pitch deck sales uploads"],
  ["Support", "/founder/support", "help ticket issue"],
  ["Settings", "/founder/settings", "account privacy consent"],
];

export default function FounderWorkspaceLayout() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const searchRef = useRef(null);
  const [account, setAccount] = useState(null);
  const [unread, setUnread] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [startupDraft, setStartupDraft] = useState(null);
  const [requiredConsent, setRequiredConsent] = useState(null);
  const [onboarding, setOnboarding] = useState({ loading: true, error: "", profile: null, decks: [], startupIdea: null });
  const [matchedInvestors, setMatchedInvestors] = useState([]);

  const refreshOnboarding = useCallback(async () => {
    setOnboarding((current) => ({ ...current, loading: true, error: "" }));
    try {
      const [profile, decks, startupIdea] = await Promise.all([
        request("/founders/me/profile"), request("/pitch-decks"), request("/founders/me/startup-idea"),
      ]);
      const next = { loading: false, error: "", profile, decks, startupIdea };
      setOnboarding(next);
      return next;
    } catch (error) {
      setOnboarding((current) => ({ ...current, loading: false, error: error.message }));
      throw error;
    }
  }, []);

  const refreshUnreadCounts = useCallback(() => {
    request("/notifications/unread-count")
      .then((res) => setUnread(res?.unread_count ?? 0))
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
    refreshOnboarding().catch(() => {});
    Promise.allSettled([
      request("/auth/me"),
      request("/founders/me/profile"),
      request("/notifications/unread-count"),
      request("/conversations"),
    ]).then(([identity, profile, unreadRes, convRes]) => {
      if (!active) return;
      if (identity.status === "fulfilled") setAccount({ ...identity.value, ...(profile.status === "fulfilled" ? { display_name: profile.value.display_name } : {}) });
      if (unreadRes.status === "fulfilled") setUnread(unreadRes.value.unread_count ?? 0);
      if (convRes.status === "fulfilled") {
        const list = Array.isArray(convRes.value?.conversations) ? convRes.value.conversations : [];
        setUnreadMessages(list.reduce((sum, item) => sum + Number(item?.unread_count || 0), 0));
      }
    });
    return () => { active = false; };
  }, [location.pathname, refreshOnboarding]);

  useEffect(() => {
    let active = true;
    request("/founders/me/account-preferences")
      .then((prefs) => {
        if (active && prefs?.theme) applyTheme(prefs.theme);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeNotifications({
      onEvent: (payload) => {
        if (typeof payload?.unread_count === "number") {
          setUnread(payload.unread_count);
        }
        refreshUnreadCounts();
      },
    });
    const onNotificationsUpdated = () => refreshUnreadCounts();
    window.addEventListener("finforge:notifications-updated", onNotificationsUpdated);
    return () => {
      unsubscribe();
      window.removeEventListener("finforge:notifications-updated", onNotificationsUpdated);
    };
  }, [refreshUnreadCounts]);

  useEffect(() => {
    if (searchOpen) {
      searchRef.current?.focus();
      request("/founders/me/investor-matches")
        .then((res) => setMatchedInvestors(res?.matches || []))
        .catch(() => setMatchedInvestors([]));
    }
  }, [searchOpen]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
      if (event.key === "Escape") {
        setSearchOpen(false);
        setAccountOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const results = useMemo(() => {
    const value = query.trim().toLowerCase();
    const pageHits = searchablePages
      .filter(([label, , terms]) => !value || `${label} ${terms}`.toLowerCase().includes(value))
      .map(([label, path]) => ({ label, path, key: `page:${path}` }));
    if (!value || value.length < 2) return pageHits;
    const investorHits = matchedInvestors
      .filter((inv) => `${inv.name || ""} ${inv.organization || ""}`.toLowerCase().includes(value))
      .slice(0, 5)
      .map((inv) => ({ label: `Investor: ${inv.name}${inv.organization ? ` (${inv.organization})` : ""}`, path: "/founder/investors", key: `inv:${inv.investor_id}` }));
    const deckHits = (onboarding.decks || [])
      .filter((deck) => (deck.filename || "").toLowerCase().includes(value))
      .slice(0, 5)
      .map((deck) => ({ label: `Document: ${deck.filename}`, path: "/founder/documents", key: `deck:${deck.deck_id}` }));
    return [...pageHits, ...investorHits, ...deckHits];
  }, [query, matchedInvestors, onboarding.decks]);
  const name = account?.display_name || "Founder";
  const firstInitial = name.trim().slice(0, 1).toUpperCase() || "F";

  function openPage(path) {
    navigate(path);
    setSearchOpen(false);
    setQuery("");
    setMobileNavOpen(false);
  }

  return <div className="ff-founder-app">
    {mobileNavOpen && <button className="ff-founder-scrim" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
    <aside className={`ff-founder-sidebar${mobileNavOpen ? " is-open" : ""}`} aria-label="Founder workspace">
      <NavLink className="ff-founder-brand" to="/founder/dashboard" aria-label="FinForge Founder Workspace">
        <img src="/assets/finforge-fox.png" alt="" />
        <span><strong>FinForge</strong><small>FINTECH FUNDRAISING</small></span>
      </NavLink>
      <nav className="ff-founder-nav" aria-label="Founder pages">
        {FOUNDER_NAVIGATION.map((item) => <NavLink
          className={({ isActive }) => `ff-founder-nav-link${isActive ? " is-active" : ""}`}
          to={`/founder/${item.route}`}
          end={item.end}
          key={item.route}
          onClick={() => setMobileNavOpen(false)}
        ><FounderIcon name={item.icon} size={23}/><span>{item.label}</span>{item.route === "messages" && unreadMessages > 0 && <b className="ff-nav-badge" aria-label={`${unreadMessages} unread messages`}>{unreadMessages > 99 ? "99+" : unreadMessages}</b>}</NavLink>)}
      </nav>
      <section className="ff-founder-promo">
        <FounderIcon name="spark" size={33}/>
        <h2>Raise faster with AI Agents.</h2>
        <p>Get investor matches, document feedback, and fundraising context.</p>
        <button type="button" onClick={() => openPage("/founder/agent")}>Explore AI Agents <FounderIcon name="arrow" size={17}/></button>
      </section>
    </aside>

    <div className="ff-founder-main">
      <header className="ff-founder-topbar">
        <button className="ff-founder-menu-button" type="button" aria-label="Open navigation" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen(true)}><FounderIcon name="menu"/></button>
        <button className="ff-founder-search" type="button" onClick={() => setSearchOpen(true)}>
          <FounderIcon name="search" size={21}/><span>Search investors, startups, or insights...</span><kbd>Ctrl + K</kbd>
        </button>
        <div className="ff-founder-top-actions">
          <button className="ff-founder-icon-button" type="button" aria-label="Notifications" onClick={() => openPage("/founder/notifications")}>
            <FounderIcon name="bell" size={22}/>{unread > 0 && <i aria-label={`${unread} unread notifications`}/>}
          </button>
          <button className="ff-founder-icon-button" type="button" aria-label="Help and support" onClick={() => openPage("/founder/support")}><FounderIcon name="help" size={22}/></button>
          <div className="ff-founder-account-wrap">
            <button className="ff-founder-account" type="button" aria-expanded={accountOpen} onClick={() => setAccountOpen((open) => !open)}>
              <span className="ff-founder-avatar">{firstInitial}</span><strong>{name}</strong><span>(Founder)</span><FounderIcon name="chevron" size={16}/>
            </button>
            {accountOpen && <div className="ff-founder-account-menu">
              <button onClick={() => { setAccountOpen(false); openPage("/founder/profile"); }}>View Profile</button>
              <button onClick={() => { setAccountOpen(false); openPage("/founder/settings"); }}>Settings</button>
              <button onClick={() => { auth.signOut(); navigate("/login", { replace: true }); }}>Log out</button>
            </div>}
          </div>
        </div>
      </header>

      <div className="ff-founder-route"><Outlet context={{ startupDraft, setStartupDraft, requiredConsent, setRequiredConsent, onboarding, refreshOnboarding }} /></div>
    </div>

    {searchOpen && <div className="ff-founder-search-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSearchOpen(false); }}>
      <section className="ff-founder-search-dialog" role="dialog" aria-modal="true" aria-label="Search Founder Workspace">
        <label><FounderIcon name="search"/><input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search workspace pages..." aria-label="Search workspace pages"/><kbd>ESC</kbd></label>
        <div className="ff-founder-search-results">{results.map((item) => <button key={item.key} onClick={() => openPage(item.path)}><span>{item.label}</span><FounderIcon name="arrow" size={17}/></button>)}{!results.length && <p>No matching workspace resources.</p>}</div>
      </section>
    </div>}
  </div>;
}
