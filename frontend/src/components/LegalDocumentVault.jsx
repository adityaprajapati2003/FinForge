import { useEffect, useState } from "react";
import { downloadBlob, jsonRequest, request } from "../api/client.js";
import ErrorBanner from "./ErrorBanner.jsx";

const LEGAL_CATEGORIES = [
  ["incorporation", "Incorporation Document"],
  ["cap_table", "Cap Table"],
  ["compliance", "Compliance Filing"],
  ["financial_statements", "Financial Statements"],
  ["sha_agreement", "SHA / Term Sheet"],
  ["ip_assignment", "IP Assignment"],
  ["tax_filing", "Tax Filing"],
  ["other", "Other Legal"],
];

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export default function LegalDocumentVault({ onChanged }) {
  const [docs, setDocs] = useState([]);
  const [auditLogs, setAuditLogs] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [shareInvestorId, setShareInvestorId] = useState("");

  async function loadDocs() {
    try {
      const res = await request("/founders/me/legal-documents");
      setDocs(res?.documents || []);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadDocs();
  }, []);

  async function handleUpload(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const file = form.get("file");
    if (!file || !file.name) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request("/founders/me/legal-documents", { method: "POST", body: form });
      e.currentTarget.reset();
      setNotice("Legal document stored privately (verification status: self_reported).");
      await loadDocs();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(doc) {
    if (!window.confirm(`Delete legal document '${doc.title}'?`)) return;
    setBusy(true);
    setError("");
    try {
      await request(`/founders/me/legal-documents/${doc.id}`, { method: "DELETE" });
      setNotice(`Deleted '${doc.title}'.`);
      setAuditLogs(null);
      await loadDocs();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleShare(docId) {
    const id = shareInvestorId.trim();
    if (!id) {
      setError("Enter an investor user ID to grant access.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await request(`/founders/me/legal-documents/${docId}/share`, jsonRequest("POST", { investor_id: id }));
      setNotice("Shared legal document with specified investor.");
      setShareInvestorId("");
      await loadDocs();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUnshare(docId, investorId) {
    setBusy(true);
    setError("");
    try {
      await request(`/founders/me/legal-documents/${docId}/share/${investorId}`, { method: "DELETE" });
      setNotice("Access revoked.");
      await loadDocs();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleViewAudit(docId) {
    setError("");
    try {
      const res = await request(`/founders/me/legal-documents/${docId}/audit`);
      setAuditLogs(res);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div style={{ marginTop: "8px" }}>
      {error && <ErrorBanner message={error} />}
      {notice && <p role="status" className="inline-notice">{notice}</p>}

      <form
        onSubmit={handleUpload}
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "12px",
          alignItems: "end",
          margin: "12px 0",
        }}
      >
        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", fontWeight: 600 }}>
          Category
          <select name="category" defaultValue="incorporation" style={{ width: "100%" }}>
            {LEGAL_CATEGORIES.map(([val, label]) => <option key={val} value={val}>{label}</option>)}
          </select>
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", fontWeight: 600 }}>
          Title
          <input name="title" maxLength="160" placeholder="e.g. Certificate of Incorporation" style={{ width: "100%" }} />
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", fontWeight: 600 }}>
          File (PDF/PNG/JPG/DOCX)
          <input name="file" type="file" accept=".pdf,.png,.jpg,.jpeg,.docx" required disabled={busy} style={{ width: "100%" }} />
        </label>
        <div style={{ display: "flex", justifyContent: "flex-start" }}>
          <button type="submit" className="button button-small" disabled={busy} style={{ whiteSpace: "nowrap" }}>
            {busy ? "Uploading…" : "Upload legal doc"}
          </button>
        </div>
      </form>

      {!docs.length ? (
        <div className="empty-state">No legal documents stored yet. Files remain strictly private unless explicitly shared.</div>
      ) : (
        <div className="ff-doc-table-wrap">
          <table className="ff-doc-table">
            <thead>
              <tr><th>Document</th><th>Category</th><th>Size</th><th>Status</th><th>Visibility</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {docs.map((doc) => (
                <tr key={doc.id}>
                  <td><strong>{doc.title}</strong><small>{doc.filename}</small></td>
                  <td><span className="ff-doc-tag">{doc.category.replaceAll("_", " ")}</span></td>
                  <td>{formatBytes(doc.size_bytes)}</td>
                  <td>{doc.verification_status}</td>
                  <td>{doc.visibility} ({doc.shared_with?.length || 0} shared)</td>
                  <td>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      <button type="button" className="button button-small" onClick={() => downloadBlob(`/founders/me/legal-documents/${doc.id}/download`, doc.filename)}>
                        Download
                      </button>
                      <button type="button" className="button button-outline button-small" onClick={() => handleViewAudit(doc.id)}>
                        Audit
                      </button>
                      <button type="button" className="button button-outline button-small" disabled={busy} onClick={() => handleShare(doc.id)}>
                        Share
                      </button>
                      {(doc.shared_with || []).map((invId) => (
                        <button key={invId} type="button" className="button button-outline button-small" disabled={busy} onClick={() => handleUnshare(doc.id, invId)}>
                          Revoke {invId.slice(0, 6)}
                        </button>
                      ))}
                      <button type="button" className="button button-danger button-small" disabled={busy} onClick={() => handleDelete(doc)}>
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ marginTop: "8px" }}>
            <label className="muted" style={{ fontSize: "12px" }}>
              Investor ID for Share action:{" "}
              <input value={shareInvestorId} onChange={(e) => setShareInvestorId(e.target.value)} placeholder="investor UUID" />
            </label>
          </div>
        </div>
      )}

      {auditLogs && (
        <div className="inline-notice" style={{ marginTop: "10px" }}>
          <strong>Audit trail ({auditLogs.audit_logs?.length || 0} events)</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: "18px" }}>
            {(auditLogs.audit_logs || []).map((l) => (
              <li key={l.id}>{[l.action, l.detail, l.created_at ? new Date(l.created_at).toLocaleString() : ""].filter(Boolean).join(" · ")}</li>
            ))}
          </ul>
          <button type="button" className="button button-outline button-small" style={{ marginTop: "6px" }} onClick={() => setAuditLogs(null)}>
            Close audit
          </button>
        </div>
      )}
    </div>
  );
}
