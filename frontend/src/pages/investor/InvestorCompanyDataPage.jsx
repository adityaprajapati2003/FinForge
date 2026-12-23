import { useEffect, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { downloadBlob, request } from "../../api/client.js";
import ConsentCenter from "../../components/ConsentCenter.jsx";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FounderIcon from "../../components/FounderIcons.jsx";
import { InvestorCard, InvestorEmpty, InvestorHeading, InvestorMetric, InvestorTabs } from "./InvestorUi.jsx";

function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const DOC_TABS = ["All Documents", "Company PDFs", "Sales Data", "Testimonials", "Shared With Me", "Upload & Consent"];
const CATEGORY_LABELS = {
  pitch_deck: "Pitch Deck",
  financials: "Financials",
  term_sheet: "Term Sheet",
  due_diligence: "Due Diligence",
  legal: "Legal",
  reports: "Reports",
  company_details: "Company PDF",
  sales: "Sales CSV",
  testimonials: "Testimonials",
};

export default function InvestorCompanyDataPage() {
  const { companyData, refreshCompanyData } = useOutletContext();
  const [companyName, setCompanyName] = useState("");
  const [sectionErrors, setSectionErrors] = useState({});
  const [sectionNotices, setSectionNotices] = useState({});
  const [busy, setBusy] = useState("");
  const [activeTab, setActiveTab] = useState("All Documents");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [startupFilter, setStartupFilter] = useState("");
  const [viewMode, setViewMode] = useState("List");
  const [sharedDocs, setSharedDocs] = useState([]);
  const [sharedLegalDocs, setSharedLegalDocs] = useState([]);
  const [uploadedDocs, setUploadedDocs] = useState([]);
  const [sharedError, setSharedError] = useState("");
  const [sharedLegalError, setSharedLegalError] = useState("");
  const [sharedLegalNotice, setSharedLegalNotice] = useState("");
  const [downloadingLegalId, setDownloadingLegalId] = useState("");

  useEffect(() => {
    setCompanyName(companyData?.company_details?.company_name || "");
  }, [companyData?.company_details?.company_name]);

  async function loadDocs({ preserveLegalError = false } = {}) {
    const [sharedRes, legalRes, ownRes] = await Promise.allSettled([
      request("/investors/me/shared-documents"),
      request("/investors/me/shared-legal-documents"),
      request("/investors/me/documents"),
    ]);
    if (sharedRes.status === "fulfilled") {
      setSharedDocs(Array.isArray(sharedRes.value) ? sharedRes.value : []);
      setSharedError("");
    } else {
      setSharedError(sharedRes.reason.message);
    }
    if (legalRes.status === "fulfilled") {
      setSharedLegalDocs(Array.isArray(legalRes.value?.documents) ? legalRes.value.documents : []);
      if (!preserveLegalError) setSharedLegalError("");
    } else {
      setSharedLegalDocs([]);
      setSharedLegalError(
        legalRes.reason?.status === 403
          ? "You are not currently authorized to view shared legal documents. Check your account consent settings."
          : legalRes.reason.message,
      );
    }
    if (ownRes.status === "fulfilled") {
      setUploadedDocs(Array.isArray(ownRes.value) ? ownRes.value : []);
    }
  }

  async function downloadSharedLegal(doc) {
    setDownloadingLegalId(doc.id);
    setSharedLegalError("");
    setSharedLegalNotice("");
    try {
      await downloadBlob(`/investors/me/shared-legal-documents/${doc.id}/download`, doc.filename);
      setSharedLegalNotice(`Downloaded '${doc.title || doc.filename}'.`);
    } catch (err) {
      if (err?.status === 403) {
        setSharedLegalError(`Access to '${doc.title || doc.filename}' has been revoked or is no longer authorized.`);
        await loadDocs({ preserveLegalError: true });
      } else {
        setSharedLegalError(err.message);
      }
    } finally {
      setDownloadingLegalId("");
    }
  }

  useEffect(() => {
    loadDocs();
  }, []);

  async function upload(event, endpoint, kind) {
    event.preventDefault();
    const form = event.currentTarget;
    const payload = new FormData(form);
    if (["company", "sales", "testimonials"].includes(kind)) payload.set("company_name", companyName.trim());
    setBusy(kind);
    setSectionErrors((prev) => ({ ...prev, [kind]: "" }));
    setSectionNotices((prev) => ({ ...prev, [kind]: "" }));
    try {
      const result = await request(endpoint, { method: "POST", body: payload });
      setSectionNotices((prev) => ({
        ...prev,
        [kind]:
          kind === "multi"
            ? `${result.filename} saved without overwriting existing documents.`
            : `${result.filename} validated and saved.`,
      }));
      form.reset();
      if (kind === "multi") {
        await loadDocs();
      } else {
        await refreshCompanyData();
      }
    } catch (requestError) {
      setSectionErrors((prev) => ({ ...prev, [kind]: requestError.message }));
    } finally {
      setBusy("");
    }
  }

  async function removeDocument(endpoint, kind, label) {
    if (!window.confirm(`Remove ${label}?`)) {
      return;
    }
    setBusy(`delete-${kind}`);
    setSectionErrors((prev) => ({ ...prev, [kind]: "" }));
    setSectionNotices((prev) => ({ ...prev, [kind]: "" }));
    try {
      await request(endpoint, { method: "DELETE" });
      setSectionNotices((prev) => ({
        ...prev,
        [kind]: `${label} removed from your workspace and storage.`,
      }));
      if (kind.startsWith("multi-")) {
        await loadDocs();
      } else {
        await refreshCompanyData();
      }
    } catch (requestError) {
      setSectionErrors((prev) => ({ ...prev, [kind]: requestError.message }));
    } finally {
      setBusy("");
    }
  }

  const pdfDone = Boolean(companyData?.company_details?.available);
  const salesDone = Boolean(companyData?.sales?.record_count >= 2);
  const testimonialsDone = Boolean(companyData?.testimonials?.record_count >= 1);

  const allDocuments = useMemo(() => {
    const list = [];
    if (companyData?.company_details) {
      list.push({
        id: "own-pdf",
        name: companyData.company_details.filename,
        subtitle: companyData.company_details.available ? "Dashboard unlocked" : "File missing on storage",
        startup: companyData.company_details.company_name || "My Company",
        type: "Company PDF",
        category: "Company PDFs",
        size: formatBytes(companyData.company_details.size_bytes),
        uploadedAt: companyData.company_details.uploaded_at,
        kind: "own",
        deleteEndpoint: "/investors/me/company-details",
        deleteKey: "company",
        deleteLabel: "company details PDF",
      });
    }
    if (companyData?.sales) {
      list.push({
        id: "own-sales",
        name: companyData.sales.filename,
        subtitle: `${companyData.sales.record_count} validated periods`,
        startup: companyData.company_details?.company_name || "My Company",
        type: "Sales CSV",
        category: "Sales Data",
        size: formatBytes(companyData.sales.size_bytes),
        uploadedAt: companyData.sales.uploaded_at,
        kind: "own",
        deleteEndpoint: "/investors/me/company-sales",
        deleteKey: "sales",
        deleteLabel: "sales CSV",
      });
    }
    if (companyData?.testimonials) {
      list.push({
        id: "own-testimonials",
        name: companyData.testimonials.filename,
        subtitle: `${companyData.testimonials.record_count} validated statements`,
        startup: companyData.company_details?.company_name || "My Company",
        type: "Testimonials",
        category: "Testimonials",
        size: formatBytes(companyData.testimonials.size_bytes),
        uploadedAt: companyData.testimonials.uploaded_at,
        kind: "own",
        deleteEndpoint: "/investors/me/company-testimonials",
        deleteKey: "testimonials",
        deleteLabel: "customer testimonials",
      });
    }
    uploadedDocs.forEach((doc) => {
      list.push({
        id: `multi-${doc.id}`,
        docId: doc.id,
        name: doc.filename,
        subtitle: doc.notes || "Uploaded document",
        startup: doc.company_name || "My Workspace",
        type: CATEGORY_LABELS[doc.category] || doc.category,
        category: doc.category === "company_details" ? "Company PDFs" : doc.category === "sales" ? "Sales Data" : doc.category === "testimonials" ? "Testimonials" : "All Documents",
        size: formatBytes(doc.size_bytes),
        uploadedAt: doc.created_at,
        kind: "multi",
        deleteEndpoint: `/investors/me/documents/${doc.id}`,
        deleteKey: `multi-${doc.id}`,
        deleteLabel: doc.filename,
      });
    });
    sharedDocs.forEach((doc) => {
      list.push({
        id: `shared-${doc.share_id}`,
        shareId: doc.share_id,
        name: doc.filename,
        subtitle: `Shared by ${doc.founder_name || "Founder"}`,
        startup: doc.startup_name || doc.founder_name || "Founder",
        type: (doc.document_type || "Shared").replaceAll("_", " "),
        category: "Shared With Me",
        size: formatBytes(doc.size_bytes),
        uploadedAt: doc.shared_at || doc.created_at,
        kind: "shared",
      });
    });
    sharedLegalDocs.forEach((doc) => {
      list.push({
        id: `shared-legal-${doc.id}`,
        legalDoc: doc,
        name: doc.title || doc.filename,
        subtitle: `${(doc.category || "other").replaceAll("_", " ")} · Shared by ${doc.founder_name || "Founder"}`,
        startup: doc.company_name || doc.founder_name || "Founder",
        type: "Legal",
        category: "Shared With Me",
        size: formatBytes(doc.size_bytes),
        uploadedAt: doc.shared_at || doc.created_at,
        kind: "shared_legal",
      });
    });
    return list;
  }, [companyData, uploadedDocs, sharedDocs, sharedLegalDocs]);

  const startupsList = useMemo(() => [...new Set(allDocuments.map((d) => d.startup).filter(Boolean))], [allDocuments]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allDocuments.filter((doc) => {
      if (activeTab !== "All Documents" && activeTab !== "Upload & Consent" && doc.category !== activeTab) return false;
      if (typeFilter && doc.type !== typeFilter) return false;
      if (startupFilter && doc.startup !== startupFilter) return false;
      if (q && !`${doc.name} ${doc.startup} ${doc.type}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allDocuments, activeTab, typeFilter, startupFilter, search]);

  const uploadedCount = allDocuments.filter((d) => d.kind === "own" || d.kind === "multi").length;

  return (
    <main className="ff-investor-page">
      <InvestorHeading
        eyebrow="Investor Dashboard > Documents"
        title="Documents"
        description="Manage and access all your investment-related documents in one place."
      />
      {sharedError && <ErrorBanner message={sharedError} />}

      <section className="ff-investor-metric-grid" aria-label="Document summary">
        <InvestorMetric icon="file" value={allDocuments.length} label="Total Documents" />
        <InvestorMetric icon="upload" value={uploadedCount} label="Uploaded by Me" />
        <InvestorMetric icon="user" value={sharedDocs.length + sharedLegalDocs.length} label="Startup Documents" />
        <InvestorMetric icon="check" value="Private" label="Secure & Encrypted" />
      </section>

      <InvestorTabs items={DOC_TABS} active={activeTab} onChange={setActiveTab} label="Document categories" />

      {activeTab === "Upload & Consent" ? (
        <div className="ff-investor-doc-upload-stack">
          <ConsentCenter />

          <InvestorCard title="Upload Investment Document (Multi-Document Library)" icon="upload">
            <p className="ff-investor-source-note">
              Add pitch decks, financials, term sheets, due diligence, legal, or reports without overwriting existing files.
            </p>
            {sectionErrors.multi && <ErrorBanner message={sectionErrors.multi} />}
            {sectionNotices.multi && <p className="inline-notice" role="status">{sectionNotices.multi}</p>}
            <form className="ff-investor-portfolio-form" onSubmit={(event) => upload(event, "/investors/me/documents", "multi")}>
              <label>
                Category
                <select name="category" defaultValue="pitch_deck">
                  <option value="pitch_deck">Pitch Deck</option>
                  <option value="financials">Financials</option>
                  <option value="term_sheet">Term Sheet</option>
                  <option value="due_diligence">Due Diligence</option>
                  <option value="legal">Legal</option>
                  <option value="reports">Reports</option>
                  <option value="company_details">Company PDF</option>
                </select>
              </label>
              <label>
                Startup / Company Name
                <input name="company_name" maxLength="160" placeholder="e.g. AlgoTest" />
              </label>
              <label>
                Document File (PDF, DOCX, PPTX, CSV, TXT · Max 50 MB)
                <input name="file" type="file" accept=".pdf,.docx,.pptx,.csv,.txt" required />
              </label>
              <label>
                Notes (optional)
                <input name="notes" maxLength="1000" placeholder="Version or context" />
              </label>
              <button className="button ff-investor-green-btn ff-investor-full-row" disabled={Boolean(busy)}>
                {busy === "multi" ? "Uploading…" : "Upload Document"}
              </button>
            </form>
          </InvestorCard>

          <section className="ff-investor-doc-forms-grid">
            <InvestorCard title="1. Company details PDF" icon="file">
              <p className="ff-investor-source-note">Required to unlock investor dashboard metrics. Only valid PDF files are accepted.</p>
              {companyData?.company_details && (
                <div className="ff-investor-file-chip">
                  <span>
                    <strong>{companyData.company_details.filename}</strong> ({formatBytes(companyData.company_details.size_bytes)})
                  </span>
                  <button
                    type="button"
                    className="ff-investor-inline-button"
                    disabled={Boolean(busy)}
                    onClick={() => removeDocument("/investors/me/company-details", "company", "company details PDF")}
                  >
                    {busy === "delete-company" ? "Removing…" : "Delete"}
                  </button>
                </div>
              )}
              {sectionErrors.company && <ErrorBanner message={sectionErrors.company} />}
              {sectionNotices.company && <p className="inline-notice" role="status">{sectionNotices.company}</p>}
              <form className="ff-investor-portfolio-form" onSubmit={(event) => upload(event, "/investors/me/company-details", "company")}>
                <label className="ff-investor-full-row">
                  Company name
                  <input value={companyName} onChange={(event) => setCompanyName(event.target.value)} required maxLength="160" />
                </label>
                <label className="ff-investor-full-row">
                  Company details PDF
                  <input name="file" type="file" accept=".pdf,application/pdf" required />
                </label>
                <button className="button ff-investor-green-btn ff-investor-full-row" disabled={Boolean(busy)}>
                  {busy === "company" ? "Validating & saving…" : pdfDone ? "Replace PDF" : "Upload PDF"}
                </button>
              </form>
            </InvestorCard>

            <InvestorCard title="2. Monthly sales CSV" icon="chart">
              <p className="ff-investor-source-note">Required columns: Month/Date (YYYY-MM) and Sales/Revenue/Monthly_Sales_INR.</p>
              {companyData?.sales && (
                <div className="ff-investor-file-chip">
                  <span>
                    <strong>{companyData.sales.filename}</strong> ({companyData.sales.record_count} periods)
                  </span>
                  <button
                    type="button"
                    className="ff-investor-inline-button"
                    disabled={Boolean(busy)}
                    onClick={() => removeDocument("/investors/me/company-sales", "sales", "sales CSV")}
                  >
                    {busy === "delete-sales" ? "Removing…" : "Delete"}
                  </button>
                </div>
              )}
              {sectionErrors.sales && <ErrorBanner message={sectionErrors.sales} />}
              {sectionNotices.sales && <p className="inline-notice" role="status">{sectionNotices.sales}</p>}
              <form className="ff-investor-portfolio-form" onSubmit={(event) => upload(event, "/investors/me/company-sales", "sales")}>
                <label className="ff-investor-full-row">
                  Sales CSV
                  <input name="file" type="file" accept=".csv,text/csv" required />
                </label>
                <button className="button ff-investor-green-btn ff-investor-full-row" disabled={Boolean(busy)}>
                  {busy === "sales" ? "Validating CSV…" : salesDone ? "Replace sales CSV" : "Upload sales CSV"}
                </button>
              </form>
            </InvestorCard>

            <InvestorCard title="3. Customer testimonials" icon="spark">
              <p className="ff-investor-source-note">Upload a UTF-8 .txt (one per line) or .csv with testimonial/quote/feedback column.</p>
              {companyData?.testimonials && (
                <div className="ff-investor-file-chip">
                  <span>
                    <strong>{companyData.testimonials.filename}</strong> ({companyData.testimonials.record_count} items)
                  </span>
                  <button
                    type="button"
                    className="ff-investor-inline-button"
                    disabled={Boolean(busy)}
                    onClick={() => removeDocument("/investors/me/company-testimonials", "testimonials", "customer testimonials")}
                  >
                    {busy === "delete-testimonials" ? "Removing…" : "Delete"}
                  </button>
                </div>
              )}
              {sectionErrors.testimonials && <ErrorBanner message={sectionErrors.testimonials} />}
              {sectionNotices.testimonials && <p className="inline-notice" role="status">{sectionNotices.testimonials}</p>}
              <form className="ff-investor-portfolio-form" onSubmit={(event) => upload(event, "/investors/me/company-testimonials", "testimonials")}>
                <label className="ff-investor-full-row">
                  Testimonial file
                  <input name="file" type="file" accept=".csv,.txt,text/csv,text/plain" required />
                </label>
                <button className="button ff-investor-green-btn ff-investor-full-row" disabled={Boolean(busy)}>
                  {busy === "testimonials" ? "Validating file…" : testimonialsDone ? "Replace testimonials" : "Upload testimonials"}
                </button>
              </form>
            </InvestorCard>
          </section>

          <div className="button-row">
            {pdfDone && <Link className="button ff-investor-green-btn" to="/investor/dashboard">Go to dashboard</Link>}
            <Link className="button button-outline" to="/investor/fundability">Go to fundability</Link>
          </div>
        </div>
      ) : (
        <section className="ff-investor-discover-layout">
          <aside className="ff-investor-filter-sidebar" aria-label="Document filters">
            <div className="ff-investor-filter-head">
              <strong>Filters</strong>
              <button
                type="button"
                className="ff-investor-text-link ff-investor-link-btn"
                onClick={() => {
                  setTypeFilter("");
                  setStartupFilter("");
                  setSearch("");
                }}
              >
                Reset Filters
              </button>
            </div>
            <div className="ff-investor-filter-group">
              <h4>Document Type</h4>
              {["Pitch Deck", "Financials", "Term Sheet", "Due Diligence", "Legal", "Company PDF", "Sales CSV", "Testimonials"].map((typeName) => {
                const count = allDocuments.filter((d) => d.type === typeName).length;
                return (
                  <label key={typeName} className="ff-investor-filter-check">
                    <input
                      type="checkbox"
                      checked={typeFilter === typeName}
                      onChange={() => setTypeFilter((prev) => (prev === typeName ? "" : typeName))}
                    />
                    <span>{typeName}</span>
                    <small>({count})</small>
                  </label>
                );
              })}
            </div>
            <div className="ff-investor-filter-group">
              <h4>Startup</h4>
              <select value={startupFilter} onChange={(e) => setStartupFilter(e.target.value)} aria-label="Filter by startup">
                <option value="">All Startups</option>
                {startupsList.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          </aside>

          <div className="ff-investor-doc-main">
            <div className="ff-investor-doc-toolbar">
              <label className="ff-investor-search-input">
                <FounderIcon name="search" size={16} />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search documents by name, startup, or type..."
                  aria-label="Search documents"
                />
              </label>
              <div className="ff-investor-view-toggle">
                {["Grid", "List"].map((mode) => (
                  <button key={mode} type="button" className={viewMode === mode ? "is-active" : ""} onClick={() => setViewMode(mode)}>
                    {mode}
                  </button>
                ))}
              </div>
              <button type="button" className="button ff-investor-green-btn" onClick={() => setActiveTab("Upload & Consent")}>
                + Upload Document
              </button>
            </div>

            <InvestorCard title={`Documents (${filteredDocs.length})`} icon="file">
              {filteredDocs.length ? (
                <div className="ff-table-scroll">
                  <table className="ff-table ff-investor-doc-table" aria-label="Documents list">
                    <thead>
                      <tr>
                        <th>Document Name</th>
                        <th>Startup</th>
                        <th>Type</th>
                        <th>Size</th>
                        <th>Uploaded On</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDocs.map((doc) => (
                        <tr key={doc.id}>
                          <td>
                            <strong>{doc.name}</strong>
                            <small className="ff-investor-doc-sub">{doc.subtitle}</small>
                          </td>
                          <td>{doc.startup}</td>
                          <td>
                            <span className="ff-investor-status-pill">{doc.type}</span>
                          </td>
                          <td>{doc.size}</td>
                          <td>{doc.uploadedAt ? new Date(doc.uploadedAt).toLocaleDateString() : "—"}</td>
                          <td style={{ display: "flex", gap: "8px" }}>
                            {doc.kind === "shared" && (
                              <button
                                type="button"
                                className="ff-investor-inline-button"
                                onClick={() =>
                                  downloadBlob(`/investors/me/shared-documents/${doc.shareId}/download`, doc.name).catch((e) =>
                                    setSharedError(e.message),
                                  )
                                }
                              >
                                Download
                              </button>
                            )}
                            {doc.kind === "shared_legal" && (
                              <button
                                type="button"
                                className="ff-investor-inline-button"
                                disabled={downloadingLegalId === doc.legalDoc.id}
                                onClick={() => downloadSharedLegal(doc.legalDoc)}
                              >
                                {downloadingLegalId === doc.legalDoc.id ? "Downloading…" : "Download"}
                              </button>
                            )}
                            {doc.kind === "multi" && (
                              <button
                                type="button"
                                className="ff-investor-inline-button"
                                onClick={() =>
                                  downloadBlob(`/investors/me/documents/${doc.docId}/download`, doc.name).catch((e) =>
                                    setSharedError(e.message),
                                  )
                                }
                              >
                                Download
                              </button>
                            )}
                            {(doc.kind === "own" || doc.kind === "multi") && (
                              <button
                                type="button"
                                className="ff-investor-inline-button"
                                disabled={Boolean(busy)}
                                onClick={() => removeDocument(doc.deleteEndpoint, doc.deleteKey, doc.deleteLabel)}
                              >
                                Delete
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <InvestorEmpty>
                  No documents match the current filters.{" "}
                  <button type="button" className="ff-investor-inline-button" onClick={() => setActiveTab("Upload & Consent")}>
                    Upload documents →
                  </button>
                </InvestorEmpty>
              )}
            </InvestorCard>

            {(activeTab === "All Documents" || activeTab === "Shared With Me") && (
              <InvestorCard title={`Shared Legal Documents (${sharedLegalDocs.length})`} icon="check">
                <p className="ff-investor-source-note">
                  Only legal documents explicitly shared with your account by founders appear here. Private or unshared founder files are never exposed.
                </p>
                {sharedLegalError && <ErrorBanner message={sharedLegalError} />}
                {sharedLegalNotice && <p className="inline-notice" role="status">{sharedLegalNotice}</p>}
                {sharedLegalDocs.length ? (
                  <div className="ff-table-scroll">
                    <table className="ff-table ff-investor-doc-table" aria-label="Shared legal documents">
                      <thead>
                        <tr>
                          <th>Document Title</th>
                          <th>Company</th>
                          <th>Category</th>
                          <th>Sharing Info</th>
                          <th>Size</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sharedLegalDocs.map((doc) => (
                          <tr key={doc.id}>
                            <td>
                              <strong>{doc.title}</strong>
                              <small className="ff-investor-doc-sub">{doc.filename}</small>
                            </td>
                            <td>
                              <strong>{doc.company_name || "Unnamed startup"}</strong>
                              <small className="ff-investor-doc-sub">
                                Shared by {doc.founder_name || "Founder"}
                              </small>
                            </td>
                            <td>
                              <span className="ff-investor-status-pill">
                                {(doc.category || "other").replaceAll("_", " ")}
                              </span>
                            </td>
                            <td>
                              <span>{doc.shared_at ? `Shared ${new Date(doc.shared_at).toLocaleDateString()}` : "Explicitly shared"}</span>
                              <small className="ff-investor-doc-sub">
                                {doc.visibility || "shared_only"} · {doc.verification_status || "self_reported"}
                              </small>
                            </td>
                            <td>{formatBytes(doc.size_bytes)}</td>
                            <td>
                              <button
                                type="button"
                                className="ff-investor-inline-button"
                                disabled={downloadingLegalId === doc.id}
                                onClick={() => downloadSharedLegal(doc)}
                              >
                                {downloadingLegalId === doc.id ? "Downloading…" : "Download"}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <InvestorEmpty>
                    No legal documents have been shared with you yet. Founders must explicitly grant your account access before their legal vault files appear here.
                  </InvestorEmpty>
                )}
              </InvestorCard>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
