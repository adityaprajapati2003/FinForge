import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { getToken, jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FounderMilestonesSection from "../../components/FounderMilestonesSection.jsx";
import FundingHistorySection from "../../components/FundingHistorySection.jsx";
import FounderIcon from "../../components/FounderIcons.jsx";
import FounderStartupConsentNotice from "../../components/FounderStartupConsentNotice.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import { validateProfilePhotoFile } from "./founderProfilePhoto.js";
import { EMPTY_STARTUP_DRAFT, getMissingStartupConsent, startupDraftFromStartup } from "./startupConsent.js";

const profileTabs = ["Overview", "Company", "Team", "Experience", "Education", "Certifications"];
const supportedContactFields = [
  ["phone", "Phone", "tel"],
  ["location", "Location", "text"],
  ["website", "Website", "url"],
  ["linkedin", "LinkedIn profile", "url"],
  ["bio", "Biography", "textarea"],
  ["years_experience", "Years of experience", "text"],
  ["team_size", "Team size", "text"],
  ["highlights", "Key highlights", "textarea"],
  ["expertise", "Areas of expertise (comma-separated)", "text"],
  ["github", "GitHub URL", "url"],
  ["x", "X / Twitter URL", "url"],
  ["instagram", "Instagram URL", "url"],
];
const safeExternalUrl = (value) => {
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) ? url.href : null; }
  catch { return null; }
};

function CompletionRing({ value }) {
  return <div className="ff-profile-ring" style={{ "--completion": `${value}%` }}><strong>{value}%</strong><small>Profile Complete</small></div>;
}

const RECORD_FIELDS = {
  team: [
    ["name", "Name", "text", true],
    ["designation", "Designation", "text", true],
    ["role", "Role", "text", false],
    ["biography", "Biography", "textarea", false],
  ],
  experience: [
    ["organization", "Organization", "text", true],
    ["designation", "Designation", "text", true],
    ["start_date", "Start date", "date", true],
    ["end_date", "End date", "date", false],
    ["description", "Description", "textarea", false],
  ],
  education: [
    ["institution", "Institution", "text", true],
    ["qualification", "Qualification", "text", true],
    ["field_of_study", "Field of study", "text", false],
    ["start_year", "Start year", "number", false],
    ["end_year", "End year", "number", false],
    ["description", "Description", "textarea", false],
  ],
  certifications: [
    ["name", "Certification name", "text", true],
    ["issuer", "Issuer", "text", true],
    ["issued_on", "Issued date", "date", false],
    ["expires_on", "Expiry date", "date", false],
    ["credential_id", "Credential ID", "text", false],
    ["credential_url", "Credential URL", "url", false],
  ],
};

function FounderRecordsTab({ section, title, rows, error, onSaved }) {
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const fields = RECORD_FIELDS[section] || [];

  async function submitRecord(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {};
    for (const [key, _label, type] of fields) {
      const raw = String(form.get(key) || "").trim();
      if (type === "number") payload[key] = raw ? Number(raw) : null;
      else if (type === "date") payload[key] = raw || null;
      else payload[key] = raw;
    }
    setBusy(true);
    setFormError("");
    try {
      if (editing && editing.id) {
        await request(`/founders/me/profile-records/${section}/${editing.id}`, jsonRequest("PUT", payload));
      } else {
        await request(`/founders/me/profile-records/${section}`, jsonRequest("POST", payload));
      }
      setEditing(null);
      await onSaved();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeRecord(recordId) {
    setBusy(true);
    setFormError("");
    try {
      await request(`/founders/me/profile-records/${section}/${recordId}`, { method: "DELETE" });
      if (editing?.id === recordId) setEditing(null);
      await onSaved();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ff-founder-card">
      <div className="ff-card-heading">
        <h2><FounderIcon name="user" size={21}/>{title}</h2>
        <button type="button" className="ff-text-action" onClick={() => setEditing(editing ? null : {})}>
          {editing ? "Cancel" : `Add ${title.slice(0, -1) || title}`}
        </button>
      </div>
      {(error || formError) && <ErrorBanner message={formError || error} />}
      {editing && (
        <form className="ff-founder-form-grid" onSubmit={submitRecord} style={{ marginBottom: 16 }}>
          {fields.map(([key, label, type, required]) => (
            <label key={key} className={type === "textarea" ? "full-row" : undefined}>
              {label}
              {type === "textarea" ? (
                <textarea name={key} rows="3" defaultValue={editing[key] || ""} required={required} />
              ) : (
                <input name={key} type={type} defaultValue={editing[key] ?? ""} required={required} />
              )}
            </label>
          ))}
          <button className="button" disabled={busy}>{busy ? "Saving…" : editing.id ? "Update record" : "Add record"}</button>
        </form>
      )}
      {rows.length === 0 ? (
        <p className="muted">No {title.toLowerCase()} records are saved on this founder profile.</p>
      ) : (
        <div className="matches-list">
          {rows.map((row, index) => (
            <article className="match-card" key={row.id || index}>
              <div>
                <strong>{row.name || row.designation || row.qualification}</strong>
                <span>{fields.slice(1).map(([k]) => row[k]).filter(Boolean).join(" · ")}</span>
              </div>
              {row.id && (
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button type="button" className="button button-outline button-small" onClick={() => setEditing(row)}>Edit</button>
                  <button type="button" className="button button-danger button-small" disabled={busy} onClick={() => removeRecord(row.id)}>Delete</button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export default function FounderProfilePage() {
  const { setStartupDraft, requiredConsent, setRequiredConsent, refreshOnboarding } = useOutletContext();
  const [profile, setProfile] = useState(null);
  const [profileRecords, setProfileRecords] = useState({ team: [], experience: [], education: [], certifications: [] });
  const [profileRecordsError, setProfileRecordsError] = useState("");
  const [email, setEmail] = useState("");
  const [decks, setDecks] = useState([]);
  const [ideaAvailable, setIdeaAvailable] = useState(false);
  const [documentsUnavailable, setDocumentsUnavailable] = useState(false);
  const [activeTab, setActiveTab] = useState("Overview");
  const [editProfile, setEditProfile] = useState(false);
  const [editCompany, setEditCompany] = useState(false);
  const [showPublicPreview, setShowPublicPreview] = useState(false);
  const photoInputRef = useRef(null);
  const photoMenuRef = useRef(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const [photoVersion, setPhotoVersion] = useState(0);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState(null);
  const [confirmPhotoRemove, setConfirmPhotoRemove] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setError("");
    const [founderResult, accountResult, decksResult, ideaResult, recordsResult] = await Promise.allSettled([
      request("/founders/me/profile"), request("/auth/me"), request("/pitch-decks"), request("/founders/me/startup-idea"), request("/founders/me/profile-records"),
    ]);
    if (founderResult.status === "rejected") throw founderResult.reason;
    if (accountResult.status === "rejected") throw accountResult.reason;
    const founder = founderResult.value;
    setProfile(founder);
    setEmail(accountResult.value.email);
    setDecks(decksResult.status === "fulfilled" ? decksResult.value || [] : []);
    setIdeaAvailable(ideaResult.status === "fulfilled" && Boolean(ideaResult.value?.available));
    if (recordsResult.status === "fulfilled") {
      setProfileRecords(recordsResult.value || { team: [], experience: [], education: [], certifications: [] });
      setProfileRecordsError("");
    } else {
      setProfileRecordsError(recordsResult.reason.message);
    }
    const documentErrors = [decksResult, ideaResult].filter((result) => result.status === "rejected").map((result) => result.reason.message);
    setDocumentsUnavailable(documentErrors.length > 0);
    if (documentErrors.length) setError(`Document status is unavailable: ${documentErrors.join(" · ")}`);
    return founder;
  }

  useEffect(() => { load().catch((requestError) => setError(requestError.message)).finally(() => setLoading(false)); }, []);

  async function saveFounder(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const contactData = { ...(profile.contact_data || {}) };
    for (const [key] of supportedContactFields) contactData[key] = String(form.get(key) || "").trim();
    setSaving(true); setError(""); setNotice("");
    try {
      await request("/founders/me/profile", jsonRequest("PUT", { display_name: String(form.get("display_name") || "").trim(), contact_data: contactData }));
      setNotice("Founder profile saved."); setEditProfile(false); await load(); await refreshOnboarding();
    } catch (requestError) { setError(requestError.message); }
    finally { setSaving(false); }
  }

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    async function fetchPhoto() {
      if (!profile?.profile_photo_available) {
        setPhotoUrl("");
        return;
      }
      try {
        const token = getToken();
        const res = await fetch("/api/v1/founders/me/profile-photo", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          cache: "no-store",
        });
        if (!res.ok) {
          if (active) setPhotoUrl("");
          return;
        }
        const blob = await res.blob();
        objectUrl = URL.createObjectURL(blob);
        if (active) setPhotoUrl(objectUrl);
      } catch {
        if (active) setPhotoUrl("");
      }
    }
    fetchPhoto();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [profile?.profile_photo_available, photoVersion]);

  useEffect(() => () => {
    if (pendingPhoto?.previewUrl) URL.revokeObjectURL(pendingPhoto.previewUrl);
  }, [pendingPhoto]);

  useEffect(() => {
    if (!photoMenuOpen) return undefined;
    const onPointerDown = (event) => {
      if (photoMenuRef.current && !photoMenuRef.current.contains(event.target)) {
        setPhotoMenuOpen(false);
      }
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setPhotoMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [photoMenuOpen]);

  function openPhotoPicker() {
    setPhotoMenuOpen(false);
    setConfirmPhotoRemove(false);
    setPhotoError("");
    photoInputRef.current?.click();
  }

  function handleCameraClick() {
    if (photoBusy) return;
    if (profile?.profile_photo_available) {
      setConfirmPhotoRemove(false);
      setPhotoMenuOpen((open) => !open);
      return;
    }
    openPhotoPicker();
  }

  function handlePhotoSelected(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPhotoMenuOpen(false);
    setConfirmPhotoRemove(false);
    setError("");
    setNotice("");
    const validationError = validateProfilePhotoFile(file);
    if (validationError) {
      setPhotoError(validationError);
      return;
    }
    setPhotoError("");
    setPendingPhoto((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return { file, name: file.name, sizeBytes: file.size, previewUrl: URL.createObjectURL(file) };
    });
  }

  function cancelPendingPhoto() {
    setPendingPhoto((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setPhotoError("");
  }

  async function confirmUploadPhoto() {
    if (!pendingPhoto?.file) return;
    setPhotoBusy(true);
    setPhotoError("");
    setError("");
    setNotice("");
    try {
      const form = new FormData();
      form.append("file", pendingPhoto.file);
      await request("/founders/me/profile-photo", { method: "POST", body: form });
      setPendingPhoto((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return null;
      });
      setPhotoVersion((v) => v + 1);
      setNotice("Profile photo updated.");
      await load();
    } catch (err) {
      setPhotoError(err.message);
    } finally {
      setPhotoBusy(false);
    }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    setPhotoError("");
    setError("");
    setNotice("");
    try {
      await request("/founders/me/profile-photo", { method: "DELETE" });
      setConfirmPhotoRemove(false);
      setPhotoMenuOpen(false);
      setPhotoUrl("");
      setPhotoVersion((v) => v + 1);
      setNotice("Profile photo removed.");
      await load();
    } catch (err) {
      setPhotoError(err.message);
    } finally {
      setPhotoBusy(false);
    }
  }

  async function saveCompany(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      name: String(form.get("name") || "").trim(), stage: form.get("stage"), subsector: String(form.get("subsector") || "").trim(),
      geography: String(form.get("geography") || "").trim(), raise_amount: form.get("raise_amount") ? Number(form.get("raise_amount")) : null,
      thesis: String(form.get("thesis") || "").trim(), profile_visibility: form.get("profile_visibility"), evidence: profile.startup?.evidence || {},
    };
    setSaving(true); setError(""); setNotice(""); setRequiredConsent(null);
    try {
      await request(profile.startup ? "/startups/me" : "/startups", jsonRequest(profile.startup ? "PUT" : "POST", payload));
      setNotice(profile.startup ? "Company information saved." : "Company profile created."); setStartupDraft(null); setEditCompany(false); await load(); await refreshOnboarding();
    } catch (requestError) {
      const missing = getMissingStartupConsent(requestError);
      if (missing) setRequiredConsent(missing); else setError(requestError.message);
    } finally { setSaving(false); }
  }

  const completion = useMemo(() => {
    if (!profile) return 0;
    const personal = Boolean(profile.display_name?.trim() && email);
    const startup = profile.startup;
    const company = Boolean(startup?.name && startup?.stage && startup?.subsector && startup?.geography);
    const extraContact = Boolean(profile.contact_data?.phone || profile.contact_data?.location || profile.contact_data?.website || profile.contact_data?.linkedin);
    const values = [personal, company, extraContact];
    if (!documentsUnavailable) values.push(decks.length > 0 || ideaAvailable);
    return Math.round((values.filter(Boolean).length / values.length) * 100);
  }, [profile, email, decks, ideaAvailable, documentsUnavailable]);

  if (loading) return <main className="ff-founder-profile"><LoadingInline/></main>;
  if (!profile) return <main className="ff-founder-profile">{error && <ErrorBanner message={error}/>}</main>;

  const startup = profile.startup;
  const initials = profile.display_name?.split(/\s+/).map((part) => part[0]).slice(0,2).join("").toUpperCase() || "F";
  const companyDraft = startup ? startupDraftFromStartup(startup) : EMPTY_STARTUP_DRAFT;
  const contact = profile.contact_data || {};

  return <main className="ff-founder-profile">
    <header className="ff-page-heading"><p className="ff-page-eyebrow">PROFILE <span>›</span> FOUNDER PROFILE</p><h1 className="ff-page-title">Founder Profile</h1><p className="ff-page-subtitle">Manage your personal, professional, and company information for investors.</p></header>
    {error && <ErrorBanner message={error}/>}{notice && <p className="inline-notice" role="status">{notice}</p>}{requiredConsent && <FounderStartupConsentNotice purpose={requiredConsent}/>}

    <div className="ff-profile-hero-grid">
      <section className="ff-founder-card ff-profile-hero">
        <div className="ff-profile-avatar-wrap" ref={photoMenuRef}>
          <div className="ff-profile-avatar" aria-label={`${profile.display_name || "Founder"} profile avatar`}>
            {pendingPhoto?.previewUrl ? (
              <img src={pendingPhoto.previewUrl} alt="Selected profile photo preview" className="ff-profile-avatar-img" />
            ) : photoUrl ? (
              <img src={photoUrl} alt={profile.display_name || "Founder"} className="ff-profile-avatar-img" />
            ) : (
              initials
            )}
          </div>
          <input
            ref={photoInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            hidden
            disabled={photoBusy}
            aria-label="Choose profile photo"
            onChange={handlePhotoSelected}
          />
          <button
            type="button"
            className="ff-profile-avatar-cam"
            aria-label={profile.profile_photo_available ? "Manage profile photo" : "Upload profile photo"}
            aria-haspopup={profile.profile_photo_available ? "menu" : undefined}
            aria-expanded={profile.profile_photo_available ? photoMenuOpen : undefined}
            title={profile.profile_photo_available ? "Change or remove profile photo" : "Upload profile photo"}
            disabled={photoBusy}
            onClick={handleCameraClick}
          >
            <FounderIcon name="camera" size={16} />
          </button>
          {photoMenuOpen && profile.profile_photo_available && (
            <div className="ff-profile-photo-menu" role="menu" aria-label="Profile photo options">
              <button type="button" role="menuitem" onClick={openPhotoPicker}>
                <FounderIcon name="camera" size={14} /> Change Photo
              </button>
              <button
                type="button"
                role="menuitem"
                className="is-danger"
                onClick={() => {
                  setPhotoMenuOpen(false);
                  setPhotoError("");
                  setConfirmPhotoRemove(true);
                }}
              >
                <FounderIcon name="trash" size={14} /> Remove Photo
              </button>
            </div>
          )}
        </div>
        <div className="ff-profile-identity"><h2>{profile.display_name || "Your name"}</h2><p>Founder{startup ? ` · ${startup.name}` : ""}</p>
          <div className="ff-profile-contact"><span><FounderIcon name="info" size={17}/>{contact.location || "Location not added"}</span><span><FounderIcon name="mail" size={17}/>{email}</span>{contact.phone && <span><FounderIcon name="phone" size={17}/>{contact.phone}</span>}</div>
          <div className="ff-profile-socials">{[["in", contact.linkedin],["gh", contact.github],["X", contact.x],["ig", contact.instagram]].map(([label,value]) => { const url = safeExternalUrl(value); return url ? <a href={url} key={label} target="_blank" rel="noreferrer" aria-label={label}>{label}</a> : <span key={label} aria-label={`${label} not provided`}>{label}</span>; })}</div>
        </div>
        <button type="button" className="ff-outline-action" onClick={() => { setActiveTab("Overview"); setEditProfile((value) => !value); }}>{editProfile ? "Cancel Edit" : "Edit Profile"}</button>
      </section>
      <section className="ff-founder-card ff-completion-card"><div className="ff-card-heading"><h2><FounderIcon name="check" size={22}/>Profile Completion</h2></div><div className="ff-completion-layout"><CompletionRing value={completion}/><ul>{[["Personal Details",Boolean(profile.display_name?.trim() && email)],["Company Details",Boolean(startup?.name && startup?.subsector && startup?.geography)],["Additional Contact",Boolean(contact.phone || contact.location || contact.website || contact.linkedin)],["Documents",documentsUnavailable ? null : decks.length>0||ideaAvailable]].map(([label,done])=><li key={label}><span className={done ? "is-done" : ""}>{done ? <FounderIcon name="check" size={13}/> : ""}</span>{label}{done === null && <small> Status unavailable</small>}</li>)}</ul></div></section>
    </div>

    {(photoError || pendingPhoto || confirmPhotoRemove) && (
      <section className={`ff-founder-card ff-profile-photo-bar${photoError ? " is-error" : ""}`} aria-live="polite">
        {photoError ? (
          <div className="ff-profile-photo-bar-row">
            <span role="alert">{photoError}</span>
            <button type="button" className="button button-outline button-small" onClick={() => setPhotoError("")}>Dismiss</button>
          </div>
        ) : pendingPhoto ? (
          <div className="ff-profile-photo-bar-row">
            <span>
              Previewing <strong>{pendingPhoto.name}</strong> ({Math.max(1, Math.round(pendingPhoto.sizeBytes / 1024))} KB) — click Save Photo to apply.
            </span>
            <div className="ff-profile-photo-bar-actions">
              <button type="button" className="button button-small" disabled={photoBusy} onClick={confirmUploadPhoto}>
                {photoBusy ? "Saving…" : "Save Photo"}
              </button>
              <button type="button" className="button button-outline button-small" disabled={photoBusy} onClick={cancelPendingPhoto}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="ff-profile-photo-bar-row">
            <span>Remove your current profile photo? Your initials ({initials}) will be shown instead.</span>
            <div className="ff-profile-photo-bar-actions">
              <button type="button" className="button button-danger button-small" disabled={photoBusy} onClick={removePhoto}>
                {photoBusy ? "Removing…" : "Confirm Remove"}
              </button>
              <button type="button" className="button button-outline button-small" disabled={photoBusy} onClick={() => setConfirmPhotoRemove(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
    )}

    {editProfile && <section className="ff-founder-card ff-profile-edit"><div className="ff-card-heading"><h2><FounderIcon name="user" size={22}/>Edit Personal Details</h2><p>Update your personal details and profile photo (JPG, JPEG, PNG, or WebP, max 2 MB).</p></div><div style={{ display: "flex", gap: "10px", alignItems: "center", marginBottom: "12px", flexWrap: "wrap" }}><button type="button" className="button button-outline button-small" disabled={photoBusy} onClick={openPhotoPicker}>{photoBusy ? "Saving…" : (profile.profile_photo_available ? "Change photo" : "Upload photo")}</button>{profile.profile_photo_available && <button type="button" className="button button-outline button-small" disabled={photoBusy} onClick={() => { setPhotoError(""); setConfirmPhotoRemove(true); }}>Remove photo</button>}</div><form className="ff-founder-form-grid" onSubmit={saveFounder}><label>Full name <input name="display_name" defaultValue={profile.display_name || ""} maxLength="120" required/></label><label>Email address <input value={email} readOnly/><small>{profile.email_verified ? "Email verified." : "Email verification requires SMTP configuration."}</small></label>{supportedContactFields.map(([key,label,type])=><label key={key} className={type === "textarea" ? "full-row" : undefined}>{label}{type === "textarea" ? <textarea name={key} rows="3" defaultValue={contact[key] || ""} maxLength="2000"/> : <input name={key} type={type} defaultValue={contact[key] || ""} maxLength="300"/>}</label>)}<button className="button" disabled={saving}>{saving ? "Saving…" : "Save Profile"}</button></form></section>}

    <nav className="ff-profile-tabs" aria-label="Founder profile sections" role="tablist">{profileTabs.map((tab) => <button type="button" role="tab" aria-selected={activeTab===tab} className={activeTab===tab ? "is-active" : ""} key={tab} onClick={() => setActiveTab(tab)}>{tab}</button>)}</nav>

    {activeTab === "Overview" && <>
      <div className="ff-profile-overview-grid">
        <section className="ff-founder-card ff-about-card"><div className="ff-card-heading"><h2><FounderIcon name="user" size={21}/>About Me</h2><button className="ff-text-action" onClick={() => setEditProfile(true)}>Edit</button></div><p>{contact.bio || "No biography has been saved yet. Click Edit to add your founder bio."}</p><div className="ff-profile-tags">{startup ? [startup.subsector, startup.stage.replaceAll("_"," ")].map((tag) => <span key={tag}>{tag}</span>) : <small>No company interests added.</small>}</div></section>
        <section className="ff-founder-card ff-experience-stats"><h2><FounderIcon name="building" size={21}/>Experience &amp; Company</h2><div className="ff-stat-quad"><div><strong>{contact.years_experience || "—"}</strong><small>Years Experience</small></div><div><strong>{startup ? "1" : "—"}</strong><small>Startup Profile</small></div><div><strong>{contact.team_size || "—"}</strong><small>Team Size</small></div><div><strong>{startup?.founded_year || "—"}</strong><small>Founded</small></div></div><p>Only values saved in your account are shown.</p></section>
        <section className="ff-founder-card ff-highlight-card"><h2><FounderIcon name="check" size={21}/>Key Highlights</h2><p>{contact.highlights || "No founder highlights have been saved."}</p><small>Achievements are not inferred from company metrics.</small></section>
        <section className="ff-founder-card ff-expertise-card"><h2><FounderIcon name="chart" size={21}/>Areas of Expertise</h2><p className="ff-profile-tags">{contact.expertise ? String(contact.expertise).split(",").map((item) => <span key={item}>{item.trim()}</span>) : <small>No expertise tags have been saved.</small>}</p></section>
      </div>
      <section className="ff-founder-card ff-public-profile-card"><h2><FounderIcon name="compass" size={21}/>Investor-Facing Profile Preview</h2><p>{startup ? `Visibility: ${startup.profile_visibility === "public" ? "Discoverable by opted-in investors" : "Private (hidden from discovery)"}. Your private email and phone are never published.` : "Add company information in the Company tab to preview what investors see."}</p>{showPublicPreview && startup && <div className="inline-notice" style={{ marginTop: "10px" }}><strong>{startup.name}</strong> · {String(startup.stage || "").replaceAll("_", " ")} · {startup.subsector} · {startup.geography}{startup.raise_amount != null ? ` · Target raise: ${startup.raise_amount} ${startup.raise_amount_unit || "INR_CRORE"}` : ""}<br/><span>{startup.thesis || "No company summary added yet."}</span></div>}</section>
      <div className="ff-profile-quick-actions"><h2>Quick Actions</h2><Link to="/founder/documents">Upload Documents <FounderIcon name="arrow" size={16}/></Link><button type="button" disabled={!startup} onClick={() => setShowPublicPreview((v) => !v)}>{showPublicPreview ? "Hide Public Preview" : "Preview Public Profile"} <FounderIcon name="arrow" size={16}/></button><button type="button" onClick={() => { setEditProfile(true); window.scrollTo({top:0,behavior:"smooth"}); }}>Edit Profile <FounderIcon name="arrow" size={16}/></button><button type="button" onClick={() => { setActiveTab("Company"); setEditCompany(true); }}>Manage Company <FounderIcon name="arrow" size={16}/></button></div>
    </>}

    {activeTab === "Company" && <><section className="ff-founder-card ff-company-edit-card"><div className="ff-card-heading"><h2><FounderIcon name="building" size={22}/>{startup ? "Company Information" : "Add Company Information"}</h2><p>Only fields supported by your company profile are editable.</p></div><form className="ff-founder-form-grid" onSubmit={saveCompany}>
      <label>Company name <input name="name" defaultValue={companyDraft.name} maxLength="160" required/></label><label>Funding stage <select name="stage" defaultValue={companyDraft.stage}><option value="pre_seed">Pre-Seed</option><option value="seed">Seed</option><option value="series_a">Series A</option></select></label><label>Sector / subsector <input name="subsector" defaultValue={companyDraft.subsector} maxLength="80" required/></label><label>Location <input name="geography" defaultValue={companyDraft.geography} maxLength="80" required/></label><label>Target raise (INR crore) <input name="raise_amount" type="number" min="0" step="0.1" defaultValue={companyDraft.raise_amount}/></label><label>Investor visibility <select name="profile_visibility" defaultValue={startup?.profile_visibility || "private"}><option value="private">Private</option><option value="public">Discoverable by investors</option></select></label><label className="full-row">Company summary <textarea name="thesis" rows="4" maxLength="4000" defaultValue={companyDraft.thesis}/></label><button className="button" disabled={saving}>{saving ? "Saving…" : "Save Company"}</button>
    </form><p className="ff-form-note">Saving requires profile-storage consent. Public investor discovery requires its separate consent. No legal entity, founding date, or verification status is inferred.</p>{editCompany && <button type="button" className="ff-text-action" onClick={() => setEditCompany(false)}>Close edit form</button>}</section><FundingHistorySection hasStartup={Boolean(startup)} /><FounderMilestonesSection hasStartup={Boolean(startup)} /></>}
    {activeTab === "Team" && <FounderRecordsTab section="team" title="Team" rows={profileRecords.team} error={profileRecordsError} onSaved={load}/>}
    {activeTab === "Experience" && <FounderRecordsTab section="experience" title="Experience" rows={profileRecords.experience} error={profileRecordsError} onSaved={load}/>}
    {activeTab === "Education" && <FounderRecordsTab section="education" title="Education" rows={profileRecords.education} error={profileRecordsError} onSaved={load}/>}
    {activeTab === "Certifications" && <FounderRecordsTab section="certifications" title="Certifications" rows={profileRecords.certifications} error={profileRecordsError} onSaved={load}/>}
  </main>;
}
