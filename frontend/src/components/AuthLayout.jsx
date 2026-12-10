import { Link } from "react-router-dom";

const icons = {
  trend: <><path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/></>,
  discover: <><path d="M3 3v18h18"/><path d="M8 15v-3M13 15V7M18 15v-6"/></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></>,
  portfolio: <><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 12v2h4v-2"/></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
  person: <><circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/></>,
  rocket: <><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09Z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 3c0 2.72-.78 7.5-5.05 11A22 22 0 0 1 12 15Z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/><circle cx="16" cy="8" r="2"/></>,
  eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>,
  eyeOff: <><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.5 10.5 0 0 1 12 5c6.4 0 10 7 10 7a14.6 14.6 0 0 1-3.1 3.9M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a9.8 9.8 0 0 0 3.3-.6"/></>,
  arrow: <><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></>,
  check: <path d="m5 12 4 4L19 6"/>,
};

export function AuthIcon({ name, size = 20, className = "" }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>;
}

const signupFeatures = [
  ["discover", "Discover Startups", "Find and evaluate companies shared for discovery."],
  ["layers", "Evaluate with AI", "Review analysis where a configured service is available."],
  ["portfolio", "Manage Portfolio", "Keep your investor workspace organized."],
];

const loginFeatures = [
  ["trend", "Curated Deal Flow"],
  ["discover", "AI-Powered Insights"],
  ["check", "Purpose-specific Consent"],
];

function BrandLockup() {
  return <Link className="ff-auth-brand" to="/" aria-label="FinForge home">
    <img src="/assets/finforge-fox.png" alt="" />
    <span><strong>FinForge</strong><small>FINTECH FUNDRAISING</small></span>
  </Link>;
}

function SignupIllustration() {
  return <svg className="ff-auth-illustration ff-auth-signup-art" viewBox="0 0 520 250" aria-hidden="true">
    <ellipse cx="262" cy="218" rx="204" ry="22" fill="#c3f5dc"/>
    <path d="M57 215c0-13 91-22 204-22s204 9 204 22-91 22-204 22-204-9-204-22Z" fill="#79e7b2"/>
    <path d="M115 182h45v34h-45zM175 158h45v58h-45zM235 132h45v84h-45zM295 106h45v110h-45zM355 79h45v137h-45z" fill="#21c879" opacity=".82"/>
    <path d="M105 176c75-7 132-20 190-51 44-23 82-56 136-90" fill="none" stroke="#00b96b" strokeWidth="9" strokeLinecap="round"/>
    <path d="m409 34 35-5-8 36" fill="none" stroke="#00b96b" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round"/>
    <rect x="87" y="63" width="180" height="103" rx="18" fill="#e5fff2" stroke="#9df2c8" strokeWidth="4" transform="rotate(-7 87 63)"/>
    <path d="m118 129 30-23 24 12 33-38 27 7" fill="none" stroke="#7de7b4" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M119 143h34M119 155h22" stroke="#7de7b4" strokeWidth="7" strokeLinecap="round"/>
  </svg>;
}

function LoginIllustration() {
  return <svg className="ff-auth-illustration ff-auth-login-art" viewBox="0 0 560 315" aria-hidden="true">
    <ellipse cx="280" cy="280" rx="255" ry="22" fill="#c3f5dc"/>
    <path d="m101 93 297-12 38 164-299 11z" fill="#075b3b" stroke="#06452f" strokeWidth="8" strokeLinejoin="round"/>
    <path d="m120 102 262-10 28 135-262 11z" fill="#d9ffed"/>
    <path d="M86 249h344l50 23H49z" fill="#7de7b4" stroke="#28c879" strokeWidth="4" strokeLinejoin="round"/>
    <path d="M150 209h72v15h-72z" fill="#7de7b4"/>
    <path d="M153 199v-32h29v32M190 199v-53h29v53M227 199v-43h29v43M264 199v-66h29v66M301 199v-82h29v82" fill="#20c879"/>
    <path d="m148 174 42-27 38 13 46-47 48 8" fill="none" stroke="#69dfa7" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M156 117h42M156 128h25" stroke="#8deabd" strokeWidth="7" strokeLinecap="round"/>
    <path d="M461 122h54a12 12 0 0 1 12 12v41a12 12 0 0 1-12 12h-54a12 12 0 0 1-12-12v-41a12 12 0 0 1 12-12Z" fill="#fff"/>
    <path d="M465 158v-17M479 158v-28M493 158v-12M507 158v-36" stroke="#18ba70" strokeWidth="8" strokeLinecap="round"/>
    <circle cx="82" cy="177" r="31" fill="#9aefc2"/><path d="M67 192c7-25 23-27 31-4" fill="none" stroke="#18ba70" strokeWidth="6" strokeLinecap="round"/><circle cx="82" cy="168" r="8" fill="#18ba70"/>
  </svg>;
}

export default function AuthLayout({ mode, children }) {
  const signup = mode === "signup";
  return <main className={`ff-auth-page ${signup ? "ff-auth-signup" : "ff-auth-login"}`}>
    <aside className="ff-auth-promo">
      <BrandLockup />
      <div className="ff-auth-promo-copy">
        <p className="ff-auth-role"><AuthIcon name="trend" size={20}/> For Investors</p>
        {signup ? <>
          <h1>Discover. Evaluate.<br/>Invest in the Next Big <span>Startups.</span></h1>
          <p className="ff-auth-promo-lead">A data-driven platform to find high-potential startups, analyze opportunities, and manage your investment portfolio — all in one place.</p>
          <div className="ff-auth-features">{signupFeatures.map(([icon,title,detail])=><div className="ff-auth-feature" key={title}><span><AuthIcon name={icon} size={26}/></span><div><strong>{title}</strong><small>{detail}</small></div></div>)}</div>
        </> : <>
          <h1>Discover, Evaluate &amp; Invest in <span>High-Potential Startups</span></h1>
          <p className="ff-auth-promo-lead">A data-driven platform to find promising founders, track your portfolio, and make smarter investment decisions.</p>
          <div className="ff-auth-feature-art"><LoginIllustration/></div>
          <div className="ff-auth-benefits">{loginFeatures.map(([icon,title])=><div key={title}><AuthIcon name={icon} size={27}/><span>{title}</span></div>)}</div>
        </>}
      </div>
      {signup && <SignupIllustration/>}
    </aside>
    <section className="ff-auth-workspace">
      {!signup && <div className="ff-auth-top-switch"><Link className="is-selected" to="/login">Login</Link><Link to="/register">Sign Up</Link></div>}
      {children}
    </section>
  </main>;
}
