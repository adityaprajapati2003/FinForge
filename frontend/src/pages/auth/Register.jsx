import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import AuthLayout, { AuthIcon } from "../../components/AuthLayout.jsx";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { validateRegistration } from "./authValidation.js";

export default function Register() {
  const location = useLocation();
  const navigate = useNavigate();
  const initialRole = new URLSearchParams(location.search).get("role") === "founder" ? "founder" : "investor";
  const [values, setValues] = useState({ displayName: "", email: "", password: "", confirmPassword: "", role: initialRole, accountConsent: false, productUpdates: false, investorMatching: false, investorDiscovery: false, investorProfileSharing: false, companyDataStorage: false });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);

  function update(event) {
    const { name, type, checked, value } = event.target;
    const next = { ...values, [name]: type === "checkbox" ? checked : value };
    setValues(next);
    if (touched[name]) setErrors(validateRegistration(next));
    if (serverError) setServerError("");
  }

  function blurField(name) {
    setTouched((current) => ({ ...current, [name]: true }));
    setErrors(validateRegistration(values));
  }

  function fieldError(name) {
    return touched[name] ? errors[name] : "";
  }

  async function submit(event) {
    event.preventDefault();
    const nextErrors = validateRegistration(values);
    setErrors(nextErrors);
    setTouched({ displayName: true, email: true, password: true, confirmPassword: true, role: true, accountConsent: true });
    setServerError("");
    if (Object.keys(nextErrors).length) return;

    setBusy(true);
    try {
      const registration = await request("/auth/register", jsonRequest("POST", {
        display_name: values.displayName.trim(),
        email: values.email.trim(),
        password: values.password,
        role: values.role,
        consents: [
          { purpose: "account_storage", granted: values.accountConsent },
          { purpose: "product_updates", granted: values.productUpdates },
          ...(values.role === "investor" ? [
            { purpose: "investor_matching", granted: values.investorMatching },
            { purpose: "investor_discovery", granted: values.investorDiscovery },
            { purpose: "investor_profile_sharing", granted: values.investorProfileSharing },
            { purpose: "company_data_storage", granted: values.companyDataStorage },
          ] : []),
        ],
      }));
      navigate("/verify-email", { replace: true, state: { email: values.email.trim(), deliveryUnavailable: registration.verification_email_status === "unavailable" } });
    } catch (apiError) {
      setServerError(apiError.message || "We couldn’t create your account. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <AuthLayout mode="signup">
    <div className="ff-auth-card ff-auth-signup-card">
      <div className="ff-auth-segmented" aria-label="Authentication pages"><Link className="is-selected" to="/register">Create Account</Link><Link to="/login">Log In</Link></div>
      <p className="ff-auth-eyebrow">START WITH CLARITY</p>
      <h2>Create your FinForge account</h2>
      <p className="ff-auth-description">Join as an investor to discover, evaluate, and invest in promising startups.</p>
      <form className="ff-auth-form ff-auth-register-form" onSubmit={submit} noValidate>
        <label className="ff-auth-field">
          <span>Full Name <b>*</b></span>
          <span className="ff-auth-input-wrap"><AuthIcon name="person"/><input name="displayName" type="text" autoComplete="name" maxLength={120} placeholder="Enter your full name" value={values.displayName} onChange={update} onBlur={()=>blurField("displayName")} aria-invalid={Boolean(fieldError("displayName"))} aria-describedby={fieldError("displayName") ? "signup-name-error" : undefined}/></span>
          {fieldError("displayName") && <small id="signup-name-error" className="ff-auth-field-error">{fieldError("displayName")}</small>}
        </label>
        <label className="ff-auth-field">
          <span>Email Address <b>*</b></span>
          <span className="ff-auth-input-wrap"><AuthIcon name="mail"/><input name="email" type="email" autoComplete="email" maxLength={320} placeholder="Enter your email address" value={values.email} onChange={update} onBlur={()=>blurField("email")} aria-invalid={Boolean(fieldError("email"))} aria-describedby={fieldError("email") ? "signup-email-error" : undefined}/></span>
          {fieldError("email") && <small id="signup-email-error" className="ff-auth-field-error">{fieldError("email")}</small>}
        </label>
        <label className="ff-auth-field">
          <span>Password <b>*</b></span>
          <span className="ff-auth-input-wrap"><AuthIcon name="lock"/><input name="password" type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={12} maxLength={128} placeholder="Create a password" value={values.password} onChange={update} onBlur={()=>blurField("password")} aria-invalid={Boolean(fieldError("password"))} aria-describedby="signup-password-help"/><button type="button" className="ff-auth-reveal" onClick={()=>setShowPassword((visible)=>!visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}><AuthIcon name={showPassword ? "eyeOff" : "eye"} size={21}/></button></span>
          {fieldError("password")
            ? <small id="signup-password-help" className="ff-auth-field-error">{fieldError("password")}</small>
            : <small id="signup-password-help">Use at least 12 characters.</small>}
        </label>
        <label className="ff-auth-field">
          <span>Confirm Password <b>*</b></span>
          <span className="ff-auth-input-wrap"><AuthIcon name="lock"/><input name="confirmPassword" type={showConfirmPassword ? "text" : "password"} autoComplete="new-password" placeholder="Confirm your password" value={values.confirmPassword} onChange={update} onBlur={()=>blurField("confirmPassword")} aria-invalid={Boolean(fieldError("confirmPassword"))} aria-describedby={fieldError("confirmPassword") ? "signup-confirm-error" : undefined}/><button type="button" className="ff-auth-reveal" onClick={()=>setShowConfirmPassword((visible)=>!visible)} aria-label={showConfirmPassword ? "Hide confirmation password" : "Show confirmation password"} aria-pressed={showConfirmPassword}><AuthIcon name={showConfirmPassword ? "eyeOff" : "eye"} size={21}/></button></span>
          {fieldError("confirmPassword") && <small id="signup-confirm-error" className="ff-auth-field-error">{fieldError("confirmPassword")}</small>}
        </label>

        <fieldset className="ff-auth-role-fieldset">
          <legend>I’m here as a <b>*</b></legend>
          <div className="ff-auth-role-grid">
            <label className={`ff-auth-role-card ${values.role === "founder" ? "is-selected" : ""}`}><input type="radio" name="role" value="founder" checked={values.role === "founder"} onChange={update}/><span className="ff-auth-radio"/><AuthIcon name="rocket" size={27} className="ff-auth-role-icon-svg"/><span><strong>Founder</strong><small>Raise capital for my startup</small></span></label>
            <label className={`ff-auth-role-card ${values.role === "investor" ? "is-selected" : ""}`}><input type="radio" name="role" value="investor" checked={values.role === "investor"} onChange={update}/><span className="ff-auth-radio"/><AuthIcon name="layers" size={28} className="ff-auth-role-icon-svg"/><span><strong>Investor</strong><small>Discover and invest in startups</small></span></label>
          </div>
          {fieldError("role") && <small className="ff-auth-field-error">{fieldError("role")}</small>}
        </fieldset>

        <div className="ff-auth-consents">
          <label className="ff-auth-check-row"><input type="checkbox" name="accountConsent" checked={values.accountConsent} onChange={update} onBlur={()=>blurField("accountConsent")}/><span>I consent to FinForge storing my account data to provide this service. <b>*</b></span></label>
          {fieldError("accountConsent") && <small className="ff-auth-field-error">{fieldError("accountConsent")}</small>}
          <label className="ff-auth-check-row ff-auth-check-optional"><input type="checkbox" name="productUpdates" checked={values.productUpdates} onChange={update}/><span>I consent to use of my email for product updates and platform news (optional).</span></label>
          <small className="ff-auth-consent-note">This records your preference; email delivery is not currently configured.</small>
          {values.role === "investor" && <div className="ff-auth-optional-box">
            <p className="ff-auth-consent-note">Optional investor permissions (recorded only when selected):</p>
            <label className="ff-auth-check-row ff-auth-check-optional"><input type="checkbox" name="investorMatching" checked={values.investorMatching} onChange={update}/><span>Allow FinForge to compare my saved investment preferences with eligible public startup profiles (optional).</span></label>
            <label className="ff-auth-check-row ff-auth-check-optional"><input type="checkbox" name="investorDiscovery" checked={values.investorDiscovery} onChange={update}/><span>Allow me to browse startup profiles whose founders have consented to discovery (optional).</span></label>
            <label className="ff-auth-check-row ff-auth-check-optional"><input type="checkbox" name="investorProfileSharing" checked={values.investorProfileSharing} onChange={update}/><span>Allow founders of compatible startups to see my display name, organization, and investment preferences (optional; contact details are not shared).</span></label>
            <label className="ff-auth-check-row ff-auth-check-optional"><input type="checkbox" name="companyDataStorage" checked={values.companyDataStorage} onChange={update}/><span>Allow secure storage of company documents and operating evidence that I upload (optional).</span></label>
          </div>}
        </div>

        {serverError && <ErrorBanner message={serverError}/>}
        <button className="ff-auth-submit" disabled={busy} type="submit">{busy ? <><span className="ff-auth-spinner"/> Creating account…</> : <>Create Account <AuthIcon name="arrow" size={21}/></>}</button>
      </form>
      <div className="ff-auth-divider"><span>Or sign up with</span></div>
      <p className="ff-auth-provider-note">Social sign-up (Google, LinkedIn, GitHub) is not configured for this workspace.</p>
      <p className="ff-auth-footer-copy">Already have an account? <Link to="/login">Log In</Link></p>
    </div>
  </AuthLayout>;
}
