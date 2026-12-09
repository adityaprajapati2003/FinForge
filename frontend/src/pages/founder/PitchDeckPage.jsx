import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { request } from "../../api/client.js";
import ConsentCenter from "../../components/ConsentCenter.jsx";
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
  const [decks, setDecks] = useState(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadDecks() {
    try {
      setDecks(await request("/pitch-decks"));
    } catch (err) {
      setError(err.message);
      setDecks([]);
    }
  }

  useEffect(() => {
    loadDecks();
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
      await loadDecks();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeDeck(deckId, filename) {
    if (!window.confirm(`Delete ${filename} from your pitch decks?`)) return;
    setError("");
    setStatus("");
    try {
      await request(`/pitch-decks/${deckId}`, { method: "DELETE" });
      setStatus(`${filename} deleted.`);
      await loadDecks();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <DashboardLayout
      eyebrow="PITCH DECK"
      title="Keep your deck safe and organized."
      intro="Upload a PDF, PPT, or PPTX file. Your file stays stored privately under your account."
    >
      <ConsentCenter />

      <section className="panel upload-panel">
        <p className="eyebrow">UPLOAD</p>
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
        {status && <p role="status" className="inline-notice">{status}</p>}
        {error && <ErrorBanner message={error} />}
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
            Storing documents uses your selected privacy permissions, and you can export or delete your files anytime.
          </p>
        </div>
      </section>
    </DashboardLayout>
  );
}
