import { useEffect, useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import { request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import DashboardLayout from "../../layouts/DashboardLayout.jsx";

function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function PitchDeckPage() {
  const { refreshOnboarding } = useOutletContext();
  const navigate = useNavigate();
  const [decks, setDecks] = useState(null);
  const [startupIdea, setStartupIdea] = useState(null);
  const [companyData, setCompanyData] = useState(null);
  const [optionalDataError, setOptionalDataError] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadDocuments() {
    try {
      const [nextDecks, nextIdea] = await Promise.all([
        request("/pitch-decks"),
        request("/founders/me/startup-idea"),
      ]);
      setDecks(nextDecks);
      setStartupIdea(nextIdea);
      setError("");
      try {
        setCompanyData(await request("/founders/me/company-data"));
        setOptionalDataError("");
      } catch (optionalError) {
        setCompanyData(null);
        setOptionalDataError(optionalError.message);
      }
      return { decks: nextDecks, startupIdea: nextIdea };
    } catch (err) {
      setError(err.message);
      return null;
    }
  }

  useEffect(() => {
    loadDocuments();
  }, []);

  async function upload(event) {
    event.preventDefault();
    const formEl = event.currentTarget;
    setError("");
    setStatus("");
    setBusy(true);
    const form = new FormData();
    form.append("file", formEl.elements.file.files[0]);
    try {
      const result = await request("/pitch-decks", { method: "POST", body: form });
      setStatus(`Uploaded ${result.filename}. Status: ${result.status}.`);
      formEl.reset();
      const documents = await loadDocuments();
      await refreshOnboarding();
      if (documents?.decks.length && documents.startupIdea?.available) {
        navigate("/founder/dashboard");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadStartupIdea(event) {
    event.preventDefault();
    const formEl = event.currentTarget;
    setError("");
    setStatus("");
    setBusy(true);
    const form = new FormData();
    form.append("file", formEl.elements.file.files[0]);
    try {
      const result = await request("/founders/me/startup-idea", { method: "POST", body: form });
      setStatus(`Uploaded startup idea PDF: ${result.filename}.`);
      formEl.reset();
      const documents = await loadDocuments();
      await refreshOnboarding();
      if (documents?.decks.length && documents.startupIdea?.available) {
        navigate("/founder/dashboard");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadOptionalData(event, kind) {
    event.preventDefault();
    const formEl = event.currentTarget;
    setError("");
    setStatus("");
    setBusy(true);
    const form = new FormData();
    form.append("file", formEl.elements.file.files[0]);
    try {
      const result = await request(`/founders/me/company-${kind}`, { method: "POST", body: form });
      setStatus(`Saved ${result.record_count} ${kind === "sales" ? "sales periods" : "testimonials"} from ${result.filename}.`);
      formEl.reset();
      await loadDocuments();
      await refreshOnboarding();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeDocument(path, label) {
    if (!window.confirm(`Delete ${label}?`)) return;
    setError("");
    setStatus("");
    try {
      await request(path, { method: "DELETE" });
      setStatus(`${label} deleted.`);
      await loadDocuments();
      await refreshOnboarding();
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeDeck(deckId, filename) {
    if (!window.confirm(`Delete ${filename} from your pitch decks?`)) return;
    setError("");
    setStatus("");
    try {
      await request(`/pitch-decks/${deckId}`, { method: "DELETE" });
      setStatus(`${filename} deleted.`);
      await loadDocuments();
      await refreshOnboarding();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <DashboardLayout
      eyebrow="PITCH DECK"
      title="Keep your deck safe and organized."
      intro="A pitch deck and startup-idea PDF are required before the dashboard unlocks. Sales and testimonials are optional."
    >
      {status && <p role="status" className="inline-notice">{status}</p>}
      {error && <ErrorBanner message={error} />}
      <section className="panel upload-panel">
        <p className="eyebrow">REQUIRED · STARTUP IDEA</p>
        <h2>Upload your startup-idea PDF</h2>
        <p className="muted">
          This required document and at least one pitch deck unlock the founder dashboard.
          Both files are stored privately under your account.
        </p>
        {startupIdea === null ? <LoadingInline /> : startupIdea.available && (
          <div className="match-card">
            <div><strong>{startupIdea.filename}</strong><span>Startup idea PDF · {formatBytes(startupIdea.size_bytes)}</span></div>
            <button type="button" className="button button-danger button-small" onClick={() => removeDocument("/founders/me/startup-idea", startupIdea.filename)}>
              Delete PDF
            </button>
          </div>
        )}
        <form className="form-stack" onSubmit={uploadStartupIdea}>
          <label>
            Startup idea PDF
            <input name="file" type="file" accept=".pdf,application/pdf" required />
          </label>
          <button className="button" disabled={busy}>
            {busy ? "Uploading…" : startupIdea?.available ? "Replace startup idea PDF" : "Upload required PDF"}
          </button>
        </form>
        {startupIdea && !startupIdea.available && <p className="investor-locked-card">Dashboard locked until this PDF and a pitch deck are uploaded.</p>}
      </section>

      <section className="panel upload-panel">
        <p className="eyebrow">REQUIRED · PITCH DECK</p>
        <h2>Choose your pitch deck</h2>
        <p className="muted">
          Make sure your deck covers the problem, solution, traction, business model, and what you’re raising.
        </p>
        <form className="form-stack" onSubmit={upload}>
          <label>
            Pitch deck file
            <input
              name="file"
              type="file"
              accept=".pdf,.ppt,.pptx,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              required
            />
          </label>
          <button className="button" disabled={busy}>
            {busy ? "Uploading…" : "Upload deck"}
          </button>
        </form>
      </section>

      <section className="panel">
        <p className="eyebrow">OPTIONAL · COMPANY DATA</p>
        <h2>Sales and customer feedback</h2>
        <p className="muted">Sales CSV and customer testimonials are optional. Uploads are validated and saved to your account; they are not required to unlock the dashboard.</p>
        {optionalDataError && <p className="investor-locked-card">Optional data status unavailable: {optionalDataError}</p>}
        <div className="two-column">
          <form className="form-stack" onSubmit={(event) => uploadOptionalData(event, "sales")}>
            <h3>Sales CSV</h3>
            <p className="muted">{companyData?.sales ? `${companyData.sales.record_count} periods · ${companyData.sales.filename}` : "No sales file uploaded."}</p>
            <label>Sales file<input name="file" type="file" accept=".csv,text/csv" required /></label>
            <button className="button button-small" disabled={busy}>Save sales data</button>
            {companyData?.sales && <button type="button" className="button button-danger button-small" onClick={() => removeDocument("/founders/me/company-sales", companyData.sales.filename)}>Delete sales data</button>}
          </form>
          <form className="form-stack" onSubmit={(event) => uploadOptionalData(event, "testimonials")}>
            <h3>Customer testimonials</h3>
            <p className="muted">{companyData?.testimonials ? `${companyData.testimonials.record_count} statements · ${companyData.testimonials.filename}` : "No testimonials uploaded."}</p>
            <label>CSV or text file<input name="file" type="file" accept=".csv,.txt,text/csv,text/plain" required /></label>
            <button className="button button-small" disabled={busy}>Save testimonials</button>
            {companyData?.testimonials && <button type="button" className="button button-danger button-small" onClick={() => removeDocument("/founders/me/company-testimonials", companyData.testimonials.filename)}>Delete testimonials</button>}
          </form>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">STORED DECKS</p>
            <h2>Your uploaded pitch decks</h2>
          </div>
          <Link className="text-link" to="/founder">Return to founder workspace →</Link>
        </div>
        {decks === null ? <LoadingInline /> : decks.length === 0 ? (
          <div className="empty-state">No pitch decks uploaded yet.</div>
        ) : (
          <div className="matches-list">
            {decks.map((deck) => (
              <article className="match-card" key={deck.deck_id}>
                <div>
                  <strong>{deck.filename}</strong>
                  <span>{deck.status} · {formatBytes(deck.size_bytes)}</span>
                </div>
                <div className="button-row">
                  <button
                    type="button"
                    className="button button-danger button-small"
                    onClick={() => removeDeck(deck.deck_id, deck.filename)}
                  >
                    Delete deck
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="notice-card">
        <span className="notice-icon">!</span>
        <div>
          <strong>Your privacy comes first</strong>
          <p>
            Storing documents uses your selected privacy permissions. Review permissions or manage
            account data in <Link to="/founder/settings">Settings</Link>.
          </p>
        </div>
      </section>
    </DashboardLayout>
  );
}
