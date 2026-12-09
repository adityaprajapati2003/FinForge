import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

export default function Header() {
  const auth = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const role = sessionStorage.getItem("finforge.session.role");
  return (
    <header className="site-header">
      <div className="wrap header-inner">
        <Link className="brand" to="/" aria-label="FinForge home">
          <span className="brand-wordmark">FinForge</span>
          <span className="brand-caption">FINTECH FUNDRAISING</span>
        </Link>

        <nav id="primary-navigation" className={menuOpen ? "mobile-open" : ""} aria-label="Main navigation">
          <a href="/#top" onClick={() => setMenuOpen(false)}>Home</a>
          <a href="/#signals" onClick={() => setMenuOpen(false)}>How It Helps</a>
          <a href="/#taxonomy" onClick={() => setMenuOpen(false)}>What We Look At</a>
          {!auth.token && <a href="/#how-it-works" onClick={() => setMenuOpen(false)}>Getting Started</a>}
          {auth.token && role === "founder" && (
            <>
              <Link to="/upload" onClick={() => setMenuOpen(false)}>Pitch Decks</Link>
              <Link to="/assistant" onClick={() => setMenuOpen(false)}>Assistant</Link>
              <Link to="/support" onClick={() => setMenuOpen(false)}>Support</Link>
            </>
          )}
          {auth.token && <Link to="/notifications" onClick={() => setMenuOpen(false)}>Notifications</Link>}
          {auth.token && <Link to="/analytics" onClick={() => setMenuOpen(false)}>Analytics</Link>}
        </nav>

        <div className="header-actions">
          <button
            className="menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="primary-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            Menu
          </button>
          {auth.token ? (
            <>
              <Link className="text-link" to={role === "investor" ? "/investor" : "/founder"}>Dashboard</Link>
              <button className="button button-small" onClick={auth.signOut}>Log out</button>
            </>
          ) : (
            <>
              <Link className="text-link" to="/login">Log in</Link>
              <Link className="button button-small" to="/register">Sign Up</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
