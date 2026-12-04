import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { jsonRequest, request } from "../../api/client.js";
import Action from "../../components/Action.jsx";
import ConsentCenter from "../../components/ConsentCenter.jsx";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingPage } from "../../components/LoadingState.jsx";
import PrivacyActions from "../../components/PrivacyActions.jsx";
import DashboardLayout from "../../layouts/DashboardLayout.jsx";

const ALGOTEST_SALES = [
  { month: "2023-04", label: "Apr", fy: "FY24", sales: 2418560.42, tx: 1538, customers: 948, newCust: 105, churnCust: 52, retention: 94.5, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2023-05", label: "May", fy: "FY24", sales: 2441210.18, tx: 1548, customers: 1005, newCust: 112, churnCust: 55, retention: 94.54, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2023-06", label: "Jun", fy: "FY24", sales: 2436890.55, tx: 1541, customers: 1066, newCust: 119, churnCust: 58, retention: 94.58, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2023-07", label: "Jul", fy: "FY24", sales: 2428115.3, tx: 1532, customers: 1131, newCust: 126, churnCust: 61, retention: 94.61, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2023-08", label: "Aug", fy: "FY24", sales: 2439540.12, tx: 1535, customers: 1200, newCust: 133, churnCust: 64, retention: 94.65, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2023-09", label: "Sep", fy: "FY24", sales: 2489120.84, tx: 1562, customers: 1274, newCust: 141, churnCust: 67, retention: 94.69, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2023-10", label: "Oct", fy: "FY24", sales: 2588430.9, tx: 1620, customers: 1353, newCust: 150, churnCust: 71, retention: 94.73, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2023-11", label: "Nov", fy: "FY24", sales: 2714980.45, tx: 1694, customers: 1437, newCust: 159, churnCust: 75, retention: 94.76, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2023-12", label: "Dec", fy: "FY24", sales: 2869340.2, tx: 1785, customers: 1527, newCust: 169, churnCust: 79, retention: 94.8, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2024-01", label: "Jan", fy: "FY24", sales: 3012450.64, tx: 1869, customers: 1623, newCust: 180, churnCust: 84, retention: 94.84, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2024-02", label: "Feb", fy: "FY24", sales: 3064890.15, tx: 1896, customers: 1726, newCust: 192, churnCust: 89, retention: 94.88, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2024-03", label: "Mar", fy: "FY24", sales: 3096470.25, tx: 1911, customers: 1876, newCust: 244, churnCust: 94, retention: 94.91, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2024-04", label: "Apr", fy: "FY25", sales: 3924197.66, tx: 2394, customers: 1995, newCust: 215, churnCust: 96, retention: 94.89, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2024-05", label: "May", fy: "FY25", sales: 3963428.55, tx: 2413, customers: 2122, newCust: 228, churnCust: 101, retention: 94.93, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2024-06", label: "Jun", fy: "FY25", sales: 3958896.17, tx: 2405, customers: 2257, newCust: 242, churnCust: 107, retention: 94.96, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2024-07", label: "Jul", fy: "FY25", sales: 3945299.03, tx: 2391, customers: 2401, newCust: 257, churnCust: 113, retention: 95.0, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2024-08", label: "Aug", fy: "FY25", sales: 3962193.43, tx: 2396, customers: 2553, newCust: 271, churnCust: 119, retention: 95.04, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2024-09", label: "Sep", fy: "FY25", sales: 4043068.96, tx: 2440, customers: 2716, newCust: 289, churnCust: 126, retention: 95.07, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2024-10", label: "Oct", fy: "FY25", sales: 4205486.0, tx: 2532, customers: 2888, newCust: 305, churnCust: 133, retention: 95.11, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2024-11", label: "Nov", fy: "FY25", sales: 4445155.92, tx: 2671, customers: 3072, newCust: 324, churnCust: 140, retention: 95.14, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2024-12", label: "Dec", fy: "FY25", sales: 4735875.79, tx: 2839, customers: 3268, newCust: 344, churnCust: 148, retention: 95.18, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2025-01", label: "Jan", fy: "FY25", sales: 5035660.43, tx: 3013, customers: 3476, newCust: 365, churnCust: 157, retention: 95.21, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2025-02", label: "Feb", fy: "FY25", sales: 5297666.84, tx: 3163, customers: 3697, newCust: 386, churnCust: 165, retention: 95.25, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2025-03", label: "Mar", fy: "FY25", sales: 5483071.22, tx: 3267, customers: 3932, newCust: 409, churnCust: 174, retention: 95.29, status: "Reported annual total; synthetic monthly allocation" },
  { month: "2025-04", label: "Apr", fy: "FY26", sales: 5192410.12, tx: 3085, customers: 4235, newCust: 482, churnCust: 179, retention: 95.32, status: "Synthetic estimate" },
  { month: "2025-05", label: "May", fy: "FY26", sales: 5248920.34, tx: 3112, customers: 4565, newCust: 520, churnCust: 190, retention: 95.36, status: "Synthetic estimate" },
  { month: "2025-06", label: "Jun", fy: "FY26", sales: 5289105.6, tx: 3128, customers: 4924, newCust: 562, churnCust: 203, retention: 95.39, status: "Synthetic estimate" },
  { month: "2025-07", label: "Jul", fy: "FY26", sales: 5341200.88, tx: 3150, customers: 5314, newCust: 607, churnCust: 217, retention: 95.43, status: "Synthetic estimate" },
  { month: "2025-08", label: "Aug", fy: "FY26", sales: 5364005.86, tx: 3155, customers: 5352, newCust: 267, churnCust: 229, retention: 95.46, status: "Synthetic estimate" },
  { month: "2025-09", label: "Sep", fy: "FY26", sales: 5492471.05, tx: 3231, customers: 5693, newCust: 582, churnCust: 241, retention: 95.5, status: "Synthetic estimate" },
  { month: "2025-10", label: "Oct", fy: "FY26", sales: 5713113.06, tx: 3354, customers: 6055, newCust: 616, churnCust: 254, retention: 95.54, status: "Synthetic estimate" },
  { month: "2025-11", label: "Nov", fy: "FY26", sales: 6038702.38, tx: 3537, customers: 6440, newCust: 653, churnCust: 268, retention: 95.57, status: "Synthetic estimate" },
  { month: "2025-12", label: "Dec", fy: "FY26", sales: 6433642.59, tx: 3761, customers: 6850, newCust: 693, churnCust: 283, retention: 95.61, status: "Synthetic estimate" },
  { month: "2026-01", label: "Jan", fy: "FY26", sales: 6840897.19, tx: 3991, customers: 7286, newCust: 734, churnCust: 298, retention: 95.64, status: "Synthetic estimate" },
  { month: "2026-02", label: "Feb", fy: "FY26", sales: 7196830.43, tx: 4189, customers: 7749, newCust: 778, churnCust: 315, retention: 95.68, status: "Synthetic estimate" },
  { month: "2026-03", label: "Mar", fy: "FY26", sales: 7448700.5, tx: 4327, customers: 8242, newCust: 825, churnCust: 332, retention: 95.71, status: "Synthetic estimate" },
  { month: "2026-04", label: "Apr", fy: "FY27", sales: 6987735.44, tx: 4051, customers: 8767, newCust: 875, churnCust: 350, retention: 95.75, status: "Synthetic estimate" },
  { month: "2026-05", label: "May", fy: "FY27", sales: 6989403.76, tx: 4043, customers: 9324, newCust: 926, churnCust: 369, retention: 95.79, status: "Synthetic estimate" },
  { month: "2026-06", label: "Jun", fy: "FY27", sales: 6917755.57, tx: 3994, customers: 9917, newCust: 983, churnCust: 390, retention: 95.82, status: "Synthetic estimate" },
  { month: "2026-07", label: "Jul", fy: "FY27", sales: 6834577.8, tx: 3938, customers: 10548, newCust: 1042, churnCust: 411, retention: 95.86, status: "Synthetic estimate" },
  { month: "2026-08", label: "Aug", fy: "FY27", sales: 6807836.02, tx: 3914, customers: 11220, newCust: 1105, churnCust: 433, retention: 95.89, status: "Synthetic estimate" },
  { month: "2026-09", label: "Sep", fy: "FY27", sales: 6893049.3, tx: 3955, customers: 11933, newCust: 1170, churnCust: 457, retention: 95.93, status: "Synthetic estimate" },
  { month: "2026-10", label: "Oct", fy: "FY27", sales: 7117283.11, tx: 4075, customers: 12693, newCust: 1242, churnCust: 482, retention: 95.96, status: "Synthetic estimate" },
  { month: "2026-11", label: "Nov", fy: "FY27", sales: 7470352.48, tx: 4269, customers: 13500, newCust: 1315, churnCust: 508, retention: 96.0, status: "Synthetic estimate" },
];

const TESTIMONIALS = [
  { id: "TST001", profile: "Options trader", city: "Mumbai", text: "The strategy backtesting workflow helped me compare rule-based ideas before I considered live execution.", disclosure: "Fictional illustrative testimonial" },
  { id: "TST002", profile: "Part-time retail trader", city: "Pune", text: "Having backtesting and forward testing in one workflow made it easier to review a strategy systematically.", disclosure: "Fictional illustrative testimonial" },
  { id: "TST003", profile: "Independent trader", city: "Bengaluru", text: "The no-code approach reduced the amount of manual scripting I needed for basic strategy experiments.", disclosure: "Fictional illustrative testimonial" },
  { id: "TST004", profile: "Finance professional", city: "Delhi", text: "Broker connectivity and execution tools are useful, although I still validate risk and order settings carefully.", disclosure: "Fictional illustrative testimonial" },
  { id: "TST005", profile: "Quantitative trading learner", city: "Hyderabad", text: "The simulator gave me a practical way to understand how strategy rules behave across different market conditions.", disclosure: "Fictional illustrative testimonial" },
  { id: "TST006", profile: "Retail derivatives trader", city: "Jaipur", text: "The platform brings several parts of an options workflow together; the quality of results still depends on the strategy and risk controls.", disclosure: "Fictional illustrative testimonial" },
];

const PNL_BY_FY = {
  FY24: [
    { name: "Operating Revenue", value: 320.0, color: "#1ca664" },
    { name: "Tech & Infra", value: 148.0, color: "#e6a552" },
    { name: "Team & Ops", value: 194.0, color: "#5e9c89" },
    { name: "Net Loss (Est.)", value: 22.0, color: "#c93b3b" },
  ],
  FY25: [
    { name: "Operating Revenue", value: 530.0, color: "#1ca664" },
    { name: "Tech & Cloud", value: 245.0, color: "#e6a552" },
    { name: "Team & R&D", value: 332.3, color: "#5e9c89" },
    { name: "Reported Net Loss", value: 47.3, color: "#c93b3b" },
  ],
  FY26: [
    { name: "Operating Revenue", value: 720.0, color: "#1ca664" },
    { name: "Tech & Infra", value: 310.0, color: "#e6a552" },
    { name: "Team & Ops", value: 382.0, color: "#5e9c89" },
    { name: "Est. Net Profit", value: 28.0, color: "#8ee0b5" },
  ],
  FY27: [
    { name: "YTD Revenue (8M)", value: 560.2, color: "#1ca664" },
    { name: "Tech & Infra", value: 228.0, color: "#e6a552" },
    { name: "Team & Ops", value: 289.0, color: "#5e9c89" },
    { name: "Est. Net Profit", value: 43.2, color: "#8ee0b5" },
  ],
};

function formatINR(amount) {
  if (amount >= 10000000) return `₹${(amount / 10000000).toFixed(2)} Cr`;
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(2)} L`;
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

export default function FounderDashboard() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [job, setJob] = useState(null);

  useEffect(() => {
    request("/founders/me/profile")
      .then(setProfile)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  async function createStartup(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const evidence = {
      pitch_deck: null,
      incorporation_document: null,
      cap_table: null,
      financial_statements: null,
      revenue_evidence: null,
      customer_evidence: null,
      compliance_status: null,
    };
    try {
      const startup = await request(
        "/startups",
        jsonRequest("POST", {
          name: form.get("name"),
          stage: form.get("stage"),
          subsector: form.get("subsector"),
          geography: form.get("geography"),
          raise_amount: Number(form.get("raise_amount")) || null,
          thesis: form.get("thesis"),
          profile_visibility: form.get("public") ? "public" : "private",
          evidence,
        })
      );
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
      await request(
        "/founders/me/profile",
        jsonRequest("PUT", {
          display_name: form.get("display_name"),
          contact_data: { phone: form.get("phone") || "" },
        })
      );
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
      const startup = await request(
        "/startups/me",
        jsonRequest("PUT", {
          name: form.get("name"),
          stage: form.get("stage"),
          subsector: form.get("subsector"),
          geography: form.get("geography"),
          raise_amount: Number(form.get("raise_amount")) || null,
          thesis: form.get("thesis"),
          profile_visibility: form.get("public") ? "public" : "private",
          evidence: profile.startup.evidence || {},
        })
      );
      setProfile((current) => ({ ...current, startup }));
      setNotice("Startup profile updated.");
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) return <LoadingPage />;

  return (
    <DashboardLayout
      eyebrow="FOUNDER WORKSPACE"
      title="Your raise, with clearer context."
      intro="Private unless you choose to make it discoverable. Keep your document readiness separate from your funding outlook."
    >
      {error && <ErrorBanner message={error} />}
      {notice && (
        <p className="inline-notice" role="status">
          {notice}
        </p>
      )}

      {!profile?.startup ? (
        <section className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">GET STARTED</p>
              <h2>Add your startup details</h2>
            </div>
          </div>
          <p className="muted">
            Enable profile storage in your privacy settings below first. Making your startup visible
            to investors is optional.
          </p>
          <form className="form-grid" onSubmit={createStartup}>
            <label>
              Startup name
              <input name="name" required maxLength="160" />
            </label>
            <label>
              Funding stage
              <select name="stage">
                <option value="pre_seed">Pre-Seed</option>
                <option value="seed">Seed</option>
                <option value="series_a">Series A</option>
              </select>
            </label>
            <label>
              FinTech category
              <input name="subsector" required placeholder="e.g. payments, lending, wealth" />
            </label>
            <label>
              Location
              <input name="geography" defaultValue="India" required />
            </label>
            <label>
              Target raise (INR crore)
              <input name="raise_amount" type="number" min="0" step="0.1" />
            </label>
            <label>
              What you’re building
              <textarea
                name="thesis"
                rows="3"
                maxLength="4000"
                placeholder="Summarize your product, customers, and raise in plain words"
              />
            </label>
            <label className="check-row full-row">
              <input name="public" type="checkbox" /> Let investors discover my basic startup profile
              (requires discovery permission).
            </label>
            <button className="button full-row">Save startup profile</button>
          </form>
        </section>
      ) : (
        <FounderWorkspace
          profile={profile}
          job={job}
          onPredict={requestScore}
          onRefresh={refreshJob}
          onSaveProfile={saveFounderProfile}
          onSaveStartup={saveStartupProfile}
        />
      )}

      <ConsentCenter />

      <div className="two-column">
        <section className="panel">
          <p className="eyebrow">STRONG PROOF</p>
          <h2>Back up your numbers</h2>
          <p>
            Include where your numbers come from, the period they cover, and whether they’re
            verified. Unclear or future-dated claims won’t count as verified proof.
          </p>
          <Link to="/upload" className="text-link">
            Upload a pitch deck →
          </Link>
        </section>
        <section className="panel">
          <p className="eyebrow">YOUR DATA</p>
          <h2>Export or delete anytime</h2>
          <p>
            You can download a copy of your saved data or permanently erase your account and
            uploaded files whenever you choose.
          </p>
          <PrivacyActions />
        </section>
      </div>
    </DashboardLayout>
  );
}

function FounderWorkspace({ profile, job, onPredict, onRefresh, onSaveProfile, onSaveStartup }) {
  const startup = profile.startup;
  const result = job?.result || job?.founder_readiness;
  const readiness = result?.founder_readiness || result;
  const funding = job?.result?.funding_probability;

  const [selectedFY, setSelectedFY] = useState("FY25");
  const [aiPrompt, setAiPrompt] = useState(
    "Summarize AlgoTest's FY25 revenue growth, retention trend, and net loss context"
  );
  const [aiAnswer, setAiAnswer] = useState("");
  const [reviewOffset, setReviewOffset] = useState(0);

  const fySeries = useMemo(
    () => ALGOTEST_SALES.filter((r) => r.fy === selectedFY),
    [selectedFY]
  );

  const metrics = useMemo(() => {
    const totalRevenue = fySeries.reduce((s, r) => s + r.sales, 0);
    const totalTx = fySeries.reduce((s, r) => s + r.tx, 0);
    const avgMonthlyTx = Math.round(totalTx / fySeries.length);
    const last = fySeries[fySeries.length - 1];
    const first = fySeries[0];
    const avgRetention = (
      fySeries.reduce((s, r) => s + r.retention, 0) / fySeries.length
    ).toFixed(2);

    return {
      totalRevenue,
      creditRevenue: totalRevenue * 0.54,
      subRevenue: totalRevenue * 0.31,
      signalRevenue: totalRevenue * 0.15,
      totalTx,
      avgMonthlyTx,
      peakMonthlyTx: Math.max(...fySeries.map((r) => r.tx)),
      activeCustomers: last.customers,
      netCustomers: last.customers - first.customers,
      avgRetention,
      peakRetention: last.retention,
      statusNote: last.status,
      yoy:
        selectedFY === "FY25"
          ? "+65.8% YoY"
          : selectedFY === "FY26"
          ? "+35.8% Est."
          : selectedFY === "FY27"
          ? "8-Mo Run Rate"
          : "Base Year",
    };
  }, [fySeries, selectedFY]);

  const pnlData = PNL_BY_FY[selectedFY] || PNL_BY_FY.FY25;
  const shownReviews = TESTIMONIALS.slice(reviewOffset, reviewOffset + 3);

  function askSummary(e) {
    e.preventDefault();
    if (!aiPrompt.trim()) return;
    setAiAnswer(
      `${selectedFY}: Total revenue ${formatINR(metrics.totalRevenue)} (${metrics.statusNote.toLowerCase()}), ${metrics.totalTx.toLocaleString("en-IN")} paid transactions (avg ${metrics.avgMonthlyTx.toLocaleString("en-IN")}/mo), ${metrics.activeCustomers.toLocaleString("en-IN")} active customers, and ${metrics.avgRetention}% average retention.`
    );
  }

  return (
    <>
      <div className="welcome-strip">
        <div>
          <span className="status-dot" />
          <div>
            <strong>{startup.name}</strong>
            <small>
              {startup.stage.replaceAll("_", " ")} · {startup.subsector} · {startup.geography}
            </small>
          </div>
        </div>
        <span className="pill">{startup.profile_visibility} profile</span>
      </div>

      {/* AlgoTest Reference Bento Analytics Grid (Zentra Layout + FinForge Theme) */}
      <section className="panel ff-analytics-wrapper">
        <div className="ff-dash-title-row">
          <div className="ff-dash-title-left">
            <h2>AlgoTest Overview</h2>
            <span className="ff-link-chip">algotest.in · Delhi</span>
          </div>

          <div className="ff-dash-filters">
            <div className="ff-fy-switcher" role="group" aria-label="Fiscal Year">
              {["FY24", "FY25", "FY26", "FY27"].map((fy) => (
                <button
                  key={fy}
                  type="button"
                  className={`ff-fy-btn ${selectedFY === fy ? "is-selected" : ""}`}
                  onClick={() => setSelectedFY(fy)}
                >
                  {fy === "FY27" ? "FY27 (Apr–Nov)" : fy}
                </button>
              ))}
            </div>
            <span className="ff-filter-pill">Monthly</span>
            <span className="ff-filter-pill">INR</span>
          </div>
        </div>

        <div className="ff-disclosure-strip">
          <span className="status-dot" />
          <span>
            <strong>Reference Disclosure:</strong> FY24 (₹3.20 Cr) &amp; FY25 (₹5.30 Cr, net loss
            ₹47.3L) reflect user-supplied annual figures; monthly series, retention &amp;
            testimonials are synthetic/illustrative ({metrics.statusNote}).
          </span>
        </div>

        {/* Top Row: Monthly Sales Graph + Total Revenue & Types */}
        <div className="ff-bento-top">
          <div className="ff-bento-card">
            <div className="ff-card-head">
              <div>
                <h3>Monthly Sales</h3>
                <p className="ff-card-sub">
                  {fySeries[0]?.month} to {fySeries[fySeries.length - 1]?.month}
                </p>
              </div>
              <span className="pill">{selectedFY}</span>
            </div>

            <div className="ff-sales-stages">
              <div>
                <small>Start ({fySeries[0]?.label})</small>
                <strong>{formatINR(fySeries[0]?.sales || 0)}</strong>
              </div>
              <div>
                <small>Monthly Avg</small>
                <strong>{formatINR(metrics.totalRevenue / fySeries.length)}</strong>
              </div>
              <div className="is-highlighted">
                <small>Peak ({fySeries[fySeries.length - 1]?.label})</small>
                <strong>{formatINR(fySeries[fySeries.length - 1]?.sales || 0)}</strong>
              </div>
              <div>
                <small>Avg / Paid Tx</small>
                <strong>
                  ₹{Math.round(metrics.totalRevenue / metrics.totalTx).toLocaleString("en-IN")}
                </strong>
              </div>
            </div>

            <div className="ff-sales-chart-wrap">
              <div className="ff-floating-callout">
                <span>
                  Total: <strong>{formatINR(metrics.totalRevenue)}</strong> ·{" "}
                  <strong className="ff-pos">{metrics.yoy}</strong>
                </span>
              </div>
              <ResponsiveContainer width="100%" height={225}>
                <BarChart data={fySeries} margin={{ top: 24, right: 10, left: 0, bottom: 0 }}>
                  <defs>
                    <pattern
                      id="ffFounderHatch"
                      width="8"
                      height="8"
                      patternUnits="userSpaceOnUse"
                      patternTransform="rotate(45)"
                    >
                      <rect width="8" height="8" fill="#1ca664" fillOpacity="0.18" />
                      <line x1="0" y1="0" x2="0" y2="8" stroke="#18382f" strokeWidth="3" />
                    </pattern>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf0ed" />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#6c7772" }} />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "#6c7772" }}
                    tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`}
                  />
                  <Tooltip formatter={(val) => [formatINR(val), "Monthly Sales"]} />
                  <Bar dataKey="sales" radius={[8, 8, 2, 2]}>
                    {fySeries.map((row, idx) => (
                      <Cell
                        key={row.month}
                        fill={idx === fySeries.length - 1 ? "#18382f" : "url(#ffFounderHatch)"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <form className="ff-explore-box" onSubmit={askSummary}>
              <div className="ff-explore-label">✦ What would you like to explore next?</div>
              <div className="ff-explore-input-row">
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  aria-label="Explore revenue and retention summary"
                />
                <button type="submit" className="button button-small">
                  Ask
                </button>
              </div>
              {aiAnswer && <p className="ff-explore-reply">{aiAnswer}</p>}
            </form>
          </div>

          <div className="ff-bento-card">
            <div className="ff-card-head">
              <h3>Total Revenue</h3>
              <span className="pill">Revenue Streams</span>
            </div>
            <div className="ff-big-kpi-row">
              <strong className="ff-hero-number">{formatINR(metrics.totalRevenue)}</strong>
              <span className="ff-delta-pill ff-delta-pos">▲ {metrics.yoy}</span>
            </div>
            <p className="ff-card-sub">Breakdown across AlgoTest product monetization lines</p>

            <div className="ff-stream-list">
              <div className="ff-stream-item">
                <div className="ff-stream-meta">
                  <span>Backtesting &amp; Credit Packs (54%)</span>
                  <strong>{formatINR(metrics.creditRevenue)}</strong>
                </div>
                <div className="ff-stream-track">
                  <div className="ff-stream-fill is-emerald" style={{ width: "86%" }} />
                </div>
              </div>

              <div className="ff-stream-item">
                <div className="ff-stream-meta">
                  <span>Strategy Subscriptions (31%)</span>
                  <strong>{formatINR(metrics.subRevenue)}</strong>
                </div>
                <div className="ff-stream-track">
                  <div className="ff-stream-fill is-forest" style={{ width: "62%" }} />
                </div>
              </div>

              <div className="ff-stream-item">
                <div className="ff-stream-meta">
                  <span>Live Execution &amp; Signals (15%)</span>
                  <strong>{formatINR(metrics.signalRevenue)}</strong>
                </div>
                <div className="ff-stream-track">
                  <div className="ff-stream-fill is-amber" style={{ width: "38%" }} />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Row: Pink Retention Graph + Transactions/Month & Total Customers + P&L Pie Chart */}
        <div className="ff-bento-bottom">
          <div className="ff-bento-card">
            <div className="ff-card-head">
              <div>
                <h3>Customer Retention</h3>
                <p className="ff-card-sub">Monthly retention rate (%)</p>
              </div>
              <span className="ff-pink-badge">{metrics.peakRetention}%</span>
            </div>
            <ResponsiveContainer width="100%" height={205}>
              <AreaChart data={fySeries} margin={{ top: 14, right: 8, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="ffFounderPink" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#e05288" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#e05288" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1e8ec" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#6c7772" }} />
                <YAxis
                  domain={[93.5, 96.5]}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: "#6c7772" }}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip formatter={(val) => [`${val}%`, "Retention"]} />
                <Area
                  type="stepAfter"
                  dataKey="retention"
                  stroke="#e05288"
                  strokeWidth={2.5}
                  fill="url(#ffFounderPink)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="ff-middle-stack">
            <div className="ff-bento-card ff-mini-metric-card">
              <div className="ff-card-head">
                <h3>Transactions / Month</h3>
                <span className="ff-mini-pill">Peak {metrics.peakMonthlyTx.toLocaleString("en-IN")}</span>
              </div>
              <div className="ff-mini-metric-body">
                <div>
                  <strong className="ff-mini-big">{metrics.avgMonthlyTx.toLocaleString("en-IN")}</strong>
                  <small className="ff-card-sub">
                    {selectedFY} Total: {metrics.totalTx.toLocaleString("en-IN")}
                  </small>
                </div>
                <div className="ff-mini-delta">
                  <small>period growth</small>
                  <strong className="ff-pos">
                    +{(fySeries[fySeries.length - 1].tx - fySeries[0].tx).toLocaleString("en-IN")}
                  </strong>
                </div>
              </div>
            </div>

            <div className="ff-bento-card ff-mini-metric-card">
              <div className="ff-card-head">
                <h3>Total Customers</h3>
                <span className="ff-mini-pill">Nov ’26: 13,500</span>
              </div>
              <div className="ff-mini-metric-body">
                <div>
                  <strong className="ff-mini-big">
                    {metrics.activeCustomers.toLocaleString("en-IN")}
                  </strong>
                  <small className="ff-card-sub">Active customers ({selectedFY} end)</small>
                </div>
                <div className="ff-mini-delta">
                  <small>net added</small>
                  <strong className="ff-pos">+{metrics.netCustomers.toLocaleString("en-IN")}</strong>
                </div>
              </div>
            </div>
          </div>

          <div className="ff-bento-card ff-pnl-gradient-card">
            <div className="ff-card-head">
              <span className="ff-glass-badge">Profit &amp; Loss ({selectedFY})</span>
              <span className="ff-glass-badge">₹ Lakhs</span>
            </div>
            <ResponsiveContainer width="100%" height={150}>
              <PieChart>
                <Pie
                  data={pnlData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={36}
                  outerRadius={60}
                  paddingAngle={3}
                >
                  {pnlData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} stroke="none" />
                  ))}
                </Pie>
                <Tooltip formatter={(val) => [`₹${val} Lakh`, "Amount"]} />
              </PieChart>
            </ResponsiveContainer>
            <div className="ff-pnl-legend">
              {pnlData.map((item) => (
                <div key={item.name} className="ff-pnl-legend-row">
                  <span>
                    <i style={{ background: item.color }} />
                    {item.name}
                  </span>
                  <strong>₹{item.value}L</strong>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Customer Testimonials */}
        <div className="ff-card-head" style={{ marginTop: 20 }}>
          <div>
            <span className="eyebrow">CUSTOMERS TESTIMONY</span>
            <h3>Illustrative Trader Feedback</h3>
          </div>
          <button
            type="button"
            className="button button-outline button-small"
            onClick={() => setReviewOffset((prev) => (prev === 0 ? 3 : 0))}
          >
            {reviewOffset === 0 ? "Show Next 3 →" : "← Show First 3"}
          </button>
        </div>

        <div className="ff-three-cols">
          {shownReviews.map((t) => (
            <article key={t.id} className="ff-quote-card">
              <p className="ff-quote-body">“{t.text}”</p>
              <div className="ff-quote-author">
                <span className="ff-avatar">{t.profile[0]}</span>
                <div>
                  <strong>
                    {t.profile} · {t.city}
                  </strong>
                  <small>
                    {t.id} · {t.disclosure}
                  </small>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <details className="panel edit-details">
        <summary>Edit founder and startup details</summary>
        <div className="two-column edit-grid">
          <form className="form-stack" onSubmit={onSaveProfile}>
            <h3>Founder details</h3>
            <label>
              Your name
              <input name="display_name" defaultValue={profile.display_name || ""} required />
            </label>
            <label>
              Phone number
              <input name="phone" type="tel" defaultValue={profile.contact_data?.phone || ""} />
            </label>
            <button className="button button-small">Save founder details</button>
          </form>
          <form className="form-stack" onSubmit={onSaveStartup}>
            <h3>Startup details</h3>
            <label>
              Startup name
              <input name="name" defaultValue={startup.name} required />
            </label>
            <label>
              Stage
              <select name="stage" defaultValue={startup.stage}>
                <option value="pre_seed">Pre-Seed</option>
                <option value="seed">Seed</option>
                <option value="series_a">Series A</option>
              </select>
            </label>
            <label>
              FinTech category
              <input name="subsector" defaultValue={startup.subsector} required />
            </label>
            <label>
              Location
              <input name="geography" defaultValue={startup.geography} required />
            </label>
            <label>
              Target raise (INR crore)
              <input
                name="raise_amount"
                type="number"
                min="0"
                step="0.1"
                defaultValue={startup.raise_amount ?? ""}
              />
            </label>
            <label>
              Summary
              <textarea name="thesis" rows="3" defaultValue={startup.thesis || ""} />
            </label>
            <label className="check-row">
              <input
                name="public"
                type="checkbox"
                defaultChecked={startup.profile_visibility === "public"}
              />{" "}
              Discoverable by investors
            </label>
            <button className="button button-small">Save startup details</button>
          </form>
        </div>
      </details>

      <div className="output-grid dashboard-output">
        <section className="output-card output-primary">
          <span className="number">01 · OUTLOOK</span>
          <h2>12-month raise outlook</h2>
          <p className="muted">
            Estimated chance of raising an external equity round over the next year.
          </p>
          {funding == null ? (
            <div className="empty-state">
              {job?.error_code ? `Outlook unavailable: ${job.error_code}` : "No outlook generated yet."}
            </div>
          ) : (
            <div className="big-value">
              {(funding * 100).toFixed(1)}
              <small>%</small>
            </div>
          )}
          <p className="disclaimer">
            An estimate, not a guarantee—and not a measure of whether your business can break even on
            its own.
          </p>
          <div className="button-row">
            <button className="button button-small" onClick={onPredict}>
              Check outlook
            </button>
            {job?.job_id && (
              <button className="button button-outline button-small" onClick={onRefresh}>
                Refresh status
              </button>
            )}
          </div>
          {job?.status && (
            <small>
              Status: {job.status}
              {job.error_code ? ` · ${job.error_code}` : ""}
            </small>
          )}
          {job?.result?.top_factors && <FactorList factors={job.result.top_factors} />}
        </section>

        <section className="output-card">
          <span className="number">02 · CHECKLIST</span>
          <h2>Diligence readiness</h2>
          <p className="muted">How complete and verified your core documents and proof are.</p>
          <div className="empty-state">
            {readiness?.completeness != null
              ? `${Math.round(readiness.completeness * 100)}% of checklist items present`
              : "Checklist items are tracked separately from your raise outlook."}
          </div>
          <ul className="evidence-list">
            {(
              readiness?.missing_evidence || [
                "Incorporation papers",
                "Cap table",
                "Financial statements",
                "Customer & revenue proof",
              ]
            ).map((item) => (
              <li key={item}>
                <span aria-hidden="true">○</span> Still needed: {item.replaceAll("_", " ")}
              </li>
            ))}
            {(readiness?.unverified_evidence || []).map((item) => (
              <li key={item}>
                <span aria-hidden="true">!</span> Needs verification: {item.replaceAll("_", " ")}
              </li>
            ))}
          </ul>
        </section>

        <section className="output-card">
          <span className="number">03 · FIT</span>
          <h2>Investor thesis fit</h2>
          <p className="muted">
            How closely your stage, category, location, and check size match what investors look
            for.
          </p>
          <div className="empty-state">
            Good thesis fit starts conversations—it doesn’t guarantee a check.
          </div>
          <p className="disclaimer">
            Fit is alignment with an investor’s mandate, not a promise of investment.
          </p>
        </section>
      </div>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">NEXT STEPS</p>
            <h2>Get ready for investor chats</h2>
          </div>
          <Link className="text-link" to="/analytics">
            View analytics →
          </Link>
        </div>
        <div className="action-grid">
          <Action
            label="Update startup proof"
            text="Keep your profile and milestones current."
            href="/founder"
          />
          <Action
            label="Upload pitch deck"
            text="Share a PDF, PPT, or PPTX securely."
            href="/upload"
          />
          <Action
            label="Ask a question"
            text="Get plain answers about how FinForge works."
            href="/assistant"
          />
        </div>
      </section>
    </>
  );
}

function FactorList({ factors }) {
  return (
    <div className="factor-list">
      <strong>Key drivers behind this estimate</strong>
      {factors.map((factor) => (
        <span key={factor.feature}>
          {factor.feature.replaceAll("_", " ")}: {factor.shap_value > 0 ? "+" : ""}
          {factor.shap_value.toFixed(3)}
        </span>
      ))}
    </div>
  );
}