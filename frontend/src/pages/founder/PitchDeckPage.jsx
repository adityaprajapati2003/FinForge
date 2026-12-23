import { useEffect, useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import { downloadBlob, jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import LegalDocumentVault from "../../components/LegalDocumentVault.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import UniversalDataImporter from "../../components/UniversalDataImporter.jsx";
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
  const [shares, setShares] = useState([]);
  const [shareInvestors, setShareInvestors] = useState([]);
  const [shareDocType, setShareDocType] = useState("pitch_deck");
  const [shareDocId, setShareDocId] = useState("");
  const [shareInvestorId, setShareInvestorId] = useState("");
  const [salesFile, setSalesFile] = useState(null);
  const [salesPreview, setSalesPreview] = useState(null);
  const [salesMapping, setSalesMapping] = useState({});
  const [salesDateFormat, setSalesDateFormat] = useState("");
  const [salesRevenueUnit, setSalesRevenueUnit] = useState("");
  const [salesFinancialUnit, setSalesFinancialUnit] = useState("");
  const [allowSyntheticSales, setAllowSyntheticSales] = useState(false);

  async function loadDocuments() {
    const [deckResult, ideaResult, companyResult, shareResult, matchResult] = await Promise.allSettled([
      request("/pitch-decks"),
      request("/founders/me/startup-idea"),
      request("/founders/me/company-data"),
      request("/founders/me/document-shares"),
      request("/founders/me/investor-matches"),
    ]);
    if (deckResult.status === "rejected") { setError(deckResult.reason.message); return null; }
    const nextDecks = deckResult.value;
    const nextIdea = ideaResult.status === "fulfilled" ? ideaResult.value : { available: false, unavailable: true };
    setDecks(nextDecks);
    setStartupIdea(nextIdea);
    setError("");
    setCompanyData(companyResult.status === "fulfilled" ? companyResult.value : null);
    setShares(shareResult.status === "fulfilled" ? (shareResult.value || []) : []);
    setShareInvestors(matchResult.status === "fulfilled" ? (matchResult.value?.matches || []) : []);
    if (!shareDocId && nextDecks.length > 0) setShareDocId(nextDecks[0].deck_id);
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

  function buildSalesFormData(fileObj, overrides = {}) {
    const form = new FormData();
    form.append("file", fileObj);
    const mapObj = overrides.mapping ?? salesMapping;
    if (mapObj && Object.keys(mapObj).length) form.append("mapping_json", JSON.stringify(mapObj));
    const df = overrides.dateFormat ?? salesDateFormat;
    if (df) form.append("date_format", df);
    const ru = overrides.revenueUnit ?? salesRevenueUnit;
    if (ru) form.append("revenue_unit", ru);
    const fu = overrides.financialUnit ?? salesFinancialUnit;
    if (fu) form.append("financial_unit", fu);
    if (overrides.allowSynthetic ?? allowSyntheticSales) form.append("allow_synthetic", "true");
    return form;
  }

  async function requestSalesPreview(fileObj, overrides = {}) {
    if (!fileObj) return;
    setError("");
    setStatus("");
    setBusy(true);
    try {
      const preview = await request("/founders/me/company-sales/preview", {
        method: "POST",
        body: buildSalesFormData(fileObj, overrides),
      });
      setSalesPreview(preview);
      setSalesMapping(
        Object.fromEntries(
          Object.entries(preview.applied_mapping || {}).filter(([, value]) => Boolean(value))
        )
      );
      if (!overrides.dateFormat && preview.effective_date_format && preview.effective_date_format !== "AUTO") {
        setSalesDateFormat(preview.effective_date_format);
      }
      if (!overrides.revenueUnit && preview.revenue_unit_detected && preview.revenue_unit_detected !== "AS_REPORTED") {
        setSalesRevenueUnit(preview.revenue_unit_detected);
      }
      if (!overrides.financialUnit && preview.financial_unit_detected && preview.financial_unit_detected !== "AS_REPORTED") {
        setSalesFinancialUnit(preview.financial_unit_detected);
      }
    } catch (err) {
      setSalesPreview(null);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmSalesUpload() {
    if (!salesFile) return;
    setError("");
    setStatus("");
    setBusy(true);
    try {
      const result = await request("/founders/me/company-sales", {
        method: "POST",
        body: buildSalesFormData(salesFile),
      });
      setStatus(`Saved ${result.record_count} monthly sales periods from ${result.filename}${result.data_classification === "synthetic_demo" ? " (SYNTHETIC DEMO)" : ""}.`);
      setSalesPreview(null);
      setSalesFile(null);
      setSalesMapping({});
      setSalesDateFormat("");
      setSalesRevenueUnit("");
      setSalesFinancialUnit("");
      setAllowSyntheticSales(false);
      await loadDocuments();
      await refreshOnboarding();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadOptionalData(event, kind) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const chosenFile = formEl.elements.file.files[0];
    if (!chosenFile) return;
    if (kind === "sales") {
      setSalesFile(chosenFile);
      await requestSalesPreview(chosenFile, {
        mapping: {},
        dateFormat: "",
        revenueUnit: "",
        financialUnit: "",
        allowSynthetic: false,
      });
      return;
    }
    setError("");
    setStatus("");
    setBusy(true);
    const form = new FormData();
    form.append("file", chosenFile);
    try {
      const result = await request(`/founders/me/company-${kind}`, { method: "POST", body: form });
      setStatus(`Saved ${result.record_count} testimonials from ${result.filename}.`);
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
      await downloadBlob(path, filename);
    } catch (err) {
      setError(err.message);
    }
  }

  async function grantDocumentShare(event) {
    event.preventDefault();
    if (!shareInvestorId) return;
    const targetId = shareDocType === "startup_idea" ? "me" : shareDocId;
    if (!targetId) return;
    setError("");
    setStatus("");
    try {
      await request(
        `/founders/me/document-shares/${shareDocType}/${targetId}`,
        jsonRequest("POST", { investor_id: shareInvestorId }),
      );
      setStatus("Document access granted to the selected investor.");
      await loadDocuments();
    } catch (err) {
      setError(err.message);
    }
  }

  async function revokeDocumentShare(shareId) {
    setError("");
    setStatus("");
    try {
      await request(`/founders/me/document-shares/${shareId}`, { method: "DELETE" });
      setStatus("Document access revoked.");
      await loadDocuments();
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
            <p className="muted">
              {companyData?.sales
                ? `${companyData.sales.record_count} periods · ${companyData.sales.filename}${companyData.sales.data_classification === "synthetic_demo" ? " (Synthetic Demo)" : ""}`
                : "No sales file uploaded."}
            </p>
            <label>
              Sales file
              <input
                name="file"
                type="file"
                accept=".csv,text/csv"
                required
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setSalesFile(file);
                  setSalesPreview(null);
                  setAllowSyntheticSales(false);
                }}
              />
            </label>
            <button className="button button-small" disabled={busy}>Preview &amp; map sales CSV</button>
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
        {salesPreview && (
          <section className="ff-doc-list" style={{ marginTop: "14px", paddingTop: "14px", borderTop: "1px solid #e2eae5" }} aria-label="Sales CSV import preview">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">SALES CSV PREVIEW</p>
                <h3>{salesPreview.filename}</h3>
              </div>
              <span className="ff-doc-status-note">
                {salesPreview.valid_row_count}/{salesPreview.row_count} valid rows · {salesPreview.fiscal_years?.length || 0} FY(s)
                {salesPreview.missing_month_count > 0 ? ` · ${salesPreview.missing_month_count} missing month(s)` : ""}
              </span>
            </div>
            <div className="ff-doc-toolbar" style={{ flexWrap: "wrap", gap: "10px" }}>
              <label>
                Period column
                <select
                  value={salesMapping.period || ""}
                  onChange={(e) => {
                    const next = { ...salesMapping, period: e.target.value };
                    setSalesMapping(next);
                    requestSalesPreview(salesFile, { mapping: next });
                  }}
                >
                  <option value="">Select…</option>
                  {salesPreview.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </label>
              <label>
                Revenue column
                <select
                  value={salesMapping.revenue || ""}
                  onChange={(e) => {
                    const next = { ...salesMapping, revenue: e.target.value };
                    setSalesMapping(next);
                    requestSalesPreview(salesFile, { mapping: next });
                  }}
                >
                  <option value="">Select…</option>
                  {salesPreview.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </label>
              <label>
                Date format{salesPreview.ambiguous_date_format ? " (Confirm)" : ""}
                <select
                  value={salesDateFormat}
                  onChange={(e) => {
                    setSalesDateFormat(e.target.value);
                    requestSalesPreview(salesFile, { dateFormat: e.target.value });
                  }}
                >
                  <option value="">Auto-detect</option>
                  <option value="YYYY-MM">YYYY-MM</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                  <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                  <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  <option value="DD-MM-YYYY">DD-MM-YYYY</option>
                  <option value="MM-DD-YYYY">MM-DD-YYYY</option>
                  <option value="MMM YYYY">MMM YYYY</option>
                </select>
              </label>
              <label>
                Revenue unit{salesPreview.ambiguous_unit ? " (Confirm)" : ""}
                <select
                  value={salesRevenueUnit}
                  onChange={(e) => {
                    setSalesRevenueUnit(e.target.value);
                    requestSalesPreview(salesFile, { revenueUnit: e.target.value });
                  }}
                >
                  <option value="">As reported</option>
                  <option value="INR">INR (₹)</option>
                  <option value="INR_THOUSAND">INR Thousand</option>
                  <option value="INR_LAKH">INR Lakh</option>
                  <option value="INR_CRORE">INR Crore</option>
                  <option value="USD">USD ($)</option>
                </select>
              </label>
            </div>
            {salesPreview.synthetic_detected && (
              <label className="inline-notice" style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "8px" }}>
                <input
                  type="checkbox"
                  checked={allowSyntheticSales}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setAllowSyntheticSales(next);
                    requestSalesPreview(salesFile, { allowSynthetic: next });
                  }}
                />
                <span>I confirm this file contains synthetic/demo records ({salesPreview.synthetic_rows_count} rows) and should be labeled as demo data, not verified performance.</span>
              </label>
            )}
            {salesPreview.fiscal_years?.length > 0 && (
              <p className="muted" style={{ marginTop: "8px" }}>
                Fiscal Years: {salesPreview.fiscal_years.map((fy) => `${fy.fiscal_year} (${fy.period_count} mo)`).join(" · ")}
              </p>
            )}
            {salesPreview.errors?.length > 0 && (
              <div className="ff-doc-table-wrap" style={{ marginTop: "8px" }}>
                <table className="ff-doc-table">
                  <thead><tr><th>Row</th><th>Field</th><th>Value</th><th>Validation error</th></tr></thead>
                  <tbody>
                    {salesPreview.errors.slice(0, 12).map((err, i) => (
                      <tr key={i}><td>{err.row_number}</td><td>{err.field}</td><td>{err.value || "—"}</td><td>{err.message}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {salesPreview.sample_rows?.length > 0 && (
              <div className="ff-doc-table-wrap" style={{ marginTop: "8px" }}>
                <table className="ff-doc-table">
                  <thead><tr><th>Period</th><th>Revenue</th><th>Unit</th><th>FY</th></tr></thead>
                  <tbody>
                    {salesPreview.sample_rows.map((r, i) => (
                      <tr key={`${r.period}-${i}`}>
                        <td>{r.period}</td>
                        <td>{Number(r.revenue).toLocaleString("en-IN")}</td>
                        <td>{r.revenue_unit}</td>
                        <td>{r.fiscal_year || "Auto"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div style={{ display: "flex", gap: "10px", marginTop: "10px" }}>
              <button
                type="button"
                className="button button-small"
                disabled={busy || !salesPreview.can_import}
                onClick={confirmSalesUpload}
              >
                {busy ? "Saving…" : "Confirm & save sales data"}
              </button>
              <button
                type="button"
                className="button button-outline button-small"
                onClick={() => setSalesPreview(null)}
              >
                Cancel
              </button>
            </div>
          </section>
        )}
        {companyData?.testimonials && <section className="ff-stored-testimonials" aria-label="Stored customer statements">
          <h3>Stored customer statements <span>Private to your account</span></h3>
          <p className="muted">{companyData.testimonials.filename} · {companyData.testimonials.record_count} statements. These are not published or treated as verified testimonials.</p>
          <ul>{companyData.testimonials.items.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
        </section>}
      </section>

      <UniversalDataImporter onImported={() => { loadDocuments(); refreshOnboarding(); }} />

      <section className="panel ff-doc-list">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">STORED DECKS</p>
            <h2>Your uploaded pitch decks</h2>
          </div>
          <span className="ff-doc-status-note">Private account documents · share selectively with opted-in investors below</span>
        </div>
        <div className="ff-doc-toolbar"><div className="ff-doc-categories" role="tablist" aria-label="Document categories">{["All Documents", "Pitch Deck", "Financials", "Legal", "Other"].map((name) => <button key={name} className={category === name ? "is-active" : ""} onClick={() => setCategory(name)}>{name}</button>)}</div><label className="ff-doc-search">Search documents<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by file name" /></label></div>
        {category === "Legal" ? (
          <LegalDocumentVault onChanged={() => { loadDocuments(); refreshOnboarding(); }} />
        ) : category === "Financials" ? (
          companyData?.sales ? (
            <div className="ff-doc-table-wrap"><table className="ff-doc-table"><thead><tr><th>Document Name</th><th>Category</th><th>Records</th><th>Classification</th><th>Action</th></tr></thead><tbody>
              <tr><td><strong>{companyData.sales.filename}</strong><small>Monthly Sales CSV</small></td><td><span className="ff-doc-tag">Financials</span></td><td>{companyData.sales.record_count} periods</td><td>{companyData.sales.data_classification || "user_uploaded_unverified"}</td><td><Link className="button button-outline button-small" to="/founder/dashboard">Open Dashboard</Link></td></tr>
            </tbody></table></div>
          ) : (
            <div className="empty-state">No sales/financial documents uploaded yet.</div>
          )
        ) : category === "Other" ? (
          (startupIdea?.available || companyData?.testimonials) ? (
            <div className="ff-doc-table-wrap"><table className="ff-doc-table"><thead><tr><th>Document Name</th><th>Category</th><th>Details</th><th>Status</th></tr></thead><tbody>
              {startupIdea?.available && <tr><td><strong>{startupIdea.filename}</strong><small>Startup idea PDF</small></td><td><span className="ff-doc-tag">Other</span></td><td>{formatBytes(startupIdea.size_bytes)}</td><td>Stored</td></tr>}
              {companyData?.testimonials && <tr><td><strong>{companyData.testimonials.filename}</strong><small>Customer statements</small></td><td><span className="ff-doc-tag">Other</span></td><td>{companyData.testimonials.record_count} items</td><td>Private / unverified</td></tr>}
            </tbody></table></div>
          ) : (
            <div className="empty-state">No startup-idea or testimonial documents uploaded yet.</div>
          )
        ) : decks === null ? <LoadingInline /> : !visibleDecks.length ? (
          <div className="empty-state">No pitch decks uploaded yet.</div>
        ) : (
          <div className="ff-doc-table-wrap"><table className="ff-doc-table"><thead><tr><th>Document Name</th><th>Category</th><th>Size</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            {visibleDecks.map((deck) => (
              <tr key={deck.deck_id}><td><strong>{deck.filename}</strong><small>Pitch deck · stored privately</small></td><td><span className="ff-doc-tag">{categoryFor(deck)}</span></td><td>{formatBytes(deck.size_bytes)}</td><td>{deck.status || "Stored"}</td><td><button type="button" className="button button-small" onClick={() => downloadPrivateFile(`/pitch-decks/${deck.deck_id}/download`, deck.filename)}>Download</button><label className="ff-doc-action-upload">Replace<input type="file" accept=".pdf,.ppt,.pptx,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation" disabled={busy} onChange={(event) => replaceDeck(deck.deck_id, event)}/></label><button type="button" className="button button-danger button-small" onClick={() => removeDeck(deck.deck_id, deck.filename)}>Delete</button></td></tr>
            ))}
          </tbody></table></div>
        )}
      </section>

      <section className="panel ff-doc-list" aria-label="Document sharing permissions">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">DOCUMENT SHARING</p>
            <h2>Investor document access</h2>
          </div>
          <span className="ff-doc-status-note">Explicit per-document grants · revoke any time</span>
        </div>
        <form
          onSubmit={grantDocumentShare}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: "12px",
            alignItems: "end",
            margin: "12px 0",
          }}
        >
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", fontWeight: 600 }}>
            Document type
            <select value={shareDocType} onChange={(e) => setShareDocType(e.target.value)} style={{ width: "100%" }}>
              <option value="pitch_deck">Pitch deck</option>
              <option value="startup_idea" disabled={!startupIdea?.available}>Startup idea PDF</option>
            </select>
          </label>
          {shareDocType === "pitch_deck" && (
            <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", fontWeight: 600 }}>
              Pitch deck
              <select value={shareDocId} onChange={(e) => setShareDocId(e.target.value)} style={{ width: "100%" }}>
                {(decks || []).map((d) => <option key={d.deck_id} value={d.deck_id}>{d.filename}</option>)}
              </select>
            </label>
          )}
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", fontWeight: 600 }}>
            Investor
            <select value={shareInvestorId} onChange={(e) => setShareInvestorId(e.target.value)} style={{ width: "100%" }}>
              <option value="">Select matched investor…</option>
              {shareInvestors.map((inv) => (
                <option key={inv.investor_id} value={inv.investor_id}>
                  {inv.name}{inv.organization ? ` (${inv.organization})` : ""}
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: "flex", justifyContent: "flex-start" }}>
            <button
              type="submit"
              className="button button-small"
              style={{ whiteSpace: "nowrap" }}
              disabled={!shareInvestorId || (shareDocType === "pitch_deck" && !shareDocId) || (shareDocType === "startup_idea" && !startupIdea?.available)}
            >
              Share document
            </button>
          </div>
        </form>
        {shares.length === 0 ? (
          <div className="empty-state">No investors currently have access to your private documents.</div>
        ) : (
          <div className="ff-doc-table-wrap">
            <table className="ff-doc-table">
              <thead><tr><th>Investor</th><th>Document</th><th>Granted</th><th>Action</th></tr></thead>
              <tbody>
                {shares.map((s) => (
                  <tr key={s.share_id}>
                    <td><strong>{s.investor_name}</strong></td>
                    <td>{s.document_type === "startup_idea" ? "Startup idea PDF" : `Pitch deck (${s.document_id.slice(0, 8)}…)`}</td>
                    <td>{new Date(s.created_at).toLocaleDateString()}</td>
                    <td><button type="button" className="button button-danger button-small" onClick={() => revokeDocumentShare(s.share_id)}>Revoke</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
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
