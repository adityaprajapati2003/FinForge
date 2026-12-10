import { useEffect, useState } from "react";
import { jsonRequest, request } from "../../api/client.js";
import ConsentCenter from "../../components/ConsentCenter.jsx";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import PrivacyActions from "../../components/PrivacyActions.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import { InvestorCard, InvestorHeading, InvestorTabs } from "./InvestorUi.jsx";

const sections = ["Account Settings", "Security & Login", "Notifications", "Preferences", "Data & Privacy", "Connected Accounts"];
export default function InvestorSettingsPage() {
  const [active, setActive] = useState(sections[0]);
  const [profile, setProfile] = useState(null);
  const [notifications, setNotifications] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [devicePrefs, setDevicePrefs] = useState(() => { try { return JSON.parse(localStorage.getItem("finforge.investor.preferences") || "{}"); } catch { return {}; } });
  useEffect(() => { Promise.allSettled([request("/investors/me/profile"), request("/notifications")]).then(([p, n]) => { if (p.status === "fulfilled") setProfile(p.value); else setError(p.reason.message); if (n.status === "fulfilled") setNotifications(n.value); }).finally(() => setLoading(false)); }, []);
  async function updateProfile(event) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError(""); setNotice("");
    try { const updated = await request("/investors/me/profile", jsonRequest("PUT", { display_name: form.get("display_name"), contact_data: { ...profile.contact_data, phone: form.get("phone"), location: form.get("location"), investor_type: form.get("investor_type"), investment_focus: form.get("investment_focus"), bio: form.get("bio") } })); setProfile(updated); setNotice("Account settings saved."); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function updatePassword(event) {
    event.preventDefault(); const form = event.currentTarget; const values = new FormData(form); setBusy(true); setError(""); setNotice("");
    if (values.get("new_password") !== values.get("confirm_password")) { setError("New passwords do not match."); setBusy(false); return; }
    try { await request("/auth/password", jsonRequest("PUT", { current_password: values.get("current_password"), new_password: values.get("new_password") })); form.reset(); setNotice("Password updated. Your current session remains active."); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  function saveDevicePrefs(event) { event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget)); localStorage.setItem("finforge.investor.preferences", JSON.stringify(values)); setDevicePrefs(values); setNotice("Preferences saved in this browser only; they are not synced to your FinForge account."); }
  if (loading) return <main className="ff-investor-page"><LoadingInline/></main>;
  return <main className="ff-investor-page">
    <InvestorHeading eyebrow="ACCOUNT" title="Settings" description="Manage your account, security, notifications, and platform preferences."/>
    {error && <ErrorBanner message={error} />}{notice && <p className="inline-notice" role="status">{notice}</p>}
    <InvestorTabs items={sections} active={active} onChange={(item) => { setActive(item); setNotice(""); }} label="Settings sections"/>
    <div className="ff-investor-settings-grid">
      {active === "Account Settings" && <InvestorCard title="Account Settings" icon="user"><p className="ff-investor-subtitle">Update your personal and investor profile information.</p><form className="ff-investor-edit-form" onSubmit={updateProfile}><label>Full Name<input name="display_name" defaultValue={profile?.display_name || ""} required maxLength="120"/></label><label>Email Address<input value={profile?.email || ""} readOnly/><small>Email updates need a verification service that is not configured.</small></label><label>Phone Number<input name="phone" defaultValue={profile?.contact_data?.phone || ""}/></label><label>Location<input name="location" defaultValue={profile?.contact_data?.location || ""}/></label><label>Investor Type<input name="investor_type" defaultValue={profile?.contact_data?.investor_type || ""}/></label><label>Investment Focus<input name="investment_focus" defaultValue={profile?.contact_data?.investment_focus || ""}/></label><label className="ff-investor-full-row">Biography<textarea name="bio" rows="4" maxLength="2000" defaultValue={profile?.contact_data?.bio || ""}/></label><button className="button ff-investor-full-row" disabled={busy}>{busy ? "Saving…" : "Save Changes"}</button></form><p className="ff-investor-source-note">Profile photo upload is not supported by the current API.</p></InvestorCard>}
      {active === "Security & Login" && <><InvestorCard title="Change Password" icon="lock"><form className="ff-investor-edit-form" onSubmit={updatePassword}><label>Current Password<input name="current_password" type="password" autoComplete="current-password" required/></label><label>New Password<input name="new_password" type="password" minLength="12" maxLength="128" autoComplete="new-password" required/></label><label className="ff-investor-full-row">Confirm New Password<input name="confirm_password" type="password" minLength="12" autoComplete="new-password" required/></label><button className="button ff-investor-full-row" disabled={busy}>{busy ? "Updating…" : "Update Password"}</button></form></InvestorCard><InvestorCard title="Security Status" icon="check"><div className="ff-investor-settings-row"><span>Two-Factor Authentication</span><strong>Unavailable · not implemented</strong></div><div className="ff-investor-settings-row"><span>Active Sessions</span><strong>Session management unavailable</strong></div><div className="ff-investor-settings-row"><span>Login History</span><strong>Not recorded by current API</strong></div></InvestorCard></>}
      {active === "Notifications" && <InvestorCard title="Notifications" icon="bell"><p className="ff-investor-subtitle">Your current account notifications.</p>{notifications?.length ? notifications.map((item) => <div className="ff-investor-settings-row" key={item.id}><span><strong>{item.title}</strong><small>{item.body}</small></span><time>{new Date(item.created_at).toLocaleDateString()}</time></div>) : <p className="ff-investor-source-note">No notification records are available. Notification preference controls and push delivery are not implemented.</p>}</InvestorCard>}
      {active === "Preferences" && <InvestorCard title="Preferences" icon="settings"><p className="ff-investor-subtitle">Saved locally in this browser. These preferences do not sync across devices.</p><form className="ff-investor-edit-form" onSubmit={saveDevicePrefs}><label>Theme<select name="theme" defaultValue={devicePrefs.theme || "System"}><option>Light</option><option>Dark</option><option>System</option></select></label><label>Language<select name="language" defaultValue={devicePrefs.language || "English"}><option>English</option><option>English (India)</option></select></label><label>Currency<select name="currency" defaultValue={devicePrefs.currency || "INR (₹)"}><option>INR (₹)</option><option>USD ($)</option></select></label><button className="button ff-investor-full-row">Save on This Device</button></form></InvestorCard>}
      {active === "Data & Privacy" && <><InvestorCard title="Consent & Privacy" icon="lock"><p className="ff-investor-subtitle">Control purpose-specific use of your data.</p><ConsentCenter/></InvestorCard><InvestorCard title="Data & Privacy Actions" icon="layers"><p className="ff-investor-subtitle">Export your account archive or request account deletion.</p><PrivacyActions/></InvestorCard></>}
      {active === "Connected Accounts" && <InvestorCard title="Connected Accounts" icon="layers"><p className="ff-investor-source-note">External account connections and social sign-in management are not configured.</p><div className="ff-investor-settings-row"><span>Google</span><strong>Not connected</strong></div><div className="ff-investor-settings-row"><span>LinkedIn</span><strong>Not connected</strong></div></InvestorCard>}
    </div>
  </main>;
}
