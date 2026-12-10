import { Link } from "react-router-dom";
import { syntheticNotice } from "../../utils/constants.js";

const iconPaths = {
 founder: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
 investor: <><path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/></>,
 evidence: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/><path d="m9 10 2 2 4-4"/></>,
 chart: <><path d="M3 3v18h18"/><path d="m7 14 4-4 4 3 6-7"/></>,
 document: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></>,
 shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
 arrow: <><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></>,
 chevron: <path d="m9 18 6-6-6-6"/>,
 clock: <><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></>,
 check: <path d="m5 12 4 4L19 6"/>,
 lock: <><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></>,
 layers: <><path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 17l9 5 9-5"/></>,
 spark: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z"/><path d="m19 14 1.2 2.8L23 18l-2.8 1.2L19 22l-1.2-2.8L15 18l2.8-1.2L19 14Z"/></>,
};

function Icon({ name, size = 22, className = "" }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{iconPaths[name]}</svg>;
}

const factors = [
  { icon: "founder", title: "Company profile", text: "The team, product, stage, and context a founder chooses to share." },
  { icon: "chart", title: "Traction and financial evidence", text: "Source-reported figures with their periods and supporting evidence." },
  { icon: "document", title: "Document readiness", text: "Which materials are present, missing, or still need verification." },
  { icon: "layers", title: "Investor thesis fit", text: "Stage, sector, geography, and ticket preferences shown as compatibility." },
];

const founderSteps = ["Create a founder account", "Add company context and evidence", "Review readiness and missing items"];
const investorSteps = ["Create an investor account", "Set your investment preferences", "Review startups shared for discovery"];

export default function Home() {
  return (
    <main id="top" className="ff-landing">
      <section className="ff-home-hero" aria-labelledby="home-title">
        <div className="ff-home-copy">
          <p className="ff-home-eyebrow">Made for founders &amp; investors <span aria-hidden="true">·</span> Clearer FinTech fundraising conversations</p>
          <h1 id="home-title">Make Your Next Raise a More<br className="ff-desktop-break" /> Informed Conversation</h1>
          <p className="ff-home-lead">FinForge helps FinTech founders get their fundraising story in order and helps investors discover startups that fit their thesis—with clear, honest limits on what every insight means.</p>
          <div className="ff-home-actions">
            <a className="ff-home-button ff-home-button-primary" href="#how-it-helps">See How It Works</a>
            <Link className="ff-home-button ff-home-button-secondary" to="/register">Get started</Link>
          </div>
          <p className="ff-home-disclaimer">No funding guarantees. No hidden scores. Just clearer context ({syntheticNotice}).</p>
        </div>

        <div className="ff-wave-stage" role="img" aria-label={`Decorative illustration. All callouts are sample data: ${syntheticNotice}`}>
          <div className="ff-wave-callout ff-wave-callout-left"><span>Diligence Readiness</span><strong>+72.0% Sample</strong></div>
          <div className="ff-wave-callout ff-wave-callout-mid"><strong>12-Mo Outlook</strong><small>Illustration only</small></div>
          <div className="ff-wave-callout ff-wave-callout-right"><span>Missing Items</span><strong>-2 Docs Needed</strong></div>
          <svg className="ff-wave-svg" viewBox="0 0 1600 250" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id="ff-wave-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#159B68" stopOpacity=".18"/><stop offset="1" stopColor="#159B68" stopOpacity=".04"/></linearGradient></defs>
            <path d="M0 155 C70 175 105 200 155 170 S245 110 285 135 S365 220 405 190 S470 85 520 105 S610 165 650 145 S735 85 775 125 S835 220 875 210 S955 165 1000 185 S1085 235 1120 205 S1185 55 1230 50 S1310 115 1350 95 S1435 55 1475 80 S1550 140 1600 170 L1600 250 L0 250 Z" fill="url(#ff-wave-fill)"/>
            <path d="M0 155 C70 175 105 200 155 170 S245 110 285 135 S365 220 405 190 S470 85 520 105 S610 165 650 145 S735 85 775 125 S835 220 875 210 S955 165 1000 185 S1085 235 1120 205 S1185 55 1230 50 S1310 115 1350 95 S1435 55 1475 80 S1550 140 1600 170" fill="none" stroke="#159B68" strokeWidth="4" vectorEffect="non-scaling-stroke"/>
          </svg>
        </div>
      </section>

      <section id="how-it-helps" className="ff-home-section ff-home-value-section">
        <div className="ff-home-section-heading"><p className="ff-home-kicker">How it helps</p><h2>One clearer conversation for both sides</h2><p>Bring useful context to fundraising and investment discussions while keeping the source and limits of each insight visible.</p></div>
        <div className="ff-role-cards">
          <article className="ff-role-card"><div className="ff-home-icon"><Icon name="founder" /></div><p className="ff-home-kicker">For founders</p><h3>Bring your story and evidence together</h3><p>Organize company details, supporting documents, and traction evidence. See what is present and what still needs attention.</p><Link to="/register" className="ff-home-text-link">Create a founder account <Icon name="arrow" size={18}/></Link></article>
          <article className="ff-role-card"><div className="ff-home-icon"><Icon name="investor" /></div><p className="ff-home-kicker">For investors</p><h3>Find startups aligned with your thesis</h3><p>Use the preferences and company information shared for discovery to understand fit, with compatibility kept separate from investment outcomes.</p><Link to="/register" className="ff-home-text-link">Create an investor account <Icon name="arrow" size={18}/></Link></article>
        </div>
      </section>

      <section id="what-we-look-at" className="ff-home-section ff-home-factors-section">
        <div className="ff-home-section-heading"><p className="ff-home-kicker">What we look at</p><h2>Context matters as much as the numbers</h2><p>FinForge keeps evidence readiness, funding estimates, and investor compatibility distinct. Each depends on available data and has limits.</p></div>
        <div className="ff-factor-grid">{factors.map((factor) => <article className="ff-factor-card" key={factor.title}><div className="ff-home-icon"><Icon name={factor.icon}/></div><h3>{factor.title}</h3><p>{factor.text}</p></article>)}</div>
        <div className="ff-honesty-note"><Icon name="shield" size={20}/><p><strong>Clear limits, by design.</strong> No funding guarantee, hidden score, or claim that incomplete evidence proves business performance.</p></div>
      </section>

      <section id="getting-started" className="ff-home-section ff-home-steps-section">
        <div className="ff-home-section-heading"><p className="ff-home-kicker">Getting started</p><h2>A straightforward path to better prepared conversations</h2><p>Choose the role that fits you. Registration and access use the existing FinForge account flow.</p></div>
        <div className="ff-steps-columns">
          <div className="ff-steps-card"><h3><Icon name="founder"/> Founder path</h3>{founderSteps.map((step, i) => <div className="ff-step" key={step}><span>{i + 1}</span><p>{step}</p></div>)}<Link className="ff-home-button ff-home-button-primary" to="/register">Get started as a founder <Icon name="arrow" size={18}/></Link></div>
          <div className="ff-steps-card"><h3><Icon name="investor"/> Investor path</h3>{investorSteps.map((step, i) => <div className="ff-step" key={step}><span>{i + 1}</span><p>{step}</p></div>)}<Link className="ff-home-button ff-home-button-primary" to="/register">Get started as an investor <Icon name="arrow" size={18}/></Link></div>
        </div>
      </section>

      <section className="ff-home-preview" aria-labelledby="preview-title">
        <div className="ff-preview-copy"><p className="ff-home-kicker">A clearer view</p><h2 id="preview-title">Know what an insight can—and cannot—tell you.</h2><p>Readiness describes evidence completeness. Compatibility describes preference alignment. A funding probability is only available when validated model artifacts and suitable evidence exist.</p><Link to="/login" className="ff-home-text-link">Log in to FinForge <Icon name="arrow" size={18}/></Link></div>
        <div className="ff-preview-card"><div className="ff-preview-label"><Icon name="spark" size={18}/>Illustrative interface — {syntheticNotice}</div><div className="ff-preview-top"><span>Evidence overview</span><span className="ff-preview-sample">SAMPLE</span></div><div className="ff-preview-line"><span>Company details</span><b><i style={{width:"76%"}}/></b><small>Example</small></div><div className="ff-preview-line"><span>Financial evidence</span><b><i style={{width:"54%"}}/></b><small>Example</small></div><div className="ff-preview-line"><span>Documents</span><b><i style={{width:"68%"}}/></b><small>Example</small></div><p className="ff-preview-foot">Illustration only. Not a real company profile or performance result.</p></div>
      </section>

      <section className="ff-home-last-cta"><div><p className="ff-home-kicker">Start with clarity</p><h2>Make your next fundraising conversation more informed.</h2><p>Choose founder or investor when you create your account.</p></div><div className="ff-home-actions"><Link className="ff-home-button ff-home-button-primary" to="/register">Create an account <Icon name="arrow" size={18}/></Link><Link className="ff-home-button ff-home-button-secondary" to="/login">Log in</Link></div></section>
    </main>
  );
}
