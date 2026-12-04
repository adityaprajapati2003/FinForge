import { useState } from "react";
import { request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import DashboardLayout from "../../layouts/DashboardLayout.jsx";

export default function PitchDeckPage() {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  async function upload(event) {
    event.preventDefault();
    setError("");
    const form = new FormData();
    form.append("file", event.currentTarget.elements.file.files[0]);
    try {
      const result = await request("/pitch-decks", { method: "POST", body: form });
      setStatus(`Uploaded ${result.filename}. Status: ${result.status}.`);
    } catch (err) {
      setError(err.message);
    }
  }
  return <DashboardLayout eyebrow="PITCH DECK" title="Keep your deck safe and organized." intro="Upload a PDF, PPT, or PPTX file. Your file stays stored privately under your account.">
    <section className="panel upload-panel"><p className="eyebrow">UPLOAD</p><h2>Choose your pitch deck</h2><p className="muted">Make sure your deck covers the problem, solution, traction, business model, and what you’re raising.</p><form className="form-stack" onSubmit={upload}><label>Pitch deck file<input name="file" type="file" accept=".pdf,.ppt,.pptx,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation" required /></label><button className="button">Upload deck</button></form>{status && <p role="status" className="inline-notice">{status}</p>}{error && <ErrorBanner message={error} />}</section>
    <section className="notice-card"><span className="notice-icon">!</span><div><strong>Your privacy comes first</strong><p>Storing documents uses your selected privacy permissions, and you can export or delete your files anytime.</p></div></section>
  </DashboardLayout>;
}
