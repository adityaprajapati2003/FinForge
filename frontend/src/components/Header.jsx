import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

const publicSections = ["top", "how-it-helps", "what-we-look-at", "getting-started"];

function getSectionFromHash(hash) {
  const section = hash.replace(/^#/, "");
  return publicSections.includes(section) ? section : "top";
}

export default function Header() {
  const auth = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState(() => getSectionFromHash(window.location.hash));
  const role = sessionStorage.getItem("finforge.session.role");
  const publicHome = location.pathname === "/" && !auth.token;

  useEffect(() => {
    if (!publicHome) return undefined;

    let animationFrame = 0;
    let pendingSection = null;
    let pendingTimer = 0;
    const getVisibleSection = () => {
      if (window.scrollY < 40) return "top";
      const activationLine = window.innerHeight * 0.38;
      let visible = "top";
      for (const id of publicSections.slice(1)) {
        const section = document.getElementById(id);
        if (section && section.getBoundingClientRect().top <= activationLine) visible = id;
      }
      return visible;
    };

    const setUrlSection = (id, replace = true) => {
      const nextUrl = `${window.location.pathname}${window.location.search}#${id}`;
      if (`${window.location.pathname}${window.location.search}${window.location.hash}` === nextUrl) return;
      window.history[replace ? "replaceState" : "pushState"](window.history.state, "", nextUrl);
    };

    const scrollToSection = (id, behavior = "smooth", trackNavigation = true) => {
      const section = document.getElementById(id);
      if (behavior === "smooth" && trackNavigation) {
        pendingSection = id;
        window.clearTimeout(pendingTimer);
        pendingTimer = window.setTimeout(() => {
          pendingSection = null;
          onScroll();
        }, 2200);
      }
      if (id === "top") {
        window.scrollTo({ top: 0, behavior });
      } else {
        section?.scrollIntoView({ behavior, block: "start" });
      }
    };

    const updateFromHistory = () => {
      const id = getSectionFromHash(window.location.hash);
      setActiveSection(id);
      requestAnimationFrame(() => scrollToSection(id));
    };

    const onScroll = () => {
      cancelAnimationFrame(animationFrame);
      animationFrame = requestAnimationFrame(() => {
        if (pendingSection) {
          const target = pendingSection === "top" ? null : document.getElementById(pendingSection);
          const arrived = pendingSection === "top"
            ? window.scrollY < 3
            : target && target.getBoundingClientRect().top <= 110 && target.getBoundingClientRect().top >= -20;
          if (!arrived) {
            setActiveSection(pendingSection);
            return;
          }
          pendingSection = null;
          window.clearTimeout(pendingTimer);
        }
        const id = getVisibleSection();
        setActiveSection(id);
        setUrlSection(id);
      });
    };

    const cancelPendingScroll = () => {
      pendingSection = null;
      window.clearTimeout(pendingTimer);
    };

    const onNavigation = (event) => {
      const anchor = event.target.closest("a[data-home-section]");
      if (!anchor) return;
      event.preventDefault();
      const id = anchor.dataset.homeSection;
      setActiveSection(id);
      setUrlSection(id, false);
      scrollToSection(id);
      setMenuOpen(false);
    };

    const initialSection = getSectionFromHash(window.location.hash);
    setActiveSection(initialSection);
    if (window.location.hash) requestAnimationFrame(() => scrollToSection(initialSection, "auto"));

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("popstate", updateFromHistory);
    window.addEventListener("hashchange", updateFromHistory);
    document.addEventListener("click", onNavigation);
    window.addEventListener("wheel", cancelPendingScroll, { passive: true });
    window.addEventListener("touchstart", cancelPendingScroll, { passive: true });
    return () => {
      cancelAnimationFrame(animationFrame);
      window.clearTimeout(pendingTimer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("popstate", updateFromHistory);
      window.removeEventListener("hashchange", updateFromHistory);
      document.removeEventListener("click", onNavigation);
      window.removeEventListener("wheel", cancelPendingScroll);
      window.removeEventListener("touchstart", cancelPendingScroll);
    };
  }, [publicHome]);

  const sectionLink = (id, label) => (
    <a
      className={publicHome && activeSection === id ? "ff-nav-active" : undefined}
      href={id === "top" ? "/#top" : `/#${id}`}
      data-home-section={id}
      aria-current={publicHome && activeSection === id ? "location" : undefined}
      onClick={() => setMenuOpen(false)}
    >{label}</a>
  );
  return (
    <header className={`site-header${publicHome ? " ff-public-header" : ""}`}>
      <div className={`wrap header-inner${publicHome ? " ff-public-header-inner" : ""}`}>
        <Link className={`brand${publicHome ? " ff-public-brand" : ""}`} to="/" aria-label="FinForge home">
          {publicHome && <img className="ff-fox-mark" src="/assets/finforge-fox.png" alt="" />}
          <span className="brand-wordmark">FinForge</span>
          <span className="brand-caption">FINTECH FUNDRAISING</span>
        </Link>

        <nav id="primary-navigation" className={menuOpen ? "mobile-open" : ""} aria-label="Main navigation">
          {!auth.token && (
            <>
              {sectionLink("top", "Home")}
              {sectionLink("how-it-helps", "How It Helps")}
              {sectionLink("what-we-look-at", "What We Look At")}
              {sectionLink("getting-started", "Getting Started")}
            </>
          )}
          {auth.token && <Link to="/notifications" onClick={() => setMenuOpen(false)}>Notifications</Link>}
        </nav>

        <div className="header-actions">
          <button
            type="button"
            className="menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="primary-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            Menu
          </button>
          {auth.token ? (
            <>
              <Link className="text-link" to={role === "investor" ? "/investor/dashboard" : "/founder/dashboard"}>
                Workspace
              </Link>
              <button className="button button-small" onClick={auth.signOut}>Log out</button>
            </>
          ) : (
            <>
              {publicHome && <div className="ff-role-actions">
                <Link to="/register"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>Founder</Link>
                <Link to="/register"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3v18h18M18 17V9M13 17V5M8 17v-3"/></svg>Investor</Link>
              </div>}
              <span className="ff-header-divider" aria-hidden="true" />
              <Link className={publicHome ? "ff-login-button" : "text-link"} to="/login">Log In</Link>
              <Link className={publicHome ? "ff-signup-button" : "button button-small"} to="/register">Sign Up</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
