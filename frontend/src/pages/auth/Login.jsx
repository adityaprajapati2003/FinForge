import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import { AuthIcon } from "../../components/AuthLayout.jsx";
import AuthLayout from "../../components/AuthLayout.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { workspacePathForRole } from "./authValidation.js";

export default function Login() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [forgotNotice, setForgotNotice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setSubmitted(true);
    setError("");
    const nextErrors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) nextErrors.email = "Enter a valid email address.";
    if (!password) nextErrors.password = "Enter your password.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setBusy(true);
    try {
      const result = await request("/auth/token", jsonRequest("POST", {
        email: email.trim(), password,
      }));
      const destination = workspacePathForRole(result.role);
      if (!destination || !result.access_token) throw new Error("The sign-in response was incomplete. Please try again.");
      auth.signIn(result.access_token, result.role);
      navigate(destination, { replace: true });
    } catch (apiError) {
      setError(apiError.message || "We couldn’t sign you in. Check your details and try again.");
    } finally {
      setBusy(false);
    }
  }

  function updateEmail(value) {
    setEmail(value);
    if (submitted) setErrors((current) => ({ ...current, email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? "" : "Enter a valid email address." }));
  }

  return <AuthLayout mode="login">
    <div className="ff-auth-card ff-auth-login-card">
      <p className="ff-auth-eyebrow">WELCOME BACK</p>
      <h2>Log in to FinForge</h2>
      <p className="ff-auth-description">Access your investor workspace and portfolio.</p>
      {location.state?.registered && <p className="ff-auth-success" role="status"><AuthIcon name="check" size={17}/> Account created. Log in to continue.</p>}
      <form className="ff-auth-form" onSubmit={submit} noValidate>
        <label className="ff-auth-field">
          <span>Email address</span>
          <span className="ff-auth-input-wrap"><AuthIcon name="mail"/><input name="email" type="email" autoComplete="email" placeholder="Enter your email address" value={email} onChange={(event)=>updateEmail(event.target.value)} onBlur={()=>{setSubmitted(true); if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))setErrors((current)=>({...current,email:"Enter a valid email address."}));}} aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "login-email-error" : undefined}/></span>
          {errors.email && <small id="login-email-error" className="ff-auth-field-error">{errors.email}</small>}
        </label>
        <label className="ff-auth-field">
          <span className="ff-auth-field-head"><span>Password</span><button type="button" className="ff-auth-forgot" onClick={()=>setForgotNotice((v)=>!v)}>Forgot password?</button></span>
          <span className="ff-auth-input-wrap"><AuthIcon name="lock"/><input name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(event)=>{setPassword(event.target.value);if(submitted)setErrors((current)=>({...current,password:event.target.value?"":"Enter your password."}));}} onBlur={()=>{setSubmitted(true);if(!password)setErrors((current)=>({...current,password:"Enter your password."}));}} aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "login-password-error" : undefined}/><button type="button" className="ff-auth-reveal" onClick={()=>setShowPassword((visible)=>!visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}><AuthIcon name={showPassword ? "eyeOff" : "eye"} size={20}/></button></span>
          {errors.password && <small id="login-password-error" className="ff-auth-field-error">{errors.password}</small>}
        </label>
        {forgotNotice && <p className="ff-auth-provider-note" role="status">Password reset email delivery is not configured for this workspace. Contact your workspace administrator if you need access restored.</p>}
        {error && <ErrorBanner message={error}/>}
        <button className="ff-auth-submit" disabled={busy} type="submit">{busy ? <><span className="ff-auth-spinner"/> Signing in…</> : <>Log in to FinForge <AuthIcon name="arrow" size={21}/></>}</button>
      </form>
      <div className="ff-auth-divider"><span>Or continue with</span></div>
      <p className="ff-auth-provider-note">Social sign-in is not configured for this workspace.</p>
      <p className="ff-auth-footer-copy">New to FinForge? <Link to="/register?role=investor">Create an investor account</Link></p>
    </div>
  </AuthLayout>;
}
