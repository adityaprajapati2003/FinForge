import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import Action from "../../components/Action.jsx";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FounderStartupConsentNotice from "../../components/FounderStartupConsentNotice.jsx";
import { LoadingPage } from "../../components/LoadingState.jsx";
import DashboardLayout from "../../layouts/DashboardLayout.jsx";
import {
  EMPTY_STARTUP_DRAFT,
  getMissingStartupConsent,
  startupDraftFromStartup,
  updateStartupDraft as mergeStartupDraft,
} from "./startupConsent.js";

const EVIDENCE_ITEMS = [
  ["incorporation_document", "Incorporation papers"],
  ["cap_table", "Cap table"],
  ["financial_statements", "Financial statements"],
  ["revenue_evidence", "Revenue evidence"],
  ["customer_evidence", "Customer evidence"],
  ["compliance_status", "Compliance & regulatory status"],
  ["pitch_deck", "Pitch deck"],
];

function computeLocalReadiness(evidence) {
  const map = evidence || {};
  const missing = EVIDENCE_ITEMS.filter(([key]) => !map[key]).map(([key]) => key);
  const unverified = EVIDENCE_ITEMS.filter(
    ([key]) => map[key] && map[key].verification_status !== "verified"
  ).map(([key]) => key);
  const presentCount = EVIDENCE_ITEMS.length - missing.length;
  return {
    completeness: presentCount / EVIDENCE_ITEMS.length,
    present_count: presentCount,
    required_count: EVIDENCE_ITEMS.length,
    missing_evidence: missing,
    unverified_evidence: unverified,
  };
}

export default function FounderDashboard() {
  const { startupDraft, setStartupDraft, requiredConsent, setRequiredConsent, onboarding } = useOutletContext();
  const [profile, setProfile] = useState(null);
  const [decks, setDecks] = useState([]);
  const [companyData, setCompanyData] = useState(null);
  const [companyDataError, setCompanyDataError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [job, setJob] = useState(null);
  const formDraft = startupDraft ?? (
    profile?.startup ? startupDraftFromStartup(profile.startup) : EMPTY_STARTUP_DRAFT
  );

  useEffect(() => {
    Promise.all([
      request("/founders/me/profile"),
      request("/pitch-decks"),
      request("/founders/me/company-data").then((data) => ({ data })).catch((err) => ({ error: err.message })),
    ])
      .then(([founderProfile, pitchDecks, founderData]) => {
        setProfile(founderProfile);
        setDecks(pitchDecks || []);
        setCompanyData(founderData.data || null);
        setCompanyDataError(founderData.error || "");
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  async function createStartup(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const evidence = Object.fromEntries(EVIDENCE_ITEMS.map(([key]) => [key, null]));
    setRequiredConsent(null);
    setError("");
    setNotice("");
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
      setStartupDraft(null);
      setNotice("Startup profile saved.");
    } catch (err) {
      const missingConsent = getMissingStartupConsent(err);
      if (missingConsent) setRequiredConsent(missingConsent);
      else setError(err.message);
    }
  }

  function updateStartupDraft(event) {
    const { name, type, value, checked } = event.target;
    if (!name) return;
    const target = { name, type, value, checked };
    setStartupDraft((current) => mergeStartupDraft(current, profile?.startup, target));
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
    setError("");
    setNotice("");
    try {
      await request(
        "/founders/me/profile",
        jsonRequest("PUT", {
          display_name: form.get("display_name"),
          contact_data: { ...profile.contact_data, phone: form.get("phone") || "" },
        })
      );
      setProfile((current) => ({
        ...current,
        display_name: form.get("display_name"),
        contact_data: { ...current.contact_data, phone: form.get("phone") || "" },
      }));
      setNotice("Founder profile saved.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveStartupProfile(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setRequiredConsent(null);
    setError("");
    setNotice("");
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
      setStartupDraft(null);
      setNotice("Startup profile updated.");
    } catch (err) {
      const missingConsent = getMissingStartupConsent(err);
      if (missingConsent) setRequiredConsent(missingConsent);
      else setError(err.message);
    }
  }

  async function saveEvidenceItem(key, itemValue) {
    const startup = profile?.startup;
    if (!startup) return;
    setError("");
    setNotice("");
    const nextEvidence = {
      ...(startup.evidence || {}),
      [key]: itemValue,
    };
    try {
      await request(
        "/startups/me",
        jsonRequest("PUT", {
          name: startup.name,
          stage: startup.stage,
          subsector: startup.subsector,
          geography: startup.geography,
          raise_amount: startup.raise_amount,
          thesis: startup.thesis,
          profile_visibility: startup.profile_visibility,
          evidence: nextEvidence,
        })
      );
      setProfile((current) => ({
        ...current,
        startup: { ...current.startup, evidence: nextEvidence },
      }));
      setNotice(`${key.replaceAll("_", " ")} evidence updated.`);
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
      {requiredConsent && <FounderStartupConsentNotice purpose={requiredConsent} />}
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
            Enable profile storage in <Link to="/founder/settings">Settings</Link> before saving.
            Making your startup visible to investors is optional.
          </p>
          <form className="form-grid" onSubmit={createStartup} onChange={updateStartupDraft}>
            <label>
              Startup name
              <input name="name" value={formDraft.name} required maxLength="160" />
            </label>
            <label>
              Funding stage
              <select name="stage" value={formDraft.stage}>
                <option value="pre_seed">Pre-Seed</option>
                <option value="seed">Seed</option>
                <option value="series_a">Bootstrapped</option>
              </select>
            </label>
            <label>
              FinTech category
              <input name="subsector" value={formDraft.subsector} required placeholder="e.g. payments, lending, wealth" />
            </label>
            <label>
              Location
              <input name="geography" value={formDraft.geography} required />
            </label>
            <label>
              Target raise (INR crore)
              <input name="raise_amount" type="number" min="0" step="0.1" value={formDraft.raise_amount} />
            </label>
            <label>
              What you’re building
              <textarea
                name="thesis"
                rows="3"
                maxLength="4000"
                placeholder="Summarize your product, customers, and raise in plain words"
                value={formDraft.thesis}
              />
            </label>
            <label className="check-row full-row">
              <input name="public" type="checkbox" checked={formDraft.public} /> Let investors discover my basic startup profile
              (requires discovery permission).
            </label>
            <button className="button full-row">Save startup profile</button>
          </form>
        </section>
      ) : (
        <FounderWorkspace
          profile={profile}
          decks={decks}
          startupIdea={onboarding.startupIdea}
          companyData={companyData}
          companyDataError={companyDataError}
          job={job}
          onPredict={requestScore}
          onRefresh={refreshJob}
          onSaveProfile={saveFounderProfile}
          onSaveStartup={saveStartupProfile}
          startupDraft={formDraft}
          hasPendingStartupDraft={Boolean(startupDraft)}
          onStartupDraftChange={updateStartupDraft}
          onSaveEvidence={saveEvidenceItem}
        />
      )}

      <div className="two-column">
        <section className="panel">
          <p className="eyebrow">EVIDENCE QUALITY</p>
          <h2>Back up your numbers</h2>
          <p>
            Include where your numbers come from, the period they cover, and whether they’re
            verified. Unclear or future-dated claims won’t count as verified proof.
          </p>
          <div className="button-row">
            <Link to="/founder/documents" className="text-link">Manage company documents →</Link>
            <Link to="/founder/support" className="text-link">Need help? Support →</Link>
          </div>
        </section>
      </div>
    </DashboardLayout>
  );
}

function FounderWorkspace({
  profile,
  decks,
  startupIdea,
  companyData,
  companyDataError,
  job,
  onPredict,
  onRefresh,
  onSaveProfile,
  onSaveStartup,
  startupDraft,
  hasPendingStartupDraft,
  onStartupDraftChange,
  onSaveEvidence,
}) {
  const startup = profile.startup;
  const result = job?.result || job?.founder_readiness;
  const readiness = result?.founder_readiness || result || computeLocalReadiness(startup.evidence);
  const funding = job?.result?.funding_probability;
  const [selectedEvidence, setSelectedEvidence] = useState(EVIDENCE_ITEMS[0][0]);
  const currentEntry = startup.evidence?.[selectedEvidence] || {};

  function submitEvidence(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const source = String(form.get("source") || "").trim();
    const period = String(form.get("period") || "").trim();
    const verificationStatus = String(form.get("verification_status") || "self_attested");
    if (!source) {
      onSaveEvidence(selectedEvidence, null);
      return;
    }
    onSaveEvidence(selectedEvidence, {
      source,
      period,
      verification_status: verificationStatus,
      updated_at: new Date().toISOString().slice(0, 10),
    });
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

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">EVIDENCE ORGANIZER</p>
            <h2>Track &amp; verify startup evidence</h2>
          </div>
          <span className="pill pill-green">
            {Math.round((readiness.completeness || 0) * 100)}% complete
          </span>
        </div>
        <p className="muted">
          Record the source, time period, and verification standing for each diligence item.
          Readiness tracks evidence completeness only and does not predict fundraising outcomes.
        </p>

        <div className="investor-metric-grid">
          <article className="investor-metric-card">
            <span className="eyebrow">CHECKLIST ITEMS PRESENT</span>
            <strong>
              {readiness.present_count ?? EVIDENCE_ITEMS.length - (readiness.missing_evidence?.length || 0)} / {EVIDENCE_ITEMS.length}
            </strong>
            <small>Based on saved evidence records</small>
          </article>
          <article className="investor-metric-card">
            <span className="eyebrow">PITCH DECKS STORED</span>
            <strong>{decks.length}</strong>
            <small>{decks.length ? decks.map((d) => d.filename).join(", ") : "No deck uploaded yet"}</small>
          </article>
          <article className="investor-metric-card">
            <span className="eyebrow">STARTUP IDEA PDF</span>
            <strong>{startupIdea?.available ? "Available" : "Missing"}</strong>
            <small>{startupIdea?.filename || "Required onboarding document"}</small>
          </article>
          <article className="investor-metric-card">
            <span className="eyebrow">DISCOVERY VISIBILITY</span>
            <strong>{startup.profile_visibility === "public" ? "Public" : "Private"}</strong>
            <small>Requires profile discovery consent</small>
          </article>
        </div>

        <form className="form-grid" onSubmit={submitEvidence} key={selectedEvidence}>
          <label>
            Evidence item
            <select
              value={selectedEvidence}
              onChange={(event) => setSelectedEvidence(event.target.value)}
            >
              {EVIDENCE_ITEMS.map(([key, label]) => (
                <option value={key} key={key}>
                  {label} {startup.evidence?.[key] ? "✓" : "(missing)"}
                </option>
              ))}
            </select>
          </label>
          <label>
            Verification status
            <select
              name="verification_status"
              defaultValue={currentEntry.verification_status || "self_attested"}
            >
              <option value="self_attested">Self-attested</option>
              <option value="third_party_reviewed">Third-party reviewed</option>
              <option value="verified">Verified primary record</option>
            </select>
          </label>
          <label>
            Source / document reference
            <input
              name="source"
              defaultValue={currentEntry.source || ""}
              placeholder="e.g. MCA Certificate, Audited FY25 P&L, Pitch Deck v3"
            />
          </label>
          <label>
            Coverage period
            <input
              name="period"
              defaultValue={currentEntry.period || ""}
              placeholder="e.g. FY25 or 2025-04 to 2026-03"
            />
          </label>
          <div className="button-row full-row">
            <button className="button button-small">Save evidence record</button>
            {startup.evidence?.[selectedEvidence] && (
              <button
                type="button"
                className="button button-danger button-small"
                onClick={() => onSaveEvidence(selectedEvidence, null)}
              >
                Clear item
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div><p className="eyebrow">OPTIONAL EVIDENCE</p><h2>Company data widgets</h2></div>
          <Link className="text-link" to="/founder/documents">Manage uploads →</Link>
        </div>
        {companyDataError && <p className="investor-locked-card">Company data status is unavailable: {companyDataError}</p>}
        <div className="investor-metric-grid">
          <article className={`investor-metric-card${companyData?.sales ? "" : " is-disabled"}`} aria-disabled={!companyData?.sales}>
            <span className="eyebrow">SALES</span>
            <strong>{companyData?.sales ? `${companyData.sales.record_count} periods` : "Unavailable"}</strong>
            <small>{companyData?.sales ? `${companyData.sales.filename} · ${companyData.sales.rows.at(-1)?.period || "period unavailable"}` : "Upload a validated sales CSV to enable this widget."}</small>
          </article>
          <article className={`investor-metric-card${companyData?.testimonials ? "" : " is-disabled"}`} aria-disabled={!companyData?.testimonials}>
            <span className="eyebrow">CUSTOMER TESTIMONIALS</span>
            <strong>{companyData?.testimonials ? `${companyData.testimonials.record_count} statements` : "Unavailable"}</strong>
            <small>{companyData?.testimonials ? companyData.testimonials.filename : "Upload customer feedback to enable this widget."}</small>
          </article>
        </div>
      </section>

      <details className="panel edit-details" open={hasPendingStartupDraft}>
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
          <form className="form-stack" onSubmit={onSaveStartup} onChange={onStartupDraftChange}>
            <h3>Startup details</h3>
            <label>
              Startup name
              <input name="name" value={startupDraft.name} required />
            </label>
            <label>
              Stage
              <select name="stage" value={startupDraft.stage}>
                <option value="pre_seed">Pre-Seed</option>
                <option value="seed">Seed</option>
                <option value="series_a">Series A</option>
              </select>
            </label>
            <label>
              FinTech category
              <input name="subsector" value={startupDraft.subsector} required />
            </label>
            <label>
              Location
              <input name="geography" value={startupDraft.geography} required />
            </label>
            <label>
              Target raise (INR crore)
              <input
                name="raise_amount"
                type="number"
                min="0"
                step="0.1"
                value={startupDraft.raise_amount}
              />
            </label>
            <label>
              Summary
              <textarea name="thesis" rows="3" value={startupDraft.thesis} />
            </label>
            <label className="check-row">
              <input
                name="public"
                type="checkbox"
                checked={startupDraft.public}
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
              {job?.error_code
                ? `Outlook unavailable (${job.error_code}): requires a validated trained model artifact and dated provenance features.`
                : "No outlook generated yet. Predictive scoring stays unavailable until a validated model is deployed."}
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
            {`${Math.round((readiness?.completeness || 0) * 100)}% of checklist items present`}
          </div>
          <ul className="evidence-list">
            {(readiness?.missing_evidence || []).map((item) => (
              <li key={item}>
                <span aria-hidden="true">○</span> Still needed: {item.replaceAll("_", " ")}
              </li>
            ))}
            {(readiness?.unverified_evidence || []).map((item) => (
              <li key={item}>
                <span aria-hidden="true">!</span> Needs verification: {item.replaceAll("_", " ")}
              </li>
            ))}
            {(readiness?.missing_evidence?.length || 0) === 0 &&
              (readiness?.unverified_evidence?.length || 0) === 0 && (
                <li>
                  <span aria-hidden="true">✓</span> All checklist items are present and marked verified.
                </li>
              )}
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
          <Link className="text-link" to="/founder/profile">Edit company profile →</Link>
        </div>
        <div className="action-grid">
          <Action
            label="Manage company documents"
            text="Upload, review, or delete your PDF/PPT/PPTX decks."
            href="/founder/documents"
          />
          <Action
            label="Investor Navigator"
            text="Compare your company profile with investors who opted in."
            href="/founder/investors"
          />
          <Action
            label="Support"
            text="Review guidance or report an unresolved issue."
            href="/founder/support"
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
