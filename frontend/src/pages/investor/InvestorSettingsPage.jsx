import { useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import ConsentCenter from "../../components/ConsentCenter.jsx";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FounderIcon from "../../components/FounderIcons.jsx";
import PrivacyActions from "../../components/PrivacyActions.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import { InvestorCard, InvestorHeading } from "./InvestorUi.jsx";
import { applyInvestorTheme } from "./investorTheme.js";

const navItems = [
  ["Account Settings", "user"],
  ["Security & Login", "lock"],
  ["Notifications", "bell"],
  ["Preferences", "settings"],
  ["Data & Privacy", "layers"],
  ["Connected Accounts", "compass"],
  ["About FinForge", "info"],
];

export default function InvestorSettingsPage() {
  const outlet = useOutletContext() || {};
  const { photoUrl, refreshPhoto } = outlet;
  const photoInputRef = useRef(null);
  const [active, setActive] = useState("Account Settings");
  const [profile, setProfile] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [notifPrefs, setNotifPrefs] = useState([]);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [devicePrefs, setDevicePrefs] = useState({ theme: "Light", language: "English", currency: "INR" });
  const [bioDraft, setBioDraft] = useState("");
  const [formKey, setFormKey] = useState(0);

  useEffect(() => {
    Promise.allSettled([
      request("/investors/me/profile"),
      request("/notifications"),
      request("/notifications/preferences"),
      request("/investors/me/account-preferences"),
    ])
      .then(([p, n, np, prefs]) => {
        if (p.status === "fulfilled") {
          setProfile(p.value);
          setBioDraft(p.value?.contact_data?.bio || "");
        } else {
          setError(p.reason.message);
        }
        if (n.status === "fulfilled" && Array.isArray(n.value)) setNotifications(n.value);
        if (np.status === "fulfilled" && np.value) {
          setNotifPrefs(Array.isArray(np.value.items) ? np.value.items : []);
          setSmtpConfigured(Boolean(np.value.email_delivery_configured));
        }
        if (prefs.status === "fulfilled" && prefs.value) {
          setDevicePrefs(prefs.value);
          if (prefs.value?.theme) applyInvestorTheme(prefs.value.theme);
        } else if (prefs.status === "rejected") {
          setError((current) => [current, prefs.reason.message].filter(Boolean).join(" "));
        }
      })
      .finally(() => setLoading(false));
  }, []);

  async function updateProfile(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await request(
        "/investors/me/profile",
        jsonRequest("PUT", {
          display_name: form.get("display_name"),
          contact_data: {
            ...profile?.contact_data,
            phone: form.get("phone"),
            location: form.get("location"),
            investor_type: form.get("investor_type"),
            investment_focus: form.get("investment_focus"),
            bio: form.get("bio"),
          },
        }),
      );
      setProfile(updated);
      setBioDraft(updated?.contact_data?.bio || "");
      setNotice("Account settings saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadPhoto(file) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("Profile photo must be 2 MB or smaller.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const payload = new FormData();
      payload.append("file", file);
      await request("/investors/me/profile-photo", { method: "POST", body: payload });
      setProfile((prev) => (prev ? { ...prev, has_profile_photo: true } : prev));
      if (refreshPhoto) await refreshPhoto();
      setNotice("Profile photo updated.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function removePhoto() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request("/investors/me/profile-photo", { method: "DELETE" });
      setProfile((prev) => (prev ? { ...prev, has_profile_photo: false } : prev));
      if (refreshPhoto) await refreshPhoto();
      setNotice("Profile photo removed.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function updatePassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setError("");
    setNotice("");
    if (values.get("new_password") !== values.get("confirm_password")) {
      setError("New passwords do not match.");
      setBusy(false);
      return;
    }
    try {
      await request(
        "/auth/password",
        jsonRequest("PUT", {
          current_password: values.get("current_password"),
          new_password: values.get("new_password"),
        }),
      );
      form.reset();
      setNotice("Password updated. Please sign in again with your new password.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function persistPrefs(nextPrefs) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await request(
        "/investors/me/account-preferences",
        jsonRequest("PUT", {
          theme: nextPrefs.theme,
          language: nextPrefs.language,
          currency: nextPrefs.currency === "USD ($)" || nextPrefs.currency === "USD" ? "USD" : "INR",
        }),
      );
      setDevicePrefs(saved);
      if (saved?.theme) applyInvestorTheme(saved.theme);
      setNotice("Preferences saved to your FinForge account.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleNotifPref(category, field, nextValue) {
    const current = notifPrefs.find((r) => r.category === category) || { category, in_app_enabled: true, email_enabled: false };
    const payload = {
      in_app_enabled: field === "in_app_enabled" ? nextValue : Boolean(current.in_app_enabled),
      email_enabled: field === "email_enabled" ? nextValue : Boolean(current.email_enabled),
    };
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await request(`/notifications/preferences/${encodeURIComponent(category)}`, jsonRequest("PUT", payload));
      setNotifPrefs((rows) => {
        const exists = rows.some((r) => r.category === category);
        return exists ? rows.map((r) => (r.category === category ? updated : r)) : [...rows, updated];
      });
      setNotice(`Notification preference for ${category.replaceAll("_", " ")} saved.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function markNotificationRead(id) {
    try {
      await request(`/notifications/${id}/read`, { method: "PATCH" });
      setNotifications((rows) => rows.map((item) => (item.id === id ? { ...item, read: true } : item)));
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) {
    return (
      <main className="ff-investor-page">
        <LoadingInline />
      </main>
    );
  }

  const displayName = profile?.display_name || "Investor";
  const initial = displayName.trim().slice(0, 1).toUpperCase() || "I";
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <main className="ff-investor-page">
      <InvestorHeading
        eyebrow="Investor Dashboard > Settings"
        title="Settings"
        description="Manage your account, security, notifications, and platform preferences."
      />
      {error && <ErrorBanner message={error} />}
      {notice && <p className="inline-notice" role="status">{notice}</p>}

      <section className="ff-investor-settings-bento">
        <nav className="ff-investor-settings-rail" aria-label="Settings sections">
          {navItems.map(([label, icon]) => (
            <button
              key={label}
              type="button"
              className={active === label ? "is-active" : ""}
              onClick={() => {
                setActive(label);
                setNotice("");
              }}
            >
              <FounderIcon name={icon} size={17} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="ff-investor-settings-main">
          {active === "Account Settings" && (
            <InvestorCard title="Account Settings" icon="user">
              <p className="ff-investor-subtitle">Update your personal and investor profile information.</p>
              <div className="ff-investor-settings-identity">
                <div className="ff-investor-profile-avatar-wrap">
                  <div className="ff-investor-profile-avatar">
                    {photoUrl ? <img src={photoUrl} alt={`${displayName} profile`} className="ff-investor-avatar-img" /> : initial}
                  </div>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    style={{ display: "none" }}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      uploadPhoto(file);
                    }}
                  />
                  <button
                    type="button"
                    className="ff-investor-avatar-cam"
                    title="Upload or change profile photo"
                    aria-label="Upload or change profile photo"
                    disabled={busy}
                    onClick={() => photoInputRef.current?.click()}
                  >
                    📷
                  </button>
                </div>
                <div>
                  <strong>{displayName}</strong>
                  <small>Investor</small>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                    <span className="ff-investor-status-pill">
                      {profile?.email_verified ? "Verified Investor" : "Email Unverified"}
                    </span>
                    <button type="button" className="ff-investor-inline-button" disabled={busy} onClick={() => photoInputRef.current?.click()}>
                      {photoUrl || profile?.has_profile_photo ? "Change Photo" : "Upload Photo"}
                    </button>
                    {(photoUrl || profile?.has_profile_photo) && (
                      <button type="button" className="ff-investor-inline-button" disabled={busy} onClick={removePhoto}>
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <form key={formKey} className="ff-investor-edit-form" onSubmit={updateProfile}>
                <label>
                  Full Name *
                  <input name="display_name" defaultValue={profile?.display_name || ""} required maxLength="120" />
                </label>
                <label>
                  Investor Type
                  <input name="investor_type" defaultValue={profile?.contact_data?.investor_type || ""} placeholder="Angel Investor" />
                </label>
                <label>
                  Email Address *
                  <input value={profile?.email || ""} readOnly />
                </label>
                <label>
                  Phone Number
                  <input name="phone" defaultValue={profile?.contact_data?.phone || ""} placeholder="+91 ..." />
                </label>
                <label>
                  Location
                  <input name="location" defaultValue={profile?.contact_data?.location || ""} placeholder="City, Country" />
                </label>
                <label>
                  Investment Focus
                  <input name="investment_focus" defaultValue={profile?.contact_data?.investment_focus || ""} placeholder="FinTech, SaaS" />
                </label>
                <label className="ff-investor-full-row">
                  Bio
                  <textarea
                    name="bio"
                    rows="4"
                    maxLength="2000"
                    value={bioDraft}
                    onChange={(e) => setBioDraft(e.target.value)}
                  />
                  <small className="ff-investor-char-count">{bioDraft.length} / 2000</small>
                </label>
                <div className="ff-investor-full-row ff-investor-form-actions">
                  <button
                    type="button"
                    className="button button-outline"
                    onClick={() => {
                      setBioDraft(profile?.contact_data?.bio || "");
                      setFormKey((k) => k + 1);
                    }}
                  >
                    Discard Changes
                  </button>
                  <button className="button ff-investor-green-btn" disabled={busy}>
                    {busy ? "Saving…" : "Save Changes"}
                  </button>
                </div>
              </form>
            </InvestorCard>
          )}

          {active === "Security & Login" && (
            <InvestorCard title="Change Password" icon="lock">
              <form className="ff-investor-edit-form" onSubmit={updatePassword}>
                <label className="ff-investor-full-row">
                  Current Password
                  <input name="current_password" type="password" autoComplete="current-password" required />
                </label>
                <label>
                  New Password
                  <input name="new_password" type="password" minLength="12" maxLength="128" autoComplete="new-password" required />
                </label>
                <label>
                  Confirm New Password
                  <input name="confirm_password" type="password" minLength="12" autoComplete="new-password" required />
                </label>
                <button className="button ff-investor-green-btn ff-investor-full-row" disabled={busy}>
                  {busy ? "Updating…" : "Update Password"}
                </button>
              </form>
            </InvestorCard>
          )}

          {active === "Notifications" && (
            <InvestorCard title="Notifications & Delivery Preferences" icon="bell">
              <p className="ff-investor-subtitle">Manage persisted email notification preferences and mark notifications read.</p>
              <div className="ff-investor-settings-mini-list" style={{ marginBottom: 14 }}>
                {["account_security", "documents", "matching", "support", "product_updates"].map((cat) => {
                  const pref = notifPrefs.find((p) => p.category === cat) || { category: cat, in_app_enabled: true, email_enabled: false };
                  return (
                    <div key={cat} className="ff-investor-settings-row">
                      <span>
                        <strong style={{ textTransform: "capitalize" }}>{cat.replaceAll("_", " ")}</strong>
                        <small>{smtpConfigured ? "In-app & email alerts" : "In-app alerts active · email requires SMTP config"}</small>
                      </span>
                      <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                        <label style={{ display: "inline-flex", gap: "4px", alignItems: "center", fontSize: "0.78rem" }}>
                          <input
                            type="checkbox"
                            checked={Boolean(pref.in_app_enabled)}
                            disabled={busy}
                            onChange={(e) => toggleNotifPref(cat, "in_app_enabled", e.target.checked)}
                          />
                          In-app
                        </label>
                        <label style={{ display: "inline-flex", gap: "4px", alignItems: "center", fontSize: "0.78rem" }}>
                          <input
                            type="checkbox"
                            checked={Boolean(pref.email_enabled)}
                            disabled={busy}
                            onChange={(e) => toggleNotifPref(cat, "email_enabled", e.target.checked)}
                          />
                          Email
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="ff-investor-source-note">Browser push notifications require VAPID keys and a service worker (not configured).</p>
              {notifications.length ? (
                notifications.map((item) => (
                  <div className="ff-investor-settings-row" key={item.id}>
                    <span>
                      <strong>{item.title}</strong>
                      <small>{item.body}</small>
                    </span>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <time>{new Date(item.created_at).toLocaleDateString()}</time>
                      {!item.read && (
                        <button type="button" className="ff-investor-inline-button" onClick={() => markNotificationRead(item.id)}>
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <p className="ff-investor-source-note">No notifications recorded yet.</p>
              )}
            </InvestorCard>
          )}

          {active === "Preferences" && (
            <InvestorCard title="Preferences" icon="settings">
              <p className="ff-investor-subtitle">Saved to your FinForge account and applied across the workspace.</p>
              <form
                className="ff-investor-edit-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const values = Object.fromEntries(new FormData(e.currentTarget));
                  persistPrefs(values);
                }}
              >
                <label>
                  Theme
                  <select
                    name="theme"
                    value={devicePrefs.theme || "Light"}
                    onChange={(e) => {
                      const nextTheme = e.target.value;
                      setDevicePrefs((prev) => ({ ...prev, theme: nextTheme }));
                      applyInvestorTheme(nextTheme);
                    }}
                  >
                    <option value="Light">Light</option>
                    <option value="Dark">Dark</option>
                    <option value="System">System</option>
                  </select>
                </label>
                <label>
                  Language
                  <select name="language" defaultValue={devicePrefs.language || "English"}>
                    <option value="English">English</option>
                    <option value="Hindi">Hindi (हिन्दी)</option>
                  </select>
                </label>
                <label className="ff-investor-full-row">
                  Currency (Canonical storage is INR)
                  <select name="currency" defaultValue={devicePrefs.currency === "USD" ? "USD ($)" : "INR (₹)"}>
                    <option>INR (₹)</option>
                    <option>USD ($)</option>
                  </select>
                </label>
                <button className="button ff-investor-green-btn ff-investor-full-row" disabled={busy}>
                  Save Preferences
                </button>
              </form>
            </InvestorCard>
          )}

          {active === "Data & Privacy" && (
            <div className="ff-investor-doc-upload-stack">
              <InvestorCard title="Consent & Privacy" icon="lock">
                <p className="ff-investor-subtitle">Control purpose-specific use of your data.</p>
                <ConsentCenter />
              </InvestorCard>
              <InvestorCard title="Data & Privacy Actions" icon="layers">
                <p className="ff-investor-subtitle">Export your account archive or request account deletion.</p>
                <PrivacyActions />
              </InvestorCard>
            </div>
          )}

          {active === "Connected Accounts" && (
            <InvestorCard title="Connected Accounts" icon="compass">
              <p className="ff-investor-source-note">
                Google and LinkedIn OAuth credentials are not configured in this environment. Configure provider client IDs, secrets, and redirect URIs to enable linking.
              </p>
              <div className="ff-investor-settings-row">
                <span>Google</span>
                <strong>Not connected (OAuth unconfigured)</strong>
              </div>
              <div className="ff-investor-settings-row">
                <span>LinkedIn</span>
                <strong>Not connected (OAuth unconfigured)</strong>
              </div>
            </InvestorCard>
          )}

          {active === "About FinForge" && (
            <InvestorCard title="About FinForge" icon="info">
              <p className="ff-investor-source-note">
                FinForge Investor Workspace uses PostgreSQL, MongoDB, Redis, and Celery to manage consented startup discovery, private diligence, and portfolio tracking.
              </p>
            </InvestorCard>
          )}
        </div>

        <aside className="ff-investor-settings-side">
          <InvestorCard
            title="Security & Login"
            icon="check"
            action={
              <button type="button" className="ff-investor-text-link ff-investor-link-btn" onClick={() => setActive("Security & Login")}>
                Manage →
              </button>
            }
          >
            <div className="ff-investor-settings-mini-list">
              <div><strong>Password</strong><small>Update your password regularly</small></div>
              <div><strong>Two-Factor Authentication</strong><small>Unavailable · not implemented</small></div>
              <div><strong>Login Sessions</strong><small>Token revocation active on password change</small></div>
            </div>
          </InvestorCard>

          <InvestorCard
            title="Notifications"
            icon="bell"
            action={
              <button type="button" className="ff-investor-text-link ff-investor-link-btn" onClick={() => setActive("Notifications")}>
                Manage →
              </button>
            }
          >
            <div className="ff-investor-settings-mini-list">
              <div><strong>Account Notifications</strong><small>{notifications.length} total · {unreadCount} unread</small></div>
              <div><strong>Email Preferences</strong><small>Persisted per category via API</small></div>
            </div>
          </InvestorCard>

          <InvestorCard
            title="Preferences"
            icon="settings"
            action={
              <button type="button" className="ff-investor-text-link ff-investor-link-btn" onClick={() => setActive("Preferences")}>
                Manage →
              </button>
            }
          >
            <div className="ff-investor-pref-quick">
              <div className="ff-investor-pref-row">
                <span>Theme</span>
                <div className="ff-investor-seg-pills">
                  {["Light", "Dark", "System"].map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={(devicePrefs.theme || "Light").toLowerCase() === t.toLowerCase() ? "is-active" : ""}
                      onClick={() => persistPrefs({ ...devicePrefs, theme: t })}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div className="ff-investor-pref-row">
                <span>Language</span>
                <strong>{devicePrefs.language || "English"}</strong>
              </div>
              <div className="ff-investor-pref-row">
                <span>Currency</span>
                <strong>{devicePrefs.currency === "USD" ? "USD ($)" : "INR (₹)"}</strong>
              </div>
            </div>
          </InvestorCard>

          <InvestorCard
            title="Data & Privacy"
            icon="layers"
            action={
              <button type="button" className="ff-investor-text-link ff-investor-link-btn" onClick={() => setActive("Data & Privacy")}>
                Manage →
              </button>
            }
          >
            <p className="ff-investor-source-note">Control your data, privacy, and account actions.</p>
          </InvestorCard>
        </aside>
      </section>
    </main>
  );
}
