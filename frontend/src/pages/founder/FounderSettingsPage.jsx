import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import ConsentCenter from "../../components/ConsentCenter.jsx";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import PrivacyActions from "../../components/PrivacyActions.jsx";
import { applyTheme, normalizeTheme } from "../../utils/theme.js";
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

  const [activeTab, setActiveTab] = useState("account");
  const [accountPrefs, setAccountPrefs] = useState({ theme: "Light", language: "English", currency: "INR" });
  const [notifPrefs, setNotifPrefs] = useState([]);
  const [prefsNotice, setPrefsNotice] = useState("");
  const [prefsError, setPrefsError] = useState("");

  useEffect(() => {
    request("/founders/me/account-preferences").then((d) => {
      if (d) {
        const normalizedTheme = normalizeTheme(d.theme);
        setAccountPrefs({ ...d, theme: normalizedTheme });
        applyTheme(normalizedTheme);
      }
    }).catch(() => {});
    request("/notifications/preferences").then((d) => Array.isArray(d) && setNotifPrefs(d)).catch(() => {});
  }, []);

  async function saveAccountPrefs(event) {
    event.preventDefault();
    setPrefsError(""); setPrefsNotice("");
    try {
      const payload = { ...accountPrefs, theme: normalizeTheme(accountPrefs.theme) };
      const saved = await request("/founders/me/account-preferences", jsonRequest("PUT", payload));
      const normalizedTheme = normalizeTheme(saved?.theme || payload.theme);
      setAccountPrefs({ ...(saved || payload), theme: normalizedTheme });
      applyTheme(normalizedTheme);
      setPrefsNotice("Account preferences saved.");
    } catch (err) { setPrefsError(err.message); }
  }

  async function toggleNotifPref(category, field, value) {
    const existing = notifPrefs.find((p) => p.category === category) || { category, in_app_enabled: true, email_enabled: false };
    const next = { in_app_enabled: existing.in_app_enabled, email_enabled: existing.email_enabled, [field]: value };
    setPrefsError(""); setPrefsNotice("");
    try {
      const updated = await request(`/notifications/preferences/${category}`, jsonRequest("PUT", next));
      setNotifPrefs((prev) => prev.map((p) => p.category === category ? updated : p));
      setPrefsNotice("Notification preferences updated.");
    } catch (err) { setPrefsError(err.message); }
  }

  return (
    <main className="investor-page ff-founder-settings">
      <p className="eyebrow">FOUNDER WORKSPACE · SETTINGS</p>
      <h1>Settings</h1>
      <p className="muted">Manage privacy, account security, and data saved to your account.</p>

      <nav className="ff-settings-tabs" aria-label="Settings sections">
        <button type="button" className={activeTab === "account" ? "is-active" : ""} onClick={() => setActiveTab("account")}>Account &amp; Profile</button>
        <button type="button" className={activeTab === "notifications" ? "is-active" : ""} onClick={() => setActiveTab("notifications")}>Notifications</button>
        <button type="button" className={activeTab === "preferences" ? "is-active" : ""} onClick={() => setActiveTab("preferences")}>Preferences</button>
        <button disabled title="No MFA workflow is configured">Security · Partial</button>
        <button disabled title="Integration management is not configured">Integrations · Unavailable</button>
        <button disabled title="Team access is not configured">Team &amp; Access · Unavailable</button>
      </nav>

      {activeTab === "notifications" && (
        <section className="panel">
          <p className="eyebrow">NOTIFICATIONS</p>
          <h2>Notification preferences</h2>
          {prefsError && <ErrorBanner message={prefsError} />}
          {prefsNotice && <p className="inline-notice" role="status">{prefsNotice}</p>}
          {notifPrefs.length === 0 ? <p className="muted">No notification categories available.</p> : (
            <div className="matches-list">
              {notifPrefs.map((pref) => (
                <article className="match-card" key={pref.category}>
                  <strong>{pref.category.replaceAll("_", " ")}</strong>
                  <div style={{ display: "flex", gap: 16, marginTop: 8 }}>
                    <label><input type="checkbox" checked={pref.in_app_enabled} onChange={(e) => toggleNotifPref(pref.category, "in_app_enabled", e.target.checked)} /> In-app</label>
                    <label><input type="checkbox" checked={pref.email_enabled} onChange={(e) => toggleNotifPref(pref.category, "email_enabled", e.target.checked)} /> Email</label>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === "preferences" && (
        <section className="panel">
          <p className="eyebrow">PREFERENCES</p>
          <h2>Workspace preferences</h2>
          {prefsError && <ErrorBanner message={prefsError} />}
          {prefsNotice && <p className="inline-notice" role="status">{prefsNotice}</p>}
          <form className="form-grid" onSubmit={saveAccountPrefs}>
            <label>Theme
              <select
                value={accountPrefs.theme}
                onChange={(e) => {
                  const next = normalizeTheme(e.target.value);
                  setAccountPrefs((p) => ({ ...p, theme: next }));
                  applyTheme(next, { persist: false });
                }}
              >
                <option value="Light">Light</option>
                <option value="Dark">Dark</option>
                <option value="System">System</option>
              </select>
            </label>
            <label>Language
              <select value={accountPrefs.language} onChange={(e) => setAccountPrefs((p) => ({ ...p, language: e.target.value }))}>
                <option value="English">English</option>
                <option value="English (India)">English (India)</option>
              </select>
            </label>
            <label>Currency
              <select value={accountPrefs.currency} onChange={(e) => setAccountPrefs((p) => ({ ...p, currency: e.target.value }))}>
                <option value="INR">INR</option>
                <option value="USD">USD</option>
              </select>
            </label>
            <button className="button full-row">Save preferences</button>
          </form>
        </section>
      )}

      <div className="ff-settings-overview">
        <section className="panel ff-settings-account"><div className="panel-heading"><div><p className="eyebrow">ACCOUNT &amp; PROFILE</p><h2>Account details</h2></div><Link to="/founder/profile" className="button button-outline button-small">Edit Profile</Link></div>{loadingData ? <LoadingInline/> : dataSummary ? <dl><div><dt>Full Name</dt><dd>{dataSummary.displayName || "Not provided"}</dd></div><div><dt>Email</dt><dd>{email}<small>{dataSummary.emailVerified ? "Verified" : "Not verified"}</small></dd></div><div><dt>Phone</dt><dd>{dataSummary.phone || "Not provided"}</dd></div><div><dt>Location</dt><dd>{dataSummary.location || "Not provided"}</dd></div><div><dt>Profile photo</dt><dd>{dataSummary.profilePhotoAvailable ? "Uploaded" : "Not uploaded"}</dd></div></dl> : <p>Account data unavailable.</p>}</section>
        <section className="panel ff-settings-status"><p className="eyebrow">ACCOUNT STATUS</p><h2>Security &amp; completeness</h2><ul><li><span>Account email</span><strong>{dataSummary?.emailVerified ? "Verified" : "Not verified"}</strong></li><li><span>Founder profile</span><strong>{dataSummary?.founderProfileSaved ? "Saved" : "Incomplete"}</strong></li><li><span>Company</span><strong>{dataSummary?.companyAdded ? "Added" : "Not added"}</strong></li><li><span>Pitch decks</span><strong>{dataSummary?.pitchDeckCount ?? "Status unavailable"}</strong></li><li><span>Startup idea PDF</span><strong>{dataSummary?.startupIdeaAvailable == null ? "Status unavailable" : dataSummary.startupIdeaAvailable ? "Saved" : "Not uploaded"}</strong></li><li><span>Two-factor authentication</span><strong>Not configured</strong></li></ul><p>We only show account and security capabilities supported by this workspace.</p></section>
      </div>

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
              to="/founder/profile"
              onClick={() => setRequiredConsent(null)}
            >
              Continue with preserved draft
            </Link>
          ) : (
            <Link className="text-link" to="/founder/profile" onClick={() => setRequiredConsent(null)}>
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
        <div className="form-grid" style={{ marginBottom: "14px" }}>
          <label>
            Account email
            <input type="email" value={email} title={email} readOnly />
          </label>
          <p className="investor-data-disclaimer full-row" style={{ margin: 0 }}>
            Email changes and verification are unavailable because no verification email service is
            configured. The account email is not represented as verified.
          </p>
        </div>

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
                <strong>{dataSummary.pitchDeckCount ?? "Unavailable"}</strong>
                <Link className="text-link" to="/founder/documents">Manage documents</Link>
              </article>
              <article className="investor-metric-card">
                <small>Startup idea PDF</small>
                <strong>{dataSummary.startupIdeaAvailable == null ? "Unavailable" : dataSummary.startupIdeaAvailable ? "Saved" : "Not uploaded"}</strong>
                <Link className="text-link" to="/founder/documents">Manage documents</Link>
              </article>
              <article className="investor-metric-card">
                <small>Sales periods</small>
                <strong>{dataSummary.salesPeriodCount ?? "Unavailable"}</strong>
                <Link className="text-link" to="/founder/documents">Manage company data</Link>
              </article>
              <article className="investor-metric-card">
                <small>Customer testimonials</small>
                <strong>{dataSummary.testimonialCount ?? "Unavailable"}</strong>
                <Link className="text-link" to="/founder/documents">Manage company data</Link>
              </article>
              <article className="investor-metric-card">
                <small>Support tickets</small>
                <strong>{dataSummary.supportTicketCount ?? "Unavailable"}</strong>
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
