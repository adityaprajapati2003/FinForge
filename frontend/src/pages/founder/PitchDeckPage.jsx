import { useEffect, useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import { request } from "../../api/client.js";
import { getToken } from "../../api/client.js";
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
  const [category, setCategory] = useState("All Documents");
  const [search, setSearch] = useState("");

  async function loadDocuments() {
    const [deckResult, ideaResult, companyResult] = await Promise.allSettled([
      request("/pitch-decks"), request("/founders/me/startup-idea"), request("/founders/me/company-data"),
    ]);
    if (deckResult.status === "rejected") { setError(deckResult.reason.message); return null; }
    const nextDecks = deckResult.value;
    const nextIdea = ideaResult.status === "fulfilled" ? ideaResult.value : { available: false, unavailable: true };
    setDecks(nextDecks);
    setStartupIdea(nextIdea);
    setError("");
    setCompanyData(companyResult.status === "fulfilled" ? companyResult.value : null);
    const optionalErrors = [ideaResult, companyResult].filter((result) => result.status === "rejected").map((result) => result.reason.message);
    setOptionalDataError(optionalErrors.join(" · "));
    return { decks: nextDecks, startupIdea: nextIdea };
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

  async function downloadPrivateFile(path, filename) {
    setError("");
    try {
      const response = await fetch(`/api/v1${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.detail || `Download failed (${response.status})`);
      }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  }

  async function replaceDeck(deckId, event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setStatus("");
    setBusy(true);
    const form = new FormData();
    form.append("file", file);
    try {
      const result = await request(`/pitch-decks/${deckId}`, { method: "PUT", body: form });
      setStatus(`Replaced pitch deck with ${result.filename}. Status: ${result.status}.`);
      await loadDocuments();
      await refreshOnboarding();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const categoryFor = (deck) => /\.pdf$/i.test(deck.filename) ? "Pitch Deck" : "Other";
  const visibleDecks = (decks || []).filter((deck) => (category === "All Documents" || categoryFor(deck) === category)
    && deck.filename.toLowerCase().includes(search.trim().toLowerCase()));
  const documentCount = (decks?.length || 0) + Number(Boolean(startupIdea?.available));

  return (
    <DashboardLayout
      className="ff-founder-documents"
      eyebrow="DOCUMENTS"
      title="Documents"
      intro="Upload and manage your startup documents and company data securely."
    >
      {status && <p role="status" className="inline-notice">{status}</p>}
      {error && <ErrorBanner message={error} />}
      <section className="ff-doc-kpis" aria-label="Document counts">
        <article><strong>{decks === null ? "—" : documentCount}</strong><span>Total Documents</span></article>
        <article><strong>{decks === null ? "—" : decks.filter((deck) => /verified/i.test(deck.status || "")).length}</strong><span>Verified</span><small>As reported by document service</small></article>
        <article><strong>{decks === null ? "—" : decks.filter((deck) => /review/i.test(deck.status || "")).length}</strong><span>In Review</span></article>
        <article><strong>{decks === null ? "—" : documentCount}</strong><span>Private</span></article>
      </section>
      <section className="panel upload-panel">
        <p className="eyebrow">REQUIRED · STARTUP IDEA</p>
        <h2>Upload your startup-idea PDF</h2>
        <p className="muted">
          This required document and at least one pitch deck unlock the founder dashboard.
          Both files are stored privately under your account.
        </p>
        {startupIdea === null ? <LoadingInline /> : startupIdea.unavailable ? <p className="investor-locked-card">Startup-idea PDF status is unavailable because the document store could not be reached.</p> : startupIdea.available && (
          <div className="match-card">
            <div><strong>{startupIdea.filename}</strong><span>Startup idea PDF · {formatBytes(startupIdea.size_bytes)}</span></div>
            <button type="button" className="button button-small" onClick={() => downloadPrivateFile("/founders/me/startup-idea/download", startupIdea.filename)}>Download PDF</button>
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
        {companyData?.testimonials && <section className="ff-stored-testimonials" aria-label="Stored customer statements">
          <h3>Stored customer statements <span>Private to your account</span></h3>
          <p className="muted">{companyData.testimonials.filename} · {companyData.testimonials.record_count} statements. These are not published or treated as verified testimonials.</p>
          <ul>{companyData.testimonials.items.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
        </section>}
      </section>

      <section className="panel ff-doc-list">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">STORED DECKS</p>
            <h2>Your uploaded pitch decks</h2>
          </div>
          <span className="ff-doc-status-note">Private account documents · preview and sharing are not available</span>
        </div>
        <div className="ff-doc-toolbar"><div className="ff-doc-categories" role="tablist" aria-label="Document categories">{["All Documents", "Pitch Deck"].map((name) => <button key={name} className={category === name ? "is-active" : ""} onClick={() => setCategory(name)}>{name}</button>)}{["Financials", "Legal", "Other"].map((name) => <button key={name} disabled title="The current document API stores founder pitch decks only.">{name} · Unavailable</button>)}</div><label className="ff-doc-search">Search documents<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by file name" /></label></div>
        {decks === null ? <LoadingInline /> : !visibleDecks.length ? (
          <div className="empty-state">No pitch decks uploaded yet.</div>
        ) : (
          <div className="ff-doc-table-wrap"><table className="ff-doc-table"><thead><tr><th>Document Name</th><th>Category</th><th>Size</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            {visibleDecks.map((deck) => (
              <tr key={deck.deck_id}><td><strong>{deck.filename}</strong><small>Pitch deck · stored privately</small></td><td><span className="ff-doc-tag">{categoryFor(deck)}</span></td><td>{formatBytes(deck.size_bytes)}</td><td>{deck.status || "Stored"}</td><td><button type="button" className="button button-small" onClick={() => downloadPrivateFile(`/pitch-decks/${deck.deck_id}/download`, deck.filename)}>Download</button><label className="ff-doc-action-upload">Replace<input type="file" accept=".pdf,.ppt,.pptx,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation" disabled={busy} onChange={(event) => replaceDeck(deck.deck_id, event)}/></label><button type="button" className="button button-danger button-small" onClick={() => removeDeck(deck.deck_id, deck.filename)}>Delete</button></td></tr>
            ))}
          </tbody></table></div>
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
