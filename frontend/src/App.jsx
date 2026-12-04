import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { clearToken, getToken, jsonRequest, request, saveToken } from "./api/client.js";

const AuthContext = createContext(null);
const syntheticNotice = "synthetic data, not real-world performance";

function useAuth() {
  return useContext(AuthContext);
}

function AuthProvider({ children }) {
  const [token, setToken] = useState(getToken());
  const auth = useMemo(() => ({
    token,
    signIn(value) {
      saveToken(value);
      setToken(value);
    },
    signOut() {
      clearToken();
      setToken(null);
    },
  }), [token]);
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}

function RequireAuth({ children, role }) {
  const auth = useAuth();
  const location = window.location.pathname;
  if (!auth.token) return <Navigate to="/login" replace state={{ from: location }} />;
  if (role && sessionStorage.getItem("fundable.session.role") !== role) {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
}

function Header() {
  const auth = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const role = sessionStorage.getItem("fundable.session.role");
  return (
    <>
      <div className="announcement">Built for better fundraising conversations · India-first, evidence-led</div>
      <header className="site-header">
        <Link className="brand" to="/" aria-label="Fundable home"><span className="brand-mark">F</span> fundable</Link>
        <nav id="primary-navigation" className={menuOpen ? "mobile-open" : ""} aria-label="Main navigation">
          <a href="/#platform" onClick={() => setMenuOpen(false)}>Platform</a>
          <a href="/#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a>
          {auth.token && <Link to="/analytics" onClick={() => setMenuOpen(false)}>Analytics</Link>}
        </nav>
        <div className="header-actions">
          <button className="menu-toggle" aria-expanded={menuOpen} aria-controls="primary-navigation" onClick={() => setMenuOpen((open) => !open)}>Menu</button>
          {auth.token ? (
            <>
              <Link className="text-link" to={role === "investor" ? "/investor" : "/founder"}>Dashboard</Link>
              <button className="button button-quiet" onClick={auth.signOut}>Log out</button>
            </>
          ) : (
            <>
              <Link className="text-link" to="/login">Log in</Link>
              <Link className="button button-small" to="/register">Get started</Link>
            </>
          )}
        </div>
      </header>
    </>
  );
}

function Home() {
  const demo = [
    { month: "M1", readiness: 26 },
    { month: "M2", readiness: 41 },
    { month: "M3", readiness: 38 },
    { month: "M4", readiness: 64 },
    { month: "M5", readiness: 72 },
  ];
  return (
    <main>
      <section className="hero wrap">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> FUNDRAISING, WITH MORE CLARITY</p>
          <h1>Make your next raise a more <em>informed</em> conversation.</h1>
          <p className="hero-intro">Fundable helps Indian FinTech founders organize fundraising evidence and helps investors discover startups aligned to their thesis—with clear limits on what every signal means.</p>
          <div className="hero-actions">
            <a className="button" href="#platform">Explore the platform <span aria-hidden="true">↘</span></a>
            <Link className="button button-outline" to="/register">Get started</Link>
          </div>
          <p className="microcopy">No funding guarantee. No hidden composite score. Just clearer context.</p>
        </div>
        <div className="preview-card" aria-label="Safe product preview">
          <div className="preview-heading">
            <div><span className="status-dot" /> FOUNDER WORKSPACE</div>
            <span className="preview-tag">DEMO</span>
          </div>
          <h2>Build your evidence story</h2>
          <p className="muted">A view of completeness over time—not a prediction of success.</p>
          <div className="chart-label">{syntheticNotice}</div>
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={demo} margin={{ top: 8, right: 6, bottom: 0, left: -24 }}>
                <defs><linearGradient id="demoFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2d806c" stopOpacity={0.28} /><stop offset="100%" stopColor="#2d806c" stopOpacity={0.02} /></linearGradient></defs>
                <CartesianGrid stroke="#e8ece8" vertical={false} />
                <XAxis dataKey="month" tickLine={false} axisLine={false} />
                <YAxis domain={[0, 100]} tickLine={false} axisLine={false} />
                <Tooltip />
                <Area type="monotone" dataKey="readiness" stroke="#24735f" strokeWidth={2.5} fill="url(#demoFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="preview-foot"><span>Evidence completeness</span><span className="pill pill-green">Separate from funding probability</span></div>
          <div className="preview-mini">
            <div><strong>Evidence</strong><small>Missing & unverified items</small></div>
            <div><strong>Matches</strong><small>Thesis-fit ranking</small></div>
            <div><strong>Estimate</strong><small>12-month funding event</small></div>
          </div>
        </div>
      </section>

      <section className="trust-strip"><div className="wrap trust-inner"><span>Clarity over certainty</span><span>Evidence with provenance</span><span>Three outputs, kept separate</span></div></section>

      <section className="section wrap" id="platform">
        <div className="section-heading">
          <p className="eyebrow">ONE PLATFORM, DISTINCT SIGNALS</p>
          <h2>Understand the context.<br />Keep the outputs separate.</h2>
          <p>Every view explains its purpose, evidence, and limits. Nothing here promises a raise or an investment.</p>
        </div>
        <div className="output-grid">
          <article className="output-card output-primary"><span className="number">01</span><span className="card-icon">↗</span><h3>Funding probability</h3><p>A calibrated estimate of a qualifying external equity event within 12 months. It includes a model version and SHAP-based factors when a validated model is available.</p><strong>Estimate, not a guarantee.</strong></article>
          <article className="output-card"><span className="number">02</span><span className="card-icon">✓</span><h3>Founder readiness</h3><p>An evidence completeness and verifiability checklist that points out missing and unverified items.</p><strong>Evidence status, not success likelihood.</strong></article>
          <article className="output-card"><span className="number">03</span><span className="card-icon">⌕</span><h3>Investor compatibility</h3><p>A ranked view based on explicit thesis, stage, subsector, geography, and ticket-size preferences.</p><strong>Compatibility, not chance of investment.</strong></article>
        </div>
      </section>

      <section className="section section-soft">
        <div className="wrap">
          <div className="section-heading"><p className="eyebrow">MADE FOR BOTH SIDES OF THE TABLE</p><h2>One shared language for the raise.</h2></div>
          <div className="audience-grid">
            <article className="audience-card founder-card"><div className="audience-icon">F</div><p className="eyebrow">FOR FOUNDERS</p><h3>Turn scattered proof into a clearer story.</h3><p>Manage your profile, evidence checklist, secure pitch-deck files, funding estimate, analytics context, and notifications in one workspace.</p><ul><li>Profile and evidence checklist</li><li>Separate probability and readiness views</li><li>Pitch-deck upload and privacy controls</li></ul><Link to="/register" className="text-link">Create a founder account <span aria-hidden="true">→</span></Link></article>
            <article className="audience-card investor-card"><div className="audience-icon">I</div><p className="eyebrow">FOR INVESTORS</p><h3>Discover relevant companies with reasons.</h3><p>Set your thesis preferences, review eligible public founder profiles, and understand why a match appears—without mistaking fit for investment likelihood.</p><ul><li>Stage, subsector, location, and ticket filters</li><li>Ranked matches with visible criteria</li><li>Market context only when source and coverage are available</li></ul><Link to="/register" className="text-link">Create an investor account <span aria-hidden="true">→</span></Link></article>
          </div>
        </div>
      </section>

      <section className="section wrap feature-section">
        <div className="section-heading"><p className="eyebrow">TOOLS FOR THE WHOLE JOURNEY</p><h2>From first checklist to next conversation.</h2></div>
        <div className="feature-grid">
          <Feature title="Market context" text="Dated statements with source and coverage—or a clear empty state when verified facts are unavailable." icon="◷" />
          <Feature title="Analytics" text="Explore available evidence and clearly labeled demo views; no invented market claims." icon="▥" />
          <Feature title="Pitch-deck review" text="Upload PDF, PPT, or PPTX files securely. Preview and extraction depend on configured processing." icon="▤" />
          <Feature title="Grounded assistant" text="Answers cite platform policies and decline unsupported market or investment claims." icon="✳" />
          <Feature title="Dashboards" text="Founder and investor workspaces protect private information behind role-based access." icon="▦" />
          <Feature title="Notifications" text="Keep track of scoring jobs, account activity, and product updates." icon="♧" />
        </div>
      </section>

      <section className="section wrap" id="how-it-works">
        <div className="how-card"><div><p className="eyebrow">HOW IT WORKS</p><h2>Bring your evidence.<br />Keep your decisions yours.</h2><p className="muted">The platform organizes context; founders and investors make the decisions.</p></div><div className="steps"><Step number="1" title="Create your workspace" text="Choose a founder or investor account and grant consent by purpose." /><Step number="2" title="Add attributable information" text="Share profile details and evidence with source and verification context." /><Step number="3" title="Review distinct outputs" text="Use an estimate, evidence checklist, or compatibility ranking for its intended purpose." /></div></div>
      </section>
      <section className="closing-cta wrap"><div><p className="eyebrow">A BETTER STARTING POINT</p><h2>Bring more clarity to your next raise.</h2></div><Link className="button" to="/register">Get started <span aria-hidden="true">→</span></Link></section>
    </main>
  );
}

function Feature({ title, text, icon }) {
  return <article className="feature-card"><span className="feature-icon">{icon}</span><h3>{title}</h3><p>{text}</p></article>;
}

function Step({ number, title, text }) {
  return <div className="step"><span>{number}</span><div><h3>{title}</h3><p>{text}</p></div></div>;
}

function FormShell({ eyebrow, title, description, children }) {
  return <main className="form-page"><div className="form-card"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="muted">{description}</p>{children}</div></main>;
}

function Login() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const result = await request("/auth/token", jsonRequest("POST", {
        email: form.get("email"), password: form.get("password"),
      }));
      sessionStorage.setItem("fundable.session.role", result.role);
      auth.signIn(result.access_token);
      navigate(result.role === "investor" ? "/investor" : "/founder");
    } catch (apiError) {
      setError(apiError.message);
    } finally {
      setBusy(false);
    }
  }
  return <FormShell eyebrow="WELCOME BACK" title="Log in to Fundable" description="Your private workspace is protected by role-based access.">
    <form onSubmit={submit} className="form-stack">
      <label>Email address<input name="email" type="email" required autoComplete="email" /></label>
      <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
      {error && <ErrorBanner message={error} />}
      <button className="button button-full" disabled={busy}>{busy ? "Signing in…" : "Log in"}</button>
      <p className="form-note">New to Fundable? <Link to="/register">Create an account</Link></p>
    </form>
  </FormShell>;
}

function Register() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      await request("/auth/register", jsonRequest("POST", {
        email: form.get("email"), password: form.get("password"), role: form.get("role"),
        consents: [{ purpose: "account_storage", granted: form.get("accountConsent") === "on" }],
      }));
      navigate("/login", { state: { registered: true } });
    } catch (apiError) {
      setError(apiError.message);
    } finally {
      setBusy(false);
    }
  }
  return <FormShell eyebrow="START WITH CLARITY" title="Create your workspace" description="Choose a role. You can update purpose-specific consent later.">
    <form onSubmit={submit} className="form-stack">
      <label>Email address<input name="email" type="email" required autoComplete="email" /></label>
      <label>Password<input name="password" type="password" required minLength="12" autoComplete="new-password" /><small>Use at least 12 characters.</small></label>
      <fieldset><legend>I’m here as a</legend><label className="radio-row"><input type="radio" name="role" value="founder" defaultChecked /> Founder</label><label className="radio-row"><input type="radio" name="role" value="investor" /> Investor</label></fieldset>
      <label className="check-row"><input name="accountConsent" type="checkbox" required /> I consent to account information being stored to provide this service. I can export or erase my data later.</label>
      {error && <ErrorBanner message={error} />}
      <button className="button button-full" disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
      <p className="form-note">Already have an account? <Link to="/login">Log in</Link></p>
    </form>
  </FormShell>;
}

function DashboardLayout({ eyebrow, title, intro, children }) {
  return <main className="dashboard wrap"><div className="page-heading"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{intro}</p></div>{children}</main>;
}

function ConsentCenter() {
  const [notice, setNotice] = useState("");
  const [consentStates, setConsentStates] = useState({});
  const allPurposes = [
    ["profile_storage", "Store my founder/startup profile"],
    ["profile_discovery", "Share a public startup profile with investors"],
    ["model_scoring", "Use my profile evidence for a funding estimate"],
    ["document_storage", "Store my uploaded pitch decks"],
    ["investor_matching", "Use my stated investor preferences to rank matches"],
  ];
  const role = sessionStorage.getItem("fundable.session.role");
  const purposes = allPurposes.filter(([purpose]) => role === "investor"
    ? purpose === "investor_matching"
    : purpose !== "investor_matching");
  useEffect(() => {
    request("/consents").then((items) => {
      setConsentStates(Object.fromEntries(items.map((item) => [item.purpose, item.granted])));
    }).catch((error) => setNotice(error.message));
  }, []);
  async function update(purpose, granted) {
    try {
      if (granted) await request("/consents", jsonRequest("POST", { purpose, granted: true }));
      else await request(`/consents/${purpose}`, { method: "DELETE" });
      setConsentStates((current) => ({ ...current, [purpose]: granted }));
      setNotice(`${purpose.replaceAll("_", " ")} consent ${granted ? "granted" : "withdrawn"}.`);
    } catch (error) {
      setNotice(error.message);
    }
  }
  return <section className="panel consent-panel"><div className="panel-heading"><div><p className="eyebrow">YOUR CHOICES</p><h2>Purpose-specific consent</h2></div><span aria-hidden="true">⌁</span></div><p className="muted">Grant or withdraw each use independently. Withdrawal stops future processing for that purpose.</p><div className="consent-list">{purposes.map(([purpose, label]) => <div className="consent-row" key={purpose}><span>{label}<small className="consent-status">{consentStates[purpose] === undefined ? "Status not loaded" : consentStates[purpose] ? "Currently allowed" : "Currently withdrawn"}</small></span><div><button className="button button-small" onClick={() => update(purpose, true)}>Allow</button><button className="button button-quiet" onClick={() => update(purpose, false)}>Withdraw</button></div></div>)}</div>{notice && <p className="inline-notice" role="status">{notice}</p>}<small>Legal review is required before real-world use. This platform is not legal advice or a compliance certification.</small></section>;
}

function FounderDashboard() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [job, setJob] = useState(null);
  useEffect(() => {
    request("/founders/me/profile").then(setProfile).catch((err) => setError(err.message)).finally(() => setLoading(false));
  }, []);

  async function createStartup(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const evidence = {
      pitch_deck: null, incorporation_document: null, cap_table: null,
      financial_statements: null, revenue_evidence: null, customer_evidence: null, compliance_status: null,
    };
    try {
      const startup = await request("/startups", jsonRequest("POST", {
        name: form.get("name"), stage: form.get("stage"), subsector: form.get("subsector"),
        geography: form.get("geography"), raise_amount: Number(form.get("raise_amount")) || null,
        thesis: form.get("thesis"), profile_visibility: form.get("public") ? "public" : "private", evidence,
      }));
      setProfile((current) => ({ ...current, startup }));
      setNotice("Startup profile saved.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function requestScore() {
    setError("");
    try {
      const accepted = await request("/scores/predict", { method: "POST" });
      setJob(accepted);
    } catch (err) {
      setError(err.message);
    }
  }

  async function refreshJob() {
    if (!job?.job_id) return;
    try {
      const currentJob = await request(`/scores/jobs/${job.job_id}`);
      setJob((current) => ({ ...current, ...currentJob }));
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveFounderProfile(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await request("/founders/me/profile", jsonRequest("PUT", {
        display_name: form.get("display_name"),
        contact_data: { phone: form.get("phone") || "" },
      }));
      setProfile((current) => ({ ...current, display_name: form.get("display_name") }));
      setNotice("Founder profile saved.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveStartupProfile(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const startup = await request("/startups/me", jsonRequest("PUT", {
        name: form.get("name"), stage: form.get("stage"), subsector: form.get("subsector"),
        geography: form.get("geography"), raise_amount: Number(form.get("raise_amount")) || null,
        thesis: form.get("thesis"), profile_visibility: form.get("public") ? "public" : "private",
        evidence: profile.startup.evidence || {},
      }));
      setProfile((current) => ({ ...current, startup }));
      setNotice("Startup profile updated.");
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) return <LoadingPage />;
  return <DashboardLayout eyebrow="FOUNDER WORKSPACE" title="Your raise, with more context." intro="Private by default. Keep evidence readiness separate from any funding estimate.">
    {error && <ErrorBanner message={error} />}
    {notice && <p className="inline-notice" role="status">{notice}</p>}
    {!profile?.startup ? <section className="panel"><div className="panel-heading"><div><p className="eyebrow">START HERE</p><h2>Add your startup profile</h2></div></div><p className="muted">Grant profile storage consent below first. Public discovery also requires separate consent.</p><form className="form-grid" onSubmit={createStartup}>
      <label>Startup name<input name="name" required maxLength="160" /></label>
      <label>Stage<select name="stage"><option value="pre_seed">Pre-seed</option><option value="seed">Seed</option><option value="series_a">Series A</option></select></label>
      <label>FinTech subsector<input name="subsector" required placeholder="e.g. payments" /></label>
      <label>Geography<input name="geography" defaultValue="India" required /></label>
      <label>Target raise (INR, crore)<input name="raise_amount" type="number" min="0" step="0.1" /></label>
      <label>Thesis summary<textarea name="thesis" rows="3" maxLength="4000" /></label>
      <label className="check-row full-row"><input name="public" type="checkbox" /> Make the non-sensitive startup profile discoverable to investors (requires discovery consent).</label>
      <button className="button full-row">Save startup profile</button>
    </form></section> : <FounderWorkspace profile={profile} job={job} onPredict={requestScore} onRefresh={refreshJob} onSaveProfile={saveFounderProfile} onSaveStartup={saveStartupProfile} />}
    <ConsentCenter />
    <div className="two-column"><section className="panel"><p className="eyebrow">DATA & LIMITS</p><h2>Evidence with provenance</h2><p>Provide evidence with source, period, collection date, and verification state. Unsupported or future-dated information cannot enter a prediction.</p><Link to="/upload" className="text-link">Upload a pitch deck →</Link></section><section className="panel"><p className="eyebrow">PRIVACY</p><h2>Your data rights</h2><p>Export and erasure include PostgreSQL records, MongoDB documents, and uploaded files. Cross-store failure is reported rather than silently treated as success.</p><PrivacyActions /></section></div>
  </DashboardLayout>;
}

function FounderWorkspace({ profile, job, onPredict, onRefresh, onSaveProfile, onSaveStartup }) {
  const startup = profile.startup;
  const result = job?.result || job?.founder_readiness;
  const readiness = result?.founder_readiness || result;
  const funding = job?.result?.funding_probability;
  return <>
    <div className="welcome-strip"><div><span className="status-dot" /><div><strong>{startup.name}</strong><small>{startup.stage.replaceAll("_", " ")} · {startup.subsector} · {startup.geography}</small></div></div><span className="pill">{startup.profile_visibility} profile</span></div>
    <details className="panel edit-details"><summary>Edit founder and startup profile</summary><div className="two-column edit-grid">
      <form className="form-stack" onSubmit={onSaveProfile}><h3>Founder profile</h3><label>Display name<input name="display_name" defaultValue={profile.display_name || ""} required /></label><label>Contact phone<input name="phone" type="tel" defaultValue={profile.contact_data?.phone || ""} /></label><button className="button button-small">Save founder profile</button></form>
      <form className="form-stack" onSubmit={onSaveStartup}><h3>Startup profile</h3><label>Name<input name="name" defaultValue={startup.name} required /></label><label>Stage<select name="stage" defaultValue={startup.stage}><option value="pre_seed">Pre-seed</option><option value="seed">Seed</option><option value="series_a">Series A</option></select></label><label>Subsector<input name="subsector" defaultValue={startup.subsector} required /></label><label>Geography<input name="geography" defaultValue={startup.geography} required /></label><label>Target raise (INR, crore)<input name="raise_amount" type="number" min="0" step="0.1" defaultValue={startup.raise_amount ?? ""} /></label><label>Thesis summary<textarea name="thesis" rows="3" defaultValue={startup.thesis || ""} /></label><label className="check-row"><input name="public" type="checkbox" defaultChecked={startup.profile_visibility === "public"} /> Public discovery</label><button className="button button-small">Save startup profile</button></form>
    </div></details>
    <div className="output-grid dashboard-output">
      <section className="output-card output-primary"><span className="number">01 · ESTIMATE</span><h2>Funding probability</h2><p className="muted">Qualifying external equity funding within 12 months.</p>{funding == null ? <div className="empty-state">{job?.error_code ? `Estimate unavailable: ${job.error_code}` : "No validated estimate available yet."}</div> : <div className="big-value">{(funding * 100).toFixed(1)}<small>%</small></div>}<p className="disclaimer">An estimate, not a guarantee. A score appears only when a validated model, dated features, and SHAP explanation are available.</p><div className="button-row"><button className="button button-small" onClick={onPredict}>Request estimate</button>{job?.job_id && <button className="button button-outline button-small" onClick={onRefresh}>Refresh job</button>}</div>{job?.status && <small>Job status: {job.status}{job.error_code ? ` · ${job.error_code}` : ""}</small>}{job?.result?.top_factors && <FactorList factors={job.result.top_factors} />}</section>
      <section className="output-card"><span className="number">02 · EVIDENCE</span><h2>Founder readiness</h2><p className="muted">Completeness and verifiability—not success likelihood.</p><div className="empty-state">{readiness?.completeness != null ? `${Math.round(readiness.completeness * 100)}% evidence present` : "Checklist is separate from the funding estimate."}</div><ul className="evidence-list">{(readiness?.missing_evidence || ["Profile evidence", "Financial statements", "Customer evidence"]).map((item) => <li key={item}><span aria-hidden="true">○</span> Missing: {item.replaceAll("_", " ")}</li>)}{(readiness?.unverified_evidence || []).map((item) => <li key={item}><span aria-hidden="true">!</span> Unverified: {item.replaceAll("_", " ")}</li>)}</ul></section>
      <section className="output-card"><span className="number">03 · RANKING</span><h2>Investor compatibility</h2><p className="muted">A separate preference-based ranking for investors.</p><div className="empty-state">Investor matching is not a probability of investment.</div><p className="disclaimer">Compatibility is not the chance of receiving investment.</p></section>
    </div>
    <section className="panel"><div className="panel-heading"><div><p className="eyebrow">NEXT ACTIONS</p><h2>Build a stronger evidence trail</h2></div><Link className="text-link" to="/analytics">Open analytics →</Link></div><div className="action-grid"><Action label="Add supporting evidence" text="Track source and verification." href="/founder" /><Action label="Upload your pitch deck" text="PDF, PPT, or PPTX up to the configured size." href="/upload" /><Action label="Ask a platform question" text="Grounded answers with citations." href="/assistant" /></div></section>
  </>;
}

function FactorList({ factors }) {
  return <div className="factor-list"><strong>SHAP top factors</strong>{factors.map((factor) => <span key={factor.feature}>{factor.feature}: {factor.shap_value > 0 ? "+" : ""}{factor.shap_value.toFixed(3)}</span>)}</div>;
}

function Action({ label, text, href }) {
  return <Link className="action-tile" to={href}><strong>{label}</strong><small>{text}</small><span aria-hidden="true">↗</span></Link>;
}

function InvestorDashboard() {
  const [preferences, setPreferences] = useState(null);
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedStartup, setSelectedStartup] = useState(null);
  useEffect(() => {
    request("/investors/me/preferences").then(setPreferences).catch((err) => setError(err.message)).finally(() => setLoading(false));
  }, []);
  async function savePreferences(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await request("/investors/me/preferences", jsonRequest("PUT", {
        stages: [form.get("stage")], subsectors: [form.get("subsector")],
        geographies: [form.get("geography")], ticket_min: Number(form.get("ticket_min")),
        ticket_max: Number(form.get("ticket_max")), thesis_terms: form.get("thesis_terms").split(",").map((item) => item.trim()).filter(Boolean),
      }));
      setNotice("Preferences saved. Grant investor matching consent to see eligible matches.");
    } catch (err) {
      setError(err.message);
    }
  }
  async function loadMatches() {
    try {
      const response = await request("/matches");
      setMatches(response.matches || []);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }
  async function viewStartup(startupId) {
    try {
      setSelectedStartup(await request(`/startups/${startupId}`));
    } catch (err) {
      setError(err.message);
    }
  }
  if (loading) return <LoadingPage />;
  return <DashboardLayout eyebrow="INVESTOR WORKSPACE" title="Discover with your thesis in view." intro="Eligible startup profiles are ranked by explicit compatibility criteria—not by probability of investment.">
    {error && <ErrorBanner message={error} />}
    {notice && <p className="inline-notice" role="status">{notice}</p>}
    <ConsentCenter />
    <div className="two-column"><section className="panel"><p className="eyebrow">YOUR THESIS</p><h2>Set matching preferences</h2><form className="form-stack" onSubmit={savePreferences}>
      <label>Stage<select name="stage" defaultValue={preferences?.stages?.[0] || "seed"}><option value="pre_seed">Pre-seed</option><option value="seed">Seed</option><option value="series_a">Series A</option></select></label>
      <label>Subsector<input name="subsector" defaultValue={preferences?.subsectors?.[0] || "payments"} required /></label>
      <label>Geography<input name="geography" defaultValue={preferences?.geographies?.[0] || "India"} required /></label>
      <div className="form-grid"><label>Minimum ticket<input name="ticket_min" type="number" min="0" step="0.1" defaultValue={preferences?.ticket_min ?? 1} /></label><label>Maximum ticket<input name="ticket_max" type="number" min="0.1" step="0.1" defaultValue={preferences?.ticket_max ?? 5} /></label></div>
      <label>Thesis terms (comma-separated)<input name="thesis_terms" defaultValue={preferences?.thesis_terms?.join(", ") || "payments, merchants"} /></label>
      <button className="button">Save preferences</button>
    </form></section><section className="panel"><p className="eyebrow">RANKED DISCOVERY</p><h2>Compatible startups</h2><p className="muted">Only public profiles with active discovery consent appear here.</p><button className="button button-outline" onClick={loadMatches}>Refresh matches</button><div className="matches-list">{matches.map((match) => <article className="match-card" key={match.startup_id}><div><button className="match-name" onClick={() => viewStartup(match.startup_id)}>{match.startup_id}</button><span>{match.compatibility_score}/100 compatibility</span></div><p>{match.reasons.join(" · ") || "Preference overlap needs review"}</p><small>{match.disclaimer}</small></article>)}{matches.length === 0 && <div className="empty-state">No eligible matches yet. Update preferences or check back when public profiles are available.</div>}</div>{selectedStartup && <div className="selected-startup"><h3>{selectedStartup.name}</h3><p>{selectedStartup.stage} · {selectedStartup.subsector} · {selectedStartup.geography}</p><p>{selectedStartup.thesis}</p></div>}<p className="disclaimer">Compatibility is not the chance of receiving investment.</p></section></div>
    <div className="action-grid"><Action label="Analytics & market context" text="Sources, dates, and coverage when available." href="/analytics" /><Action label="Ask a grounded question" text="No invented market facts or advice." href="/assistant" /><Action label="Notifications" text="Review account updates." href="/notifications" /></div>
  </DashboardLayout>;
}

function AnalyticsPage() {
  const [filter, setFilter] = useState("all");
  const series = {
    all: [{ month: "Jan", index: 22 }, { month: "Feb", index: 37 }, { month: "Mar", index: 31 }, { month: "Apr", index: 46 }],
    founders: [{ month: "Jan", index: 15 }, { month: "Feb", index: 28 }, { month: "Mar", index: 24 }, { month: "Apr", index: 39 }],
    investors: [{ month: "Jan", index: 34 }, { month: "Feb", index: 42 }, { month: "Mar", index: 37 }, { month: "Apr", index: 53 }],
  };
  const data = series[filter];
  return <DashboardLayout eyebrow="PREDICTIVE ANALYTICS" title="Context before conclusions." intro="Market statements are shown only with an attributable source, date, and coverage. None were supplied for this workspace.">
    <div className="notice-card"><span className="notice-icon">i</span><div><strong>No verified market facts available</strong><p>There is no supplied project PDF or market dataset in this workspace. No market size, funding trend, or outcome claim is presented.</p></div></div>
    <div className="two-column"><section className="panel"><p className="eyebrow">SAFE DEMO VIEW</p><h2>Illustrative index</h2><p className="chart-label">{syntheticNotice}</p><label className="demo-filter">Demo filter<select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All demo segments</option><option value="founders">Founder demo</option><option value="investors">Investor demo</option></select></label><div className="chart-wrap analytics-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data}><CartesianGrid stroke="#e8ece8" vertical={false} /><XAxis dataKey="month" /><YAxis /><Tooltip /><Area dataKey="index" stroke="#24735f" fill="#d9ebe4" /></AreaChart></ResponsiveContainer></div><small>Generated illustrative values only; not observed fundraising or market data.</small></section><section className="panel"><p className="eyebrow">DATA COVERAGE</p><h2>Source ledger</h2><div className="empty-state">No externally sourced market series have been configured. Each future statement must include a source, publication date, and coverage window.</div></section></div>
    <div className="feature-grid compact-grid"><Feature title="Filter by subsector" text="Payments, lending, wealth, and more when attributable data is available." icon="⌕" /><Feature title="Review source context" text="Date, source, and coverage accompany every displayed market fact." icon="◷" /><Feature title="Ask the assistant" text="The grounded assistant declines unsupported market questions." icon="✳" /></div>
  </DashboardLayout>;
}

function PitchDeckPage() {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  async function upload(event) {
    event.preventDefault();
    setError("");
    const form = new FormData();
    form.append("file", event.currentTarget.elements.file.files[0]);
    try {
      const result = await request("/pitch-decks", { method: "POST", body: form });
      setStatus(`Uploaded ${result.filename}. Processing status: ${result.status}.`);
    } catch (err) {
      setError(err.message);
    }
  }
  return <DashboardLayout eyebrow="SECURE DOCUMENTS" title="Your pitch deck, protected." intro="Upload a PDF, PPT, or PPTX. Files are stored outside the database and accessible only to their owner.">
    <section className="panel upload-panel"><p className="eyebrow">UPLOAD</p><h2>Choose a deck</h2><p className="muted">Maximum size is controlled by the server configuration. Document extraction is not enabled in this deployment.</p><form className="form-stack" onSubmit={upload}><label>Pitch deck file<input name="file" type="file" accept=".pdf,.ppt,.pptx,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation" required /></label><button className="button">Upload securely</button></form>{status && <p role="status" className="inline-notice">{status}</p>}{error && <ErrorBanner message={error} />}</section>
    <section className="notice-card"><span className="notice-icon">!</span><div><strong>Consent and privacy</strong><p>Document storage requires purpose-specific consent. Export and account erasure include uploaded files. Legal review is required before real-world use.</p></div></section>
  </DashboardLayout>;
}

function AssistantPage() {
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const question = new FormData(event.currentTarget).get("question");
    try {
      setAnswer(await request("/assistant/ask", jsonRequest("POST", { question })));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return <DashboardLayout eyebrow="GROUNDED HELP" title="Ask about platform signals." intro="Answers are limited to attributable product policies. Market facts and investment advice are never invented.">
    <section className="panel assistant-panel"><div className="assistant-mark">✳</div><p className="eyebrow">PLATFORM ASSISTANT</p><h2>What would you like to understand?</h2><p className="muted">This deployment uses a curated, citation-backed policy helper; no generative AI provider or market-data source is configured.</p><form className="form-stack" onSubmit={submit}><label>Your question<textarea name="question" minLength="2" maxLength="1000" required rows="3" placeholder="How is readiness different from funding probability?" /></label><button className="button" disabled={busy}>{busy ? "Checking sources…" : "Ask"}</button></form>{error && <ErrorBanner message={error} />}{answer && <div className="assistant-answer" role="status"><strong>{answer.answer}</strong>{answer.citations.length > 0 && <p>Sources: {answer.citations.map((source) => <code key={source}>{source}</code>)}</p>}<small>Grounding status: {answer.grounding_status.replaceAll("_", " ")}</small></div>}</section>
  </DashboardLayout>;
}

function NotificationsPage() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { request("/notifications").then(setItems).catch((err) => setError(err.message)); }, []);
  async function markRead(id) {
    try {
      await request(`/notifications/${id}/read`, { method: "PATCH" });
      setItems((current) => current.map((item) => item.id === id ? { ...item, read: true } : item));
    } catch (err) {
      setError(err.message);
    }
  }
  return <DashboardLayout eyebrow="UPDATES" title="Notifications" intro="Keep track of activity in your account."><section className="panel">{error && <ErrorBanner message={error} />}{items === null ? <LoadingInline /> : items.length === 0 ? <div className="empty-state">You’re all caught up. New account updates will appear here.</div> : items.map((item) => <article className={`notification ${item.read ? "is-read" : ""}`} key={item.id}><div><strong>{item.title}</strong><p>{item.body}</p><small>{new Date(item.created_at).toLocaleString()}</small></div>{!item.read && <button className="button button-small" onClick={() => markRead(item.id)}>Mark read</button>}</article>)}</section></DashboardLayout>;
}

function PrivacyActions() {
  const [message, setMessage] = useState("");
  async function exportData() {
    try {
      const data = await request("/privacy/export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "fundable-data-export.json";
      link.click();
      URL.revokeObjectURL(url);
      setMessage("Export downloaded.");
    } catch (error) {
      setMessage(error.message);
    }
  }
  async function eraseData() {
    if (!window.confirm("Permanently erase your account data and stored files? This cannot be undone.")) return;
    try {
      await request("/privacy/account", { method: "DELETE" });
      clearToken();
      sessionStorage.removeItem("fundable.session.role");
      window.location.assign("/");
    } catch (error) {
      setMessage(error.message);
    }
  }
  return <div className="button-row"><button className="button button-outline button-small" onClick={exportData}>Export my data</button><button className="button button-danger button-small" onClick={eraseData}>Erase account</button>{message && <small role="status">{message}</small>}</div>;
}

function LoadingPage() {
  return <main className="dashboard wrap"><div className="loading-state" role="status"><span className="spinner" /> Loading your workspace…</div></main>;
}
function LoadingInline() {
  return <div className="loading-state" role="status"><span className="spinner" /> Loading…</div>;
}
function ErrorBanner({ message }) {
  return <div className="error-banner" role="alert"><strong>Something needs attention.</strong><span>{message}</span></div>;
}

function DashboardRedirect() {
  const role = sessionStorage.getItem("fundable.session.role");
  return <Navigate to={role === "investor" ? "/investor" : "/founder"} replace />;
}

function AppRoutes() {
  return <>
    <Header />
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/dashboard" element={<RequireAuth><DashboardRedirect /></RequireAuth>} />
      <Route path="/founder" element={<RequireAuth role="founder"><FounderDashboard /></RequireAuth>} />
      <Route path="/investor" element={<RequireAuth role="investor"><InvestorDashboard /></RequireAuth>} />
      <Route path="/analytics" element={<RequireAuth><AnalyticsPage /></RequireAuth>} />
      <Route path="/upload" element={<RequireAuth role="founder"><PitchDeckPage /></RequireAuth>} />
      <Route path="/assistant" element={<RequireAuth><AssistantPage /></RequireAuth>} />
      <Route path="/notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />
      <Route path="*" element={<main className="dashboard wrap"><div className="empty-state">This page isn’t available. <Link to="/">Return home</Link></div></main>} />
    </Routes>
    <footer className="site-footer"><div className="wrap footer-inner"><Link className="brand" to="/"><span className="brand-mark">F</span> fundable</Link><p>Estimates, evidence, and compatibility are distinct tools—not promises.</p><small>Legal review required before real-world use. Not legal or investment advice.</small></div></footer>
  </>;
}

export default function App() {
  return <AuthProvider><AppRoutes /></AuthProvider>;
}
