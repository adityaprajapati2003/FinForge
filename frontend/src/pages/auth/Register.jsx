import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FormShell from "../../layouts/FormShell.jsx";

export default function Register() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      await request("/auth/register", jsonRequest("POST", {
        email: form.get("email"), password: form.get("password"), role: form.get("role"),
        consents: [{ purpose: "account_storage", granted: form.get("accountConsent") === "on" }],
      }));
      navigate("/login", { state: { registered: true } });
    } catch (apiError) {
      setError(apiError.message);
    } finally {
      setBusy(false);
    }
  }
  return <FormShell eyebrow="START WITH CLARITY" title="Create your workspace" description="Pick whether you’re raising as a founder or investing—you stay in control of your data.">
    <form onSubmit={submit} className="form-stack">
      <label>Email address<input name="email" type="email" required autoComplete="email" /></label>
      <label>Password<input name="password" type="password" required minLength="12" autoComplete="new-password" /><small>Use at least 12 characters.</small></label>
      <fieldset><legend>I’m here as a</legend><label className="radio-row"><input type="radio" name="role" value="founder" defaultChecked /> Founder</label><label className="radio-row"><input type="radio" name="role" value="investor" /> Investor</label></fieldset>
      <label className="check-row"><input name="accountConsent" type="checkbox" required /> I agree to storing my account details to run this service, and I can export or delete my data anytime.</label>
      {error && <ErrorBanner message={error} />}
      <button className="button button-full" disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
      <p className="form-note">Already have an account? <Link to="/login">Log in</Link></p>
    </form>
  </FormShell>;
}
