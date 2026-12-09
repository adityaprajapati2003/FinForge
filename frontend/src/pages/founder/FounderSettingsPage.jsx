import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import ConsentCenter from "../../components/ConsentCenter.jsx";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import PrivacyActions from "../../components/PrivacyActions.jsx";
import { fetchFounderSettingsData } from "./founderSettingsData.js";

export default function FounderSettingsPage() {
  const { startupDraft, requiredConsent, setRequiredConsent } = useOutletContext();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [permissions, setPermissions] = useState(null);
  const [dataSummary, setDataSummary] = useState(null);
  const [dataError, setDataError] = useState("");
  const [loadingData, setLoadingData] = useState(true);
  const pendingConsent = requiredConsent || "profile_storage";
  const canContinueDraft = permissions?.profile_storage === true
    && (requiredConsent !== "profile_discovery" || permissions?.profile_discovery === true);

  useEffect(() => {
    if (requiredConsent && permissions?.[requiredConsent]) setRequiredConsent(null);
  }, [permissions, requiredConsent, setRequiredConsent]);

  async function loadSavedData() {
    setLoadingData(true);
    setDataError("");
    setDataSummary(null);
    try {
      const summary = await fetchFounderSettingsData();
      setEmail(summary.email);
      setDataSummary(summary);
    } catch (requestError) {
      setDataError(requestError.message);
    } finally {
      setLoadingData(false);
    }
  }

  useEffect(() => {
    loadSavedData();
  }, []);

  async function changePassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError("");
    setNotice("");
    if (data.get("new_password") !== data.get("confirm_password")) {
      setError("New password and confirmation do not match.");
      return;
    }
    try {
      await request("/auth/password", jsonRequest("PUT", {
        current_password: data.get("current_password"),
        new_password: data.get("new_password"),
      }));
      form.reset();
      setNotice("Password updated. Your current session remains active.");
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <main className="investor-page">
      <p className="eyebrow">FOUNDER WORKSPACE · SETTINGS</p>
      <h1>Settings</h1>
      <p className="muted">Manage privacy, account security, and data saved to your account.</p>

      <ConsentCenter onConsentChange={setPermissions} />

      {startupDraft && (
        <section className="panel" aria-labelledby="preserved-draft-heading">
          <p className="eyebrow">PRESERVED STARTUP DRAFT</p>
          <h2 id="preserved-draft-heading">Continue saving your startup profile</h2>
          <p className="muted">
            Your unsaved form stays in this workspace while you visit Settings. Storage permission
            and investor-discovery permission are separate choices.
          </p>
          <p>
            Required for this save:{" "}
            <strong>
              {pendingConsent === "profile_storage"
                ? "Save my founder and startup profile"
                : "Let investors discover my public startup profile"}
            </strong>
            {" · "}
            {permissions === null
              ? "Check saved permission status above"
              : canContinueDraft ? "Allowed" : "Off"}
          </p>
          {pendingConsent === "profile_discovery" && (
            <p className="investor-data-disclaimer">
              You can also return to the draft and turn off public visibility to save it privately.
            </p>
          )}
          {canContinueDraft ? (
            <Link
              className="button button-outline button-small"
              to="/founder/dashboard"
              onClick={() => setRequiredConsent(null)}
            >
              Continue with preserved draft
            </Link>
          ) : (
            <Link className="text-link" to="/founder/dashboard" onClick={() => setRequiredConsent(null)}>
              Return to the draft without enabling this permission
            </Link>
          )}
        </section>
      )}

      <section className="panel" aria-labelledby="account-security-heading">
        <p className="eyebrow">ACCOUNT SECURITY</p>
        <h2 id="account-security-heading">Strong authentication</h2>
        <p className="muted">
          Password-based sign-in is available. You can update your password below. Multi-factor
          authentication and passkeys are not configured and cannot be enabled here.
        </p>
        <label>
          Account email
          <input type="email" value={email} readOnly />
        </label>
        <p className="investor-data-disclaimer">
          Email changes and verification are unavailable because no verification email service is
          configured. The account email is not represented as verified.
        </p>

        <h3>Change password</h3>
        {error && <ErrorBanner message={error} />}
        {notice && <p className="inline-notice" role="status">{notice}</p>}
        <form className="form-grid" onSubmit={changePassword}>
          <label>
            Current password
            <input name="current_password" type="password" autoComplete="current-password" required />
          </label>
          <label>
            New password
            <input name="new_password" type="password" minLength="12" maxLength="128" autoComplete="new-password" required />
          </label>
          <label>
            Confirm new password
            <input name="confirm_password" type="password" minLength="12" maxLength="128" autoComplete="new-password" required />
          </label>
          <button className="button full-row">Update password</button>
        </form>
      </section>

      <section className="panel" aria-labelledby="your-data-heading">
        <p className="eyebrow">YOUR DATA</p>
        <h2 id="your-data-heading">Records saved to your account</h2>
        <p className="muted">
          This snapshot is loaded from authenticated, account-scoped APIs. It does not include
          other founders’ records.
        </p>
        <button type="button" className="button button-outline button-small" onClick={loadSavedData}>
          Refresh data summary
        </button>
        {dataError && (
          <>
            <ErrorBanner message={`Saved data summary unavailable: ${dataError}`} />
            <button type="button" className="button button-outline button-small" onClick={loadSavedData}>
              Retry
            </button>
          </>
        )}
        {loadingData ? <LoadingInline /> : dataSummary && (
          <>
            <div className="investor-metric-grid">
              <article className="investor-metric-card">
                <small>Founder profile</small>
                <strong>{dataSummary.founderProfileSaved ? "Saved" : "Not saved"}</strong>
                <Link className="text-link" to="/founder/profile">Manage profile</Link>
              </article>
              <article className="investor-metric-card">
                <small>Company profile</small>
                <strong>{dataSummary.startupName || "Not saved"}</strong>
                <Link className="text-link" to="/founder/profile">Manage company</Link>
              </article>
              <article className="investor-metric-card">
                <small>Pitch decks</small>
                <strong>{dataSummary.pitchDeckCount}</strong>
                <Link className="text-link" to="/founder/documents">Manage documents</Link>
              </article>
              <article className="investor-metric-card">
                <small>Startup idea PDF</small>
                <strong>{dataSummary.startupIdeaAvailable ? "Saved" : "Not uploaded"}</strong>
                <Link className="text-link" to="/founder/documents">Manage documents</Link>
              </article>
              <article className="investor-metric-card">
                <small>Sales periods</small>
                <strong>{dataSummary.salesPeriodCount}</strong>
                <Link className="text-link" to="/founder/documents">Manage company data</Link>
              </article>
              <article className="investor-metric-card">
                <small>Customer testimonials</small>
                <strong>{dataSummary.testimonialCount}</strong>
                <Link className="text-link" to="/founder/documents">Manage company data</Link>
              </article>
              <article className="investor-metric-card">
                <small>Support tickets</small>
                <strong>{dataSummary.supportTicketCount}</strong>
                <Link className="text-link" to="/founder/support">View tickets</Link>
              </article>
            </div>
            <p className="investor-data-disclaimer">
              Export includes the available profile, company, uploaded-file, consent, notification,
              support, and analysis records associated with your account.
            </p>
          </>
        )}
        <PrivacyActions />
      </section>
    </main>
  );
}
