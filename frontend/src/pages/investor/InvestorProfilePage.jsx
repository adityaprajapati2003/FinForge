import { useEffect, useState } from "react";
import { jsonRequest, request } from "../../api/client.js";
import ConsentCenter from "../../components/ConsentCenter.jsx";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import PrivacyActions from "../../components/PrivacyActions.jsx";

export default function InvestorProfilePage() {
  const [profile, setProfile] = useState(null);
  const [preferences, setPreferences] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      request("/investors/me/profile"),
      request("/investors/me/preferences"),
    ])
      .then(([investorProfile, investorPreferences]) => {
        setProfile(investorProfile);
        setPreferences(investorPreferences);
      })
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);

  async function saveProfile(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy("profile");
    setError("");
    setNotice("");
    try {
      const updated = await request("/investors/me/profile", jsonRequest("PUT", {
        display_name: form.get("display_name"),
        contact_data: {
          phone: form.get("phone"),
          organization: form.get("organization"),
          position: form.get("position"),
        },
      }));
      setProfile(updated);
      setNotice("Profile details updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy("");
    }
  }

  async function savePreferences(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy("preferences");
    setError("");
    setNotice("");
    try {
      const updated = await request("/investors/me/preferences", jsonRequest("PUT", {
        stages: [form.get("stage")].filter(Boolean),
        subsectors: [form.get("subsector")].filter(Boolean),
        geographies: [form.get("geography")].filter(Boolean),
        ticket_min: form.get("ticket_min") ? Number(form.get("ticket_min")) : null,
        ticket_max: form.get("ticket_max") ? Number(form.get("ticket_max")) : null,
        thesis_terms: form.get("thesis_terms").split(",").map((item) => item.trim()).filter(Boolean),
      }));
      setPreferences(updated);
      setNotice("Investment preferences updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy("");
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy("password");
    setPasswordNotice("");
    setPasswordError("");
    try {
      await request("/auth/password", jsonRequest("PUT", {
        current_password: data.get("current_password"),
        new_password: data.get("new_password"),
      }));
      form.reset();
      setPasswordNotice("Password updated. Your current session remains active.");
    } catch (requestError) {
      setPasswordError(requestError.message);
    } finally {
      setBusy("");
    }
  }

  if (loading) return <main className="investor-page"><LoadingInline /></main>;
  return (
    <main className="investor-page">
      <p className="eyebrow">YOUR ACCOUNT</p>
      <h1>Investor profile</h1>
      <p className="muted">Update your contact details, password, investment preferences, and privacy controls.</p>
      {error && <ErrorBanner message={error} />}
      {notice && <p className="inline-notice" role="status">{notice}</p>}
      <ConsentCenter />

      {profile && (
        <section className="panel">
          <h2>Contact details</h2>
          <form className="form-grid" onSubmit={saveProfile}>
            <label>
              Full name
              <input name="display_name" defaultValue={profile.display_name} required maxLength="120" />
            </label>
            <label>
              Account email
              <input type="email" value={profile.email} readOnly />
            </label>
            <label>
              Phone
              <input name="phone" type="tel" defaultValue={profile.contact_data?.phone || ""} />
            </label>
            <label>
              Organization
              <input name="organization" defaultValue={profile.contact_data?.organization || ""} />
            </label>
            <label>
              Position
              <input name="position" defaultValue={profile.contact_data?.position || ""} />
            </label>
            <button className="button full-row" disabled={Boolean(busy)}>
              {busy === "profile" ? "Saving…" : "Save profile"}
            </button>
          </form>
          <p className="investor-data-disclaimer">
            Email changes are unavailable because no email delivery or token-verification service
            is configured. Your account email is read-only and is not represented as verified.
          </p>
        </section>
      )}

      <section className="panel">
        <h2>Change password</h2>
        <form className="form-grid" onSubmit={changePassword}>
          <label>
            Current password
            <input name="current_password" type="password" autoComplete="current-password" required />
          </label>
          <label>
            New password
            <input name="new_password" type="password" minLength="12" maxLength="128" autoComplete="new-password" required />
            <small>Minimum 12 characters; must differ from your current password.</small>
          </label>
          <button className="button full-row" disabled={Boolean(busy)}>
            {busy === "password" ? "Updating…" : "Update password"}
          </button>
        </form>
        {passwordError && <ErrorBanner message={passwordError} />}
        {passwordNotice && <p className="inline-notice" role="status">{passwordNotice}</p>}
      </section>

      <section className="panel">
        <p className="eyebrow">DEAL DISCOVERY</p>
        <h2>Investment preferences</h2>
        <p className="muted">These preferences are only used to rank eligible, consented startup profiles.</p>
        <form className="form-grid" onSubmit={savePreferences}>
          <label>
            Preferred stage
            <select name="stage" defaultValue={preferences?.stages?.[0] || ""}>
              <option value="">Select a stage</option>
              <option value="pre_seed">Pre-Seed</option>
              <option value="seed">Seed</option>
              <option value="series_a">Series A</option>
            </select>
          </label>
          <label>
            FinTech category
            <input name="subsector" defaultValue={preferences?.subsectors?.[0] || ""} />
          </label>
          <label>
            Geography
            <input name="geography" defaultValue={preferences?.geographies?.[0] || ""} />
          </label>
          <label>
            Keywords (comma-separated)
            <input name="thesis_terms" defaultValue={preferences?.thesis_terms?.join(", ") || ""} />
          </label>
          <label>
            Minimum check size (INR Cr)
            <input name="ticket_min" type="number" min="0" step="0.1" defaultValue={preferences?.ticket_min ?? ""} />
          </label>
          <label>
            Maximum check size (INR Cr)
            <input name="ticket_max" type="number" min="0.1" step="0.1" defaultValue={preferences?.ticket_max ?? ""} />
          </label>
          <button className="button full-row" disabled={Boolean(busy)}>
            {busy === "preferences" ? "Saving…" : "Save preferences"}
          </button>
        </form>
        <small>Allow investor matching in the privacy controls above before saving these preferences.</small>
      </section>

      <section className="panel">
        <p className="eyebrow">DATA RIGHTS &amp; RETENTION</p>
        <h2>Export or delete your account</h2>
        <p className="muted">
          Download a JSON archive of your PostgreSQL records, MongoDB datasets, and uploaded files,
          or permanently erase your account and associated files.
        </p>
        <PrivacyActions />
      </section>
    </main>
  );
}
