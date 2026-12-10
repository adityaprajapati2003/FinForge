import { Link, useLocation } from "react-router-dom";
import Header from "../components/Header.jsx";

export default function SiteLayout({ children }) {
  const location = useLocation();
  const publicHome = location.pathname === "/";
  const authPage = location.pathname === "/login" || location.pathname === "/register";
  const founderWorkspace = location.pathname.startsWith("/founder");
  const investorWorkspace = location.pathname.startsWith("/investor");
  return <>
    {!authPage && !founderWorkspace && !investorWorkspace && <Header />}
    {children}
    {authPage || founderWorkspace || investorWorkspace ? null : publicHome ? <footer className="site-footer ff-public-footer">
      <div className="wrap ff-public-footer-inner">
        <Link className="brand ff-public-brand" to="/">
          <img className="ff-fox-mark" src="/assets/finforge-fox.png" alt="" />
          <span className="brand-wordmark">FinForge</span><span className="brand-caption">FINTECH FUNDRAISING</span>
        </Link>
        <p>Clearer context for founders and investors.</p>
        <nav aria-label="Footer navigation"><a href="/#how-it-helps">How It Helps</a><a href="/#what-we-look-at">What We Look At</a><a href="/#getting-started">Getting Started</a><Link to="/login">Log In</Link><Link to="/register">Sign Up</Link></nav>
        <small>Fundraising readiness, investor compatibility, and funding estimates are distinct. No funding is guaranteed.</small>
      </div>
    </footer> : <footer className="site-footer">
      <div className="wrap footer-inner">
        <Link className="brand" to="/"><span className="brand-wordmark">FinForge</span><span className="brand-caption">FINTECH FUNDRAISING</span></Link>
        <p>Fundraising outlook, diligence readiness, and thesis fit are distinct tools—not guarantees.</p>
        <small>Built with privacy in mind · Not legal or investment advice.</small>
      </div>
    </footer>}
  </>;
}
