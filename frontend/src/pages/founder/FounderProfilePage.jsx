import { useEffect, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FounderIcon from "../../components/FounderIcons.jsx";
import FounderStartupConsentNotice from "../../components/FounderStartupConsentNotice.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import { EMPTY_STARTUP_DRAFT, getMissingStartupConsent, startupDraftFromStartup } from "./startupConsent.js";

const profileTabs = ["Overview", "Company", "Team", "Experience", "Education", "Certifications"];
const supportedContactFields = [
  ["phone", "Phone", "tel"], ["location", "Location", "text"], ["website", "Website", "url"], ["linkedin", "LinkedIn profile", "url"],
];
const safeExternalUrl = (value) => {
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) ? url.href : null; }
  catch { return null; }
};

function CompletionRing({ value }) {
  return <div className="ff-profile-ring" style={{ "--completion": `${value}%` }}><strong>{value}%</strong><small>Profile Complete</small></div>;
}

function UnsupportedTab({ title }) {
  return <section className="ff-founder-card ff-profile-unavailable"><FounderIcon name="info" size={26}/><div><h2>{title} details are not stored yet</h2><p>This account currently has no supported data model for {title.toLowerCase()} records. FinForge does not show sample people, credentials, or history.</p></div></section>;
}

export default function FounderProfilePage() {
  const { setStartupDraft, requiredConsent, setRequiredConsent, refreshOnboarding } = useOutletContext();
  const [profile, setProfile] = useState(null);
  const [email, setEmail] = useState("");
  const [decks, setDecks] = useState([]);
  const [ideaAvailable, setIdeaAvailable] = useState(false);
  const [documentsUnavailable, setDocumentsUnavailable] = useState(false);
  const [activeTab, setActiveTab] = useState("Overview");
  const [editProfile, setEditProfile] = useState(false);
  const [editCompany, setEditCompany] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setError("");
    const [founderResult, accountResult, decksResult, ideaResult] = await Promise.allSettled([
      request("/founders/me/profile"), request("/auth/me"), request("/pitch-decks"), request("/founders/me/startup-idea"),
    ]);
    if (founderResult.status === "rejected") throw founderResult.reason;
    if (accountResult.status === "rejected") throw accountResult.reason;
    const founder = founderResult.value;
    setProfile(founder);
    setEmail(accountResult.value.email);
    setDecks(decksResult.status === "fulfilled" ? decksResult.value || [] : []);
    setIdeaAvailable(ideaResult.status === "fulfilled" && Boolean(ideaResult.value?.available));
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
        <div className="ff-profile-avatar" aria-label={`${profile.display_name || "Founder"} profile initials`}>{initials}</div>
        <div className="ff-profile-identity"><h2>{profile.display_name || "Your name"}</h2><p>Founder{startup ? ` · ${startup.name}` : ""}</p>
          <div className="ff-profile-contact"><span><FounderIcon name="info" size={17}/>{contact.location || "Location not added"}</span><span><FounderIcon name="mail" size={17}/>{email}</span>{contact.phone && <span><FounderIcon name="phone" size={17}/>{contact.phone}</span>}</div>
          <div className="ff-profile-socials">{[["in", contact.linkedin],["gh", contact.github],["X", contact.x],["ig", contact.instagram]].map(([label,value]) => { const url = safeExternalUrl(value); return url ? <a href={url} key={label} target="_blank" rel="noreferrer" aria-label={label}>{label}</a> : <span key={label} aria-label={`${label} not provided`}>{label}</span>; })}</div>
        </div>
        <button type="button" className="ff-outline-action" onClick={() => { setActiveTab("Overview"); setEditProfile((value) => !value); }}>{editProfile ? "Cancel Edit" : "Edit Profile"}</button>
      </section>
      <section className="ff-founder-card ff-completion-card"><div className="ff-card-heading"><h2><FounderIcon name="check" size={22}/>Profile Completion</h2></div><div className="ff-completion-layout"><CompletionRing value={completion}/><ul>{[["Personal Details",Boolean(profile.display_name?.trim() && email)],["Company Details",Boolean(startup?.name && startup?.subsector && startup?.geography)],["Additional Contact",Boolean(contact.phone || contact.location || contact.website || contact.linkedin)],["Documents",documentsUnavailable ? null : decks.length>0||ideaAvailable]].map(([label,done])=><li key={label}><span className={done ? "is-done" : ""}>{done ? <FounderIcon name="check" size={13}/> : ""}</span>{label}{done === null && <small> Status unavailable</small>}</li>)}</ul></div></section>
    </div>

    {editProfile && <section className="ff-founder-card ff-profile-edit"><div className="ff-card-heading"><h2><FounderIcon name="user" size={22}/>Edit Personal Details</h2><p>Profile photo upload and public profile publishing are not configured.</p></div><form className="ff-founder-form-grid" onSubmit={saveFounder}><label>Full name <input name="display_name" defaultValue={profile.display_name || ""} maxLength="120" required/></label><label>Email address <input value={email} readOnly/><small>Email verification service is not configured.</small></label>{supportedContactFields.map(([key,label,type])=><label key={key}>{label}<input name={key} type={type} defaultValue={contact[key] || ""} maxLength="300"/></label>)}<button className="button" disabled={saving}>{saving ? "Saving…" : "Save Profile"}</button></form></section>}

    <nav className="ff-profile-tabs" aria-label="Founder profile sections" role="tablist">{profileTabs.map((tab) => <button type="button" role="tab" aria-selected={activeTab===tab} className={activeTab===tab ? "is-active" : ""} key={tab} onClick={() => setActiveTab(tab)}>{tab}</button>)}</nav>

    {activeTab === "Overview" && <>
      <div className="ff-profile-overview-grid">
        <section className="ff-founder-card ff-about-card"><div className="ff-card-heading"><h2><FounderIcon name="user" size={21}/>About Me</h2><button className="ff-text-action" onClick={() => setEditProfile(true)}>Edit</button></div><p>{contact.bio || "No biography has been saved. Biography editing is not yet supported by this profile API."}</p><div className="ff-profile-tags">{startup ? [startup.subsector, startup.stage.replaceAll("_"," ")].map((tag) => <span key={tag}>{tag}</span>) : <small>No company interests added.</small>}</div></section>
        <section className="ff-founder-card ff-experience-stats"><h2><FounderIcon name="building" size={21}/>Experience &amp; Company</h2><div className="ff-stat-quad"><div><strong>{contact.years_experience || "—"}</strong><small>Years Experience</small></div><div><strong>{startup ? "1" : "—"}</strong><small>Startup Profile</small></div><div><strong>{contact.team_size || "—"}</strong><small>Team Size</small></div><div><strong>{startup?.founded_year || "—"}</strong><small>Founded</small></div></div><p>Only values saved in your account are shown.</p></section>
        <section className="ff-founder-card ff-highlight-card"><h2><FounderIcon name="check" size={21}/>Key Highlights</h2><p>{contact.highlights || "No founder highlights have been saved."}</p><small>Achievements are not inferred from company metrics.</small></section>
        <section className="ff-founder-card ff-expertise-card"><h2><FounderIcon name="chart" size={21}/>Areas of Expertise</h2><p className="ff-profile-tags">{contact.expertise ? String(contact.expertise).split(",").map((item) => <span key={item}>{item.trim()}</span>) : <small>No expertise tags have been saved.</small>}</p></section>
      </div>
      <section className="ff-founder-card ff-public-profile-card"><h2><FounderIcon name="compass" size={21}/>Public Profile</h2><p>A public founder-profile page and privacy visibility settings are not available yet. Your private email and phone are not published here.</p></section>
      <div className="ff-profile-quick-actions"><h2>Quick Actions</h2><Link to="/founder/documents">Upload Documents <FounderIcon name="arrow" size={16}/></Link><button type="button" disabled title="Public profile preview is not configured">Preview Public Profile · Unavailable</button><button type="button" onClick={() => { setEditProfile(true); window.scrollTo({top:0,behavior:"smooth"}); }}>Edit Profile <FounderIcon name="arrow" size={16}/></button><button type="button" onClick={() => { setActiveTab("Company"); setEditCompany(true); }}>Manage Company <FounderIcon name="arrow" size={16}/></button></div>
    </>}

    {activeTab === "Company" && <section className="ff-founder-card ff-company-edit-card"><div className="ff-card-heading"><h2><FounderIcon name="building" size={22}/>{startup ? "Company Information" : "Add Company Information"}</h2><p>Only fields supported by your company profile are editable.</p></div><form className="ff-founder-form-grid" onSubmit={saveCompany}>
      <label>Company name <input name="name" defaultValue={companyDraft.name} maxLength="160" required/></label><label>Funding stage <select name="stage" defaultValue={companyDraft.stage}><option value="pre_seed">Pre-Seed</option><option value="seed">Seed</option><option value="series_a">Series A</option></select></label><label>Sector / subsector <input name="subsector" defaultValue={companyDraft.subsector} maxLength="80" required/></label><label>Location <input name="geography" defaultValue={companyDraft.geography} maxLength="80" required/></label><label>Target raise (INR crore) <input name="raise_amount" type="number" min="0" step="0.1" defaultValue={companyDraft.raise_amount}/></label><label>Investor visibility <select name="profile_visibility" defaultValue={startup?.profile_visibility || "private"}><option value="private">Private</option><option value="public">Discoverable by investors</option></select></label><label className="full-row">Company summary <textarea name="thesis" rows="4" maxLength="4000" defaultValue={companyDraft.thesis}/></label><button className="button" disabled={saving}>{saving ? "Saving…" : "Save Company"}</button>
    </form><p className="ff-form-note">Saving requires profile-storage consent. Public investor discovery requires its separate consent. No legal entity, founding date, or verification status is inferred.</p>{editCompany && <button type="button" className="ff-text-action" onClick={() => setEditCompany(false)}>Close edit form</button>}</section>}
    {activeTab === "Team" && <UnsupportedTab title="Team"/>}
    {activeTab === "Experience" && <UnsupportedTab title="Experience"/>}
    {activeTab === "Education" && <UnsupportedTab title="Education"/>}
    {activeTab === "Certifications" && <UnsupportedTab title="Certifications"/>}
  </main>;
}
