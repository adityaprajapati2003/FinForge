import { Link } from "react-router-dom";
import Header from "../components/Header.jsx";

export default function SiteLayout({ children }) {
  return <>
    <Header />
    {children}
    <footer className="site-footer">
      <div className="wrap footer-inner">
        <Link className="brand" to="/">
          <span className="brand-wordmark">FinForge</span>
          <span className="brand-caption">FINTECH FUNDRAISING</span>
        </Link>
        <p>Fundraising outlook, diligence readiness, and thesis fit are distinct tools — not guarantees.</p>
        <small>Built with privacy in mind · Not legal or investment advice.</small>
      </div>
    </footer>
  </>;
}
