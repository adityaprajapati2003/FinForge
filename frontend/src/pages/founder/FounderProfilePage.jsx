import { useEffect, useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FounderStartupConsentNotice from "../../components/FounderStartupConsentNotice.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import {
  EMPTY_STARTUP_DRAFT,
  getMissingStartupConsent,
  startupDraftFromStartup,
  updateStartupDraft as mergeStartupDraft,
} from "./startupConsent.js";
import { hasCompleteFounderProfile } from "./founderOnboarding.js";

export default function FounderProfilePage() {
  const {
    startupDraft, setStartupDraft, requiredConsent, setRequiredConsent, refreshOnboarding,
  } = useOutletContext();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  async function loadProfile() {
    setLoading(true);
    setError("");
    try {
      const [founderProfile, account] = await Promise.all([
        request("/founders/me/profile"),
        request("/auth/me"),
      ]);
      setProfile(founderProfile);
      setEmail(account.email);
      return founderProfile;
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProfile();
  }, []);

  async function saveFounder(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setNotice("");
    setError("");
    try {
      await request("/founders/me/profile", jsonRequest("PUT", {
        display_name: form.get("display_name"),
        contact_data: {
          ...profile.contact_data,
          phone: form.get("phone"),
          location: form.get("location"),
          website: form.get("website"),
          linkedin: form.get("linkedin"),
        },
      }));
      setNotice("Founder profile saved.");
      const updatedProfile = await loadProfile();
      await refreshOnboarding();
      if (hasCompleteFounderProfile(updatedProfile)) navigate("/founder/documents");
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function saveCompany(event) {
    event.preventDefault();
    if (!profile) return;
    const form = new FormData(event.currentTarget);
    const startup = {
      name: form.get("name"),
      stage: form.get("stage"),
      subsector: form.get("subsector"),
      geography: form.get("geography"),
      raise_amount: form.get("raise_amount") ? Number(form.get("raise_amount")) : null,
      thesis: form.get("thesis"),
      profile_visibility: form.get("profile_visibility"),
      evidence: profile.startup?.evidence || {},
    };
    setRequiredConsent(null);
    setNotice("");
    setError("");
    try {
      await request(
        profile.startup ? "/startups/me" : "/startups",
        jsonRequest(profile.startup ? "PUT" : "POST", startup),
      );
      setNotice(profile.startup ? "Company profile updated." : "Company profile created.");
      setStartupDraft(null);
      const updatedProfile = await loadProfile();
      await refreshOnboarding();
      if (hasCompleteFounderProfile(updatedProfile)) navigate("/founder/documents");
    } catch (requestError) {
      const missingConsent = getMissingStartupConsent(requestError);
      if (missingConsent) setRequiredConsent(missingConsent);
      else setError(requestError.message);
    }
  }

  function updateCompanyDraft(event) {
    const { name, type, value, checked } = event.target;
    if (!name) return;
    const target = { name, type, value, checked };
    setStartupDraft((current) => mergeStartupDraft(current, profile?.startup, target));
  }

  if (loading) return <main className="investor-page"><LoadingInline /></main>;
  if (!profile) return <main className="investor-page">{error && <ErrorBanner message={error} />}</main>;

  const startup = profile.startup;
  const companyDraft = startupDraft ?? (
    startup ? startupDraftFromStartup(startup) : EMPTY_STARTUP_DRAFT
  );
  return (
    <main className="investor-page">
      <p className="eyebrow">PROFILE · FOUNDER</p>
      <h1>Founder profile</h1>
      <p className="muted">Manage the personal and company details stored in your FinForge account.</p>
      {error && <ErrorBanner message={error} />}
      {requiredConsent && <FounderStartupConsentNotice purpose={requiredConsent} />}
      {notice && <p className="inline-notice" role="status">{notice}</p>}

      <section className="panel">
        <div className="panel-heading">
          <div><p className="eyebrow">PERSONAL DETAILS</p><h2>Your contact information</h2></div>
        </div>
        <form className="form-grid" onSubmit={saveFounder}>
          <label>
            Full name
            <input name="display_name" defaultValue={profile.display_name || ""} maxLength="120" required />
          </label>
          <label>
            Account email
            <input type="email" value={email} readOnly />
          </label>
          <label>
            Phone
            <input name="phone" type="tel" defaultValue={profile.contact_data?.phone || ""} />
          </label>
          <label>
            Location
            <input name="location" defaultValue={profile.contact_data?.location || ""} maxLength="120" />
          </label>
          <label>
            Website
            <input name="website" type="url" defaultValue={profile.contact_data?.website || ""} maxLength="300" />
          </label>
          <label>
            LinkedIn profile (optional)
            <input name="linkedin" type="url" defaultValue={profile.contact_data?.linkedin || ""} maxLength="300" />
          </label>
          <button className="button full-row">Save personal details</button>
        </form>
        <p className="investor-data-disclaimer">
          Email is read-only because verification email delivery is not configured. The account
          email is not displayed as verified.
        </p>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div><p className="eyebrow">COMPANY PROFILE</p><h2>{startup ? "Your startup" : "Add your startup"}</h2></div>
        </div>
        {startup && (
          <p className="investor-locked-card">
            Discovery status: <strong>{startup.profile_visibility}</strong>. You can control whether
            investors may discover your profile in Settings.
          </p>
        )}
        <form className="form-grid" onSubmit={saveCompany} onChange={updateCompanyDraft}>
          <label>
            Startup name
            <input name="name" value={companyDraft.name} maxLength="160" required />
          </label>
          <label>
            Funding stage
            <select name="stage" value={companyDraft.stage}>
              <option value="pre_seed">Pre-Seed</option>
              <option value="seed">Seed</option>
              <option value="series_a">Series A</option>
            </select>
          </label>
          <label>
            FinTech category
            <input name="subsector" value={companyDraft.subsector} maxLength="80" required />
          </label>
          <label>
            Geography
            <input name="geography" value={companyDraft.geography} maxLength="80" required />
          </label>
          <label>
            Target raise (INR crore)
            <input name="raise_amount" type="number" min="0.1" step="0.1" value={companyDraft.raise_amount} />
          </label>
          <label>
            Investor visibility
            <select name="profile_visibility" value={companyDraft.public ? "public" : "private"}>
              <option value="private">Private</option>
              <option value="public">Discoverable by investors</option>
            </select>
          </label>
          <label className="full-row">
            Company summary
            <textarea name="thesis" rows="4" maxLength="4000" value={companyDraft.thesis} />
          </label>
          <button className="button full-row">Save company details</button>
        </form>
        <p className="investor-data-disclaimer">
          Profile edits require profile-storage consent. Making the profile public requires the
          separate discovery permission in Settings.
        </p>
        <Link className="text-link" to="/founder/settings">Manage privacy and account settings →</Link>
      </section>
    </main>
  );
}
