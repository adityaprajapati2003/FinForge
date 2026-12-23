import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import AuthLayout from "../../components/AuthLayout.jsx";
import ErrorBanner from "../../components/ErrorBanner.jsx";

export default function VerifyEmail() {
  const location = useLocation();
  const token = new URLSearchParams(location.search).get("token") || "";
  const [email, setEmail] = useState(location.state?.email || "");
  const deliveryUnavailable = Boolean(location.state?.deliveryUnavailable);
  const [status, setStatus] = useState(token ? "verifying" : "pending");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const attempted = useRef(false);

  useEffect(() => {
    if (!token || attempted.current) return;
    attempted.current = true;
    window.history.replaceState(window.history.state, "", "/verify-email");
    request("/auth/email-verification/confirm", jsonRequest("POST", { token }))
      .then((result) => {
        setStatus(result.status === "already_verified" ? "already_verified" : "verified");
        setMessage(result.status === "already_verified" ? "This email address has already been verified." : "Your email address is verified.");
      })
      .catch((error) => {
        setStatus(error.status === 410 ? "expired" : error.status === 409 ? "used" : "invalid");
        setMessage(error.message || "This verification link is invalid.");
      });
  }, [token]);

  async function resend(event) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const result = await request("/auth/email-verification/resend", jsonRequest("POST", { email }));
      setMessage(result.message || "If the account exists and needs verification, an email will be sent.");
      setStatus("sent");
    } catch (error) { setMessage(error.message || "The request could not be completed."); setStatus("resend_error"); }
    finally { setBusy(false); }
  }

  return <AuthLayout mode="login">
    <div className="ff-auth-card ff-auth-login-card">
      <p className="ff-auth-eyebrow">EMAIL VERIFICATION</p>
      <h2>{status === "verifying" ? "Verifying your email" : status === "verified" ? "Email verified" : status === "already_verified" ? "Already verified" : "Verify your email"}</h2>
      <p className="ff-auth-description" role="status">{message || (status === "verifying" ? "Checking this one-time verification link…" : deliveryUnavailable ? "Your account was created, but email delivery is not configured yet. Ask your administrator to configure SMTP, then request a new verification email." : "Use the secure link sent to your email address. Verification links expire after 30 minutes and can only be used once.")}</p>
      {status === "verifying" && <p className="ff-auth-provider-note">Please keep this page open while verification completes.</p>}
      {!["verifying", "verified", "already_verified"].includes(status) && <>
        {status === "invalid" && <ErrorBanner message={message || "This verification link is invalid."} />}
        {status === "expired" && <ErrorBanner message={message || "This verification link has expired."} />}
        {status === "used" && <ErrorBanner message={message || "This verification link has already been used."} />}
        {status === "resend_error" && <ErrorBanner message={message} />}
        <form className="ff-auth-form" onSubmit={resend}>
          <label className="ff-auth-field"><span>Email address</span><span className="ff-auth-input-wrap"><input type="email" autoComplete="email" required maxLength={320} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Enter your email address"/></span></label>
          <button className="ff-auth-submit" type="submit" disabled={busy}>{busy ? "Requesting…" : "Resend verification email"}</button>
        </form>
      </>}
      {status === "sent" && <p className="ff-auth-success" role="status">If the account exists and needs verification, an email will be sent. Please wait at least 60 seconds before another request.</p>}
      <p className="ff-auth-footer-copy"><Link to="/login">Return to Log In</Link></p>
    </div>
  </AuthLayout>;
}
