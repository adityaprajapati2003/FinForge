import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { jsonRequest, request } from "../../api/client.js";
import { useAuth } from "../../context/AuthContext.jsx";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FormShell from "../../layouts/FormShell.jsx";

export default function Login() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const result = await request("/auth/token", jsonRequest("POST", {
        email: form.get("email"), password: form.get("password"),
      }));
      sessionStorage.setItem("finforge.session.role", result.role);
      auth.signIn(result.access_token);
      navigate(result.role === "investor" ? "/investor" : "/founder");
    } catch (apiError) {
      setError(apiError.message);
    } finally {
      setBusy(false);
    }
  }
  return <FormShell eyebrow="WELCOME BACK" title="Log in to FinForge" description="Access your private founder or investor workspace.">
    <form onSubmit={submit} className="form-stack">
      <label>Email address<input name="email" type="email" required autoComplete="email" /></label>
      <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
      {error && <ErrorBanner message={error} />}
      <button className="button button-full" disabled={busy}>{busy ? "Signing in…" : "Log in"}</button>
      <p className="form-note">New to FinForge? <Link to="/register">Create an account</Link></p>
    </form>
  </FormShell>;
}
