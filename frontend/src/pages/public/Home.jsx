import { useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, Line, LineChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { syntheticNotice } from "../../utils/constants.js";

export default function Home() {
  const [activeSignal, setActiveSignal] = useState(0);
  const [testimonialIdx, setTestimonialIdx] = useState(0);
  const [briefingEmail, setBriefingEmail] = useState("");
  const [briefingSaved, setBriefingSaved] = useState(false);

  const heroWave = [
    { step: "M1", value: 42 },
    { step: "M2", value: 34 },
    { step: "M3", value: 52 },
    { step: "M4", value: 28 },
    { step: "M5", value: 62 },
    { step: "M6", value: 48 },
    { step: "M7", value: 58 },
    { step: "M8", value: 24 },
    { step: "M9", value: 33 },
    { step: "M10", value: 23 },
    { step: "M11", value: 74 },
    { step: "M12", value: 54 },
    { step: "M13", value: 66 },
    { step: "M14", value: 40 },
  ];

  const dualSeries = [
    { step: "1", readiness: 78, thesisFit: 36 },
    { step: "2", readiness: 55, thesisFit: 58 },
    { step: "3", readiness: 56, thesisFit: 42 },
    { step: "4", readiness: 34, thesisFit: 74 },
    { step: "5", readiness: 34, thesisFit: 64 },
    { step: "6", readiness: 68, thesisFit: 46 },
  ];

  const stackedSignals = [
    {
      num: "01",
      title: "12-Month Fundraising Outlook",
      p1: "Gives founders a clear, realistic view of how their startup stacks up for raising an equity round over the next 12 months—along with the key factors behind that outlook.",
      p2: "It’s a helpful planning guide, not a guarantee of funding or a promise that your business will break even tomorrow.",
      cta: "Start Founder Profile",
      to: "/register",
      metric: "12-Month Equity Round Outlook",
      bars: ["84%", "68%", "90%"],
    },
    {
      num: "02",
      title: "Diligence & Readiness Checklist",
      p1: "Shows what investors typically look for before writing a check—such as incorporation papers, cap table clarity, financial numbers, customer traction, and pitch deck completeness.",
      p2: "Helps you spot missing or unverified documents early so you don’t walk into investor meetings unprepared.",
      cta: "Check Your Readiness",
      to: "/register",
      metric: "Pitch Deck · Financials · Cap Table · Traction",
      bars: ["76%", "88%", "62%"],
    },
    {
      num: "03",
      title: "Investor Thesis & Deal Fit",
      p1: "Connects founders and investors around practical basics: funding stage (Pre-Seed, Seed, Series A), FinTech category (payments, lending, wealth, insurtech, regtech), location, and check size.",
      p2: "A strong match means your goals line up on paper—not an automatic investment commitment.",
      cta: "Set Investor Preferences",
      to: "/register",
      metric: "Stage · Subsector · Geography · Check Size",
      bars: ["90%", "74%", "82%"],
    },
    {
      num: "04",
      title: "Pitch Deck & Document Sharing",
      p1: "Upload your pitch deck (PDF, PPT, or PPTX) in one place and stay in full control of who gets to see what.",
      p2: "You decide what stays private and what you want to share—and you can export or delete your data anytime.",
      cta: "Upload Pitch Deck",
      to: "/upload",
      metric: "Private by Default · Easy Deck Sharing",
      bars: ["82%", "70%", "92%"],
    },
    {
      num: "05",
      title: "Market Context & Fair Privacy",
      p1: "Puts individual startup progress next to broader sector trends—like funding activity, market growth, interest rates, and regulations—without making up numbers.",
      p2: "Built around India’s DPDP Act, 2023 so your personal data is used only for the purposes you approve.",
      cta: "Explore Analytics",
      to: "/analytics",
      metric: "Clear Limits · Full Privacy Control",
      bars: ["88%", "79%", "86%"],
    },
  ];

  const clientPillars = [
    {
      icon: "↗",
      title: "Built for Founders",
      text: "Organize your traction, pitch deck, and key documents in one clean workspace—and see where your fundraising story is strong or still missing proof.",
    },
    {
      icon: "⌕",
      title: "Built for Investors",
      text: "Spend less time sorting through cold pitches. Filter startups by stage, FinTech focus, check size, and geography with clear reasons behind every match.",
    },
    {
      icon: "⌁",
      title: "Honest & Transparent",
      text: "No black-box hype or false promises. Every insight explains what it covers, where the numbers come from, and what it cannot predict.",
    },
  ];

  const processCards = [
    {
      title: "1. Create Your Account",
      text: "Sign up as a founder or investor and choose the exact permissions you’re comfortable sharing.",
    },
    {
      title: "2. Share Your Story & Proof",
      text: "Add your startup details, traction, or investment thesis—and upload your pitch deck when ready.",
    },
    {
      title: "3. Spot Gaps & Fit Early",
      text: "Review your readiness checklist, fundraising outlook, and thesis matches side by side without mixing them up.",
    },
    {
      title: "4. Have Better Conversations",
      text: "Walk into calls with clearer expectations on both sides—while keeping every final decision in your hands.",
    },
  ];

  const testimonials = [
    {
      quote: "“As a founder, knowing which documents and metrics were missing before investor calls saved us weeks of back-and-forth.”",
      name: "Rohan Kulkarni",
      role: "Founder, FinLedger India",
    },
    {
      quote: "“It’s refreshing to see stage, check size, and subsector fit laid out clearly instead of guessing whether a deck matches our fund.”",
      name: "Meera Nair",
      role: "Partner, Sahyadri Capital",
    },
    {
      quote: "“Having our pitch deck, readiness gaps, and privacy settings in one place made fundraising feel much more structured.”",
      name: "Siddharth Verma",
      role: "Co-Founder, ClearPay Bharat",
    },
  ];

  function submitBriefing(event) {
    event.preventDefault();
    if (!briefingEmail.trim()) return;
    setBriefingSaved(true);
    setBriefingEmail("");
  }

  return (
    <main id="top" className="ff-landing">
      {/* 1. HERO WITH FULL-BLEED WAVE CHART & FLOATING CALLOUTS */}
      <section className="ff-hero">
        <div className="wrap ff-hero-copy">
          <p className="ff-sub-pill">Made for founders & investors · Clearer FinTech fundraising conversations</p>
          <h1>
            Make Your Next Raise a More
            <br />
            Informed Conversation
          </h1>
          <p className="ff-hero-lead">
            FinForge helps FinTech founders get their fundraising story in order and helps
            investors discover startups that fit their thesis—with clear, honest limits on what
            every insight means.
          </p>
          <div className="ff-hero-actions">
            <a className="button" href="#signals">See How It Works</a>
            <Link className="button button-outline" to="/register">Get started</Link>
          </div>
          <p className="ff-hero-note">
            No funding guarantees. No hidden scores. Just clearer context ({syntheticNotice}).
          </p>
        </div>

        <div className="ff-hero-chart-stage" aria-label="Sample fundraising readiness preview">
          <div className="ff-float-box ff-float-left">
            <span>Diligence Readiness</span>
            <strong className="ff-pos">+72.0% Sample</strong>
          </div>
          <div className="ff-float-box ff-float-mid">
            <strong>12-Mo Outlook</strong>
          </div>
          <div className="ff-float-box ff-float-right">
            <span>Missing Items</span>
            <strong className="ff-neg">-2 Docs Needed</strong>
          </div>

          <div className="ff-hero-wave">
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={heroWave} margin={{ top: 28, right: 0, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="ffHeroGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1ca664" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#1ca664" stopOpacity={0.08} />
                  </linearGradient>
                </defs>
                <Tooltip
                  formatter={(val) => [`${val}% (${syntheticNotice})`, "Readiness"]}
                  contentStyle={{ borderRadius: "10px", border: "1px solid #e1e8e3", fontSize: "12px" }}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="#1ca664"
                  strokeWidth={4}
                  fill="url(#ffHeroGrad)"
                  activeDot={{ r: 8, fill: "#fff", stroke: "#1ca664", strokeWidth: 4 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* 2. EMERALD GRADIENT TRUST STRIP */}
      <section className="ff-emerald-band">
        <div className="wrap ff-emerald-center">
          <h2>Clarity Over Guesswork</h2>
          <p>
            Fundraising readiness, deal fit, and funding outlook are three different things—we keep
            them separate so neither side gets misled.
          </p>
          <div className="ff-band-marks">
            <span>Payments & Lending</span>
            <span>Pitch Readiness</span>
            <span>Thesis Matching</span>
            <span>Clear Explanations</span>
            <span>Your Data, Your Choice</span>
          </div>
        </div>
      </section>

      {/* 3. STACKED ACCORDION SIGNALS */}
      <section id="signals" className="ff-section wrap">
        <div className="ff-center-head">
          <span className="ff-bracket">[ One Platform, Distinct Signals ]</span>
          <h2>
            Understand the Picture. <span className="ff-soft-word">Keep Every</span>
            <br />
            <span className="ff-soft-word">Insight</span> Clear.
          </h2>
          <p>
            Every section tells you what it shows, what evidence supports it, and where its limits are.
          </p>
        </div>

        <div className="ff-stack-list">
          {stackedSignals.map((item, idx) => {
            const open = activeSignal === idx;
            return (
              <div
                key={item.num}
                className={`ff-stack-item ${open ? "is-open" : ""}`}
                style={{ "--i": idx }}
                onClick={() => setActiveSignal(idx)}
              >
                <div className="ff-stack-top">
                  <h3>{item.title}</h3>
                  <span className="ff-stack-index">{item.num}</span>
                </div>

                {open && (
                  <div className="ff-stack-content">
                    <div className="ff-stack-text">
                      <p>{item.p1}</p>
                      <p>{item.p2}</p>
                      <Link className="button" to={item.to}>{item.cta}</Link>
                    </div>
                    <div className="ff-stack-card-ui">
                      <div className="ff-ui-badge">FEATURE {item.num} · PLAIN & TRANSPARENT</div>
                      <div className="ff-ui-title">{item.metric}</div>
                      <div className="ff-ui-bars">
                        {item.bars.map((w, bIdx) => (
                          <span key={bIdx} style={{ width: w }} />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. THREE-COLUMN WHAT WE LOOK AT (FOUNDER, INVESTOR, MARKET) */}
      <section id="taxonomy" className="ff-section wrap">
        <div className="ff-row-head">
          <div>
            <span className="ff-bracket">[ What Shapes a Raise ]</span>
            <h2>
              <span className="ff-soft-word">Three Sides of</span> Every
              <br />
              <span className="ff-soft-word">Fundraising</span> Story
            </h2>
          </div>
          <p>
            A good round isn’t just about a pitch deck—it depends on the team, the investor’s
            mandate, and the timing in the market.
          </p>
        </div>

        <div className="ff-three-cols">
          <article className="ff-grey-card">
            <div className="ff-dark-circle">01</div>
            <h3>The Founding Team & Traction</h3>
            <p>
              Experience in the sector, how well co-founders work together, past wins or lessons,
              customer and revenue traction, compliance standing, and how complete your pitch materials are.
            </p>
          </article>

          <article className="ff-grey-card">
            <div className="ff-dark-circle">02</div>
            <h3>The Investor’s Thesis & Fit</h3>
            <p>
              Preferred stage and check size, FinTech subsectors they back, whether they lead rounds
              or co-invest, how fast they move, and past portfolio patterns.
            </p>
          </article>

          <article className="ff-grey-card">
            <div className="ff-dark-circle">03</div>
            <h3>The Broader Market Climate</h3>
            <p>
              Market size and growth, recent funding pace in the sector, valuation norms, regulatory
              updates, interest rates, and how much dry powder funds have ready to deploy.
            </p>
          </article>
        </div>
      </section>

      {/* 5. EMERALD SPLIT PROCESS SECTION */}
      <section id="how-it-works" className="ff-emerald-band ff-process-band">
        <div className="wrap ff-process-grid">
          <div className="ff-process-copy">
            <span className="ff-bracket ff-bracket-on-dark">[ Getting Started ]</span>
            <h2>
              Bring your evidence. Keep your decisions yours. Four simple steps to turn
              scattered prep into a clearer fundraising conversation.
            </h2>
          </div>

          <div className="ff-process-cards">
            {processCards.map((card) => (
              <article key={card.title} className="ff-light-tile">
                <h3>{card.title}</h3>
                <p>{card.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 6. DUAL-CURVE SHOWCASE ("CLEAR CONTEXT, CONFIDENT MOVE") */}
      <section className="ff-section wrap ff-dual-section">
        <div className="ff-dual-copy">
          <span className="ff-bracket">[ Work With Us ]</span>
          <h2>
            Clear Context
            <br />
            Confident Move
          </h2>
          <p>
            See how your readiness and thesis alignment move over time—so you know when you’re
            ready to start outreach and which investors actually fit what you’re building.
          </p>
          <Link className="button" to="/register">Create your workspace</Link>
        </div>

        <div className="ff-dual-chart">
          <div className="ff-float-box ff-d1">
            <span>Readiness</span>
            <strong className="ff-pos">+72.0% Sample</strong>
          </div>
          <div className="ff-float-box ff-d2">
            <strong>Thesis Fit</strong>
          </div>
          <div className="ff-float-box ff-d3">
            <span>Open Gaps</span>
            <strong className="ff-neg">-2 Items</strong>
          </div>

          <ResponsiveContainer width="100%" height={270}>
            <LineChart data={dualSeries} margin={{ top: 36, right: 16, bottom: 8, left: 16 }}>
              <XAxis dataKey="step" hide />
              <Tooltip
                formatter={(val, name) => [
                  `${val}% (${syntheticNotice})`,
                  name === "readiness" ? "Readiness Trend" : "Thesis Fit Trend",
                ]}
              />
              <Line
                type="monotone"
                dataKey="readiness"
                stroke="#18382f"
                strokeWidth={3}
                dot={{ r: 5, fill: "#18382f" }}
              />
              <Line
                type="monotone"
                dataKey="thesisFit"
                stroke="#677972"
                strokeWidth={3}
                dot={{ r: 5, fill: "#18382f" }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 7. FOUNDER & INVESTOR VOICES + BOTTOM CTA BANNER */}
      <section className="ff-section wrap ff-bottom-zone">
        <div className="ff-center-head">
          <span className="ff-bracket">[ Why Founders & Investors Care ]</span>
          <h2>
            Built for Both Sides
            <br />
            <span className="ff-soft-word">of the Table</span>
          </h2>
          <p>
            Practical tools designed around how founders actually raise and how investors actually screen.
          </p>
        </div>

        <div className="ff-testimonials">
          {testimonials.map((t, i) => (
            <article
              key={t.name}
              className={`ff-quote-card ${i === testimonialIdx ? "is-active" : ""}`}
              onClick={() => setTestimonialIdx(i)}
            >
              <p className="ff-quote-body">{t.quote}</p>
              <div className="ff-quote-author">
                <span className="ff-avatar">{t.name[0]}</span>
                <div>
                  <strong>{t.name}</strong>
                  <small>{t.role}</small>
                </div>
              </div>
            </article>
          ))}
        </div>

        <div className="ff-arrows">
          <button
            type="button"
            aria-label="Previous story"
            onClick={() => setTestimonialIdx((i) => (i === 0 ? testimonials.length - 1 : i - 1))}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Next story"
            onClick={() => setTestimonialIdx((i) => (i === testimonials.length - 1 ? 0 : i + 1))}
          >
            ›
          </button>
        </div>

        <div className="ff-cta-banner">
          <h2>
            Bring More Clarity to
            <br />
            Your Next Raise
          </h2>
          <p>
            Open a founder or investor workspace to organize your story, check readiness, and connect around clear fit.
          </p>
          {briefingSaved ? (
            <p className="ff-cta-confirm" role="status">
              Got it—we’ve noted your email. <Link to="/register">Set up your account →</Link>
            </p>
          ) : (
            <form className="ff-cta-pill" onSubmit={submitBriefing}>
              <input
                type="email"
                required
                placeholder="Enter your email here"
                value={briefingEmail}
                onChange={(e) => setBriefingEmail(e.target.value)}
              />
              <button type="submit" aria-label="Submit email">→</button>
            </form>
          )}
        </div>
      </section>
    </main>
  );
}
