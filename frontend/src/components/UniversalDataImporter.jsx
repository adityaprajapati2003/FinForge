import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { jsonRequest, request } from "../api/client.js";
import ErrorBanner from "./ErrorBanner.jsx";

const DATASET_OPTIONS = [
  { value: "monthly_sales_summary", label: "Company Sales / Financial Analytics (Monthly Summary)" },
  { value: "sales_transactions", label: "Transaction Data / Sales Analytics" },
  { value: "customer_records", label: "Customer Analytics" },
  { value: "customer_activity", label: "Customer Growth & Retention" },
  { value: "expenses_costs", label: "Financial Analytics (Expenses)" },
  { value: "milestones", label: "Founder Workspace / Milestones" },
  { value: "pitch_deck", label: "Documents / Pitch Deck Reviewer" },
  { value: "business_plan", label: "Documents / Business Analysis" },
  { value: "market_research", label: "Market Research" },
  { value: "investor_info", label: "Investor Navigator (Consent Review Staging)" },
  { value: "unknown", label: "Review / Mapping Required" },
];

const SEMANTIC_FIELDS = [
  { key: "tx_ref", label: "Transaction / Reference ID" },
  { key: "date", label: "Date / Period" },
  { key: "amount", label: "Amount / Revenue / Cost" },
  { key: "currency", label: "Currency" },
  { key: "customer_ref", label: "Customer ID / Name" },
  { key: "category", label: "Category / Segment" },
  { key: "status", label: "Status" },
  { key: "title", label: "Title / Name" },
  { key: "description", label: "Description / Notes" },
];

function formatSize(bytes) {
  const n = Number(bytes || 0);
  if (!n) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export default function UniversalDataImporter({ onImported }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [activeJob, setActiveJob] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [txAgg, setTxAgg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  const [datasetType, setDatasetType] = useState("");
  const [selectedSheet, setSelectedSheet] = useState("");
  const [dateFormat, setDateFormat] = useState("");
  const [revenueUnit, setRevenueUnit] = useState("INR");
  const [currency, setCurrency] = useState("INR");
  const [allowSynthetic, setAllowSynthetic] = useState(false);
  const [mappingOverride, setMappingOverride] = useState({});

  async function loadHistory() {
    try {
      const [jobsRes, txRes] = await Promise.all([
        request("/ingestion/jobs?limit=10"),
        request("/founders/me/transaction-aggregates"),
      ]);
      setJobs(jobsRes.jobs || []);
      setTxAgg(txRes?.has_data ? txRes : null);
    } catch {
      // Non-blocking history load
    }
  }

  useEffect(() => {
    loadHistory();
  }, []);

  // Poll queued/processing background jobs
  useEffect(() => {
    if (!activeJob || !["queued", "processing"].includes(activeJob.status)) return undefined;
    const timer = setInterval(async () => {
      try {
        const updated = await request(`/ingestion/jobs/${activeJob.id}`);
        setActiveJob(updated);
        if (updated.status === "completed") {
          setStatusMsg(
            `Imported ${updated.result_summary?.imported_rows ?? 0} record(s) into ${updated.result_summary?.destination || updated.selected_destination}.`
          );
          await loadHistory();
          if (onImported) onImported(updated);
        } else if (updated.status === "failed") {
          setError(updated.error_message || "Background import failed.");
          await loadHistory();
        }
      } catch {
        // Keep polling gracefully
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [activeJob]);

  function hydrateControls(job) {
    setActiveJob(job);
    setDatasetType(job.selected_dataset_type || job.detected_dataset_type || "unknown");
    setSelectedSheet(job.selected_sheet || "");
    setDateFormat(job.import_options?.date_format || job.analysis_report?.date_format_detected || "");
    setRevenueUnit(job.import_options?.revenue_unit || job.analysis_report?.unit_detected || "INR");
    setCurrency(job.import_options?.currency || job.analysis_report?.currency_detected || "INR");
    setAllowSynthetic(Boolean(job.import_options?.allow_synthetic));
    setMappingOverride(job.mapping_override || job.analysis_report?.mapping || {});
  }

  async function handleAnalyze(event) {
    event.preventDefault();
    if (!selectedFile) return;
    setError("");
    setStatusMsg("");
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", selectedFile);
      const job = await request("/ingestion/upload", { method: "POST", body: form });
      hydrateControls(job);
      setStatusMsg(
        `Analyzed ${job.filename} (${job.file_format.toUpperCase()}) · Detected: ${job.recommended_destination}. Review and confirm before importing.`
      );
      await loadHistory();
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRefreshPreview(overrides = {}) {
    if (!activeJob) return;
    setError("");
    setBusy(true);
    try {
      const updated = await request(
        `/ingestion/jobs/${activeJob.id}/preview`,
        jsonRequest("POST", {
          mapping_override: overrides.mappingOverride ?? mappingOverride,
          selected_sheet: overrides.selectedSheet ?? selectedSheet,
          selected_dataset_type: overrides.datasetType ?? datasetType,
          date_format: overrides.dateFormat ?? dateFormat,
          revenue_unit: overrides.revenueUnit ?? revenueUnit,
          currency: overrides.currency ?? currency,
          allow_synthetic: overrides.allowSynthetic ?? allowSynthetic,
        }),
      );
      hydrateControls(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmImport() {
    if (!activeJob) return;
    setError("");
    setStatusMsg("");
    setBusy(true);
    try {
      const updated = await request(
        `/ingestion/jobs/${activeJob.id}/confirm`,
        jsonRequest("POST", {
          mapping_override: mappingOverride,
          selected_dataset_type: datasetType,
          selected_sheet: selectedSheet || undefined,
          date_format: dateFormat,
          revenue_unit: revenueUnit,
          currency,
          allow_synthetic: allowSynthetic,
        }),
      );
      setActiveJob(updated);
      if (updated.status === "completed") {
        setStatusMsg(
          `Imported ${updated.result_summary?.imported_rows ?? 0} record(s) from ${updated.filename} into ${updated.result_summary?.destination || updated.selected_destination}.`
        );
        await loadHistory();
        if (onImported) onImported(updated);
      } else {
        setStatusMsg(`Background import started (${updated.status}). Progress updates automatically.`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRetry(jobId) {
    setError("");
    setBusy(true);
    try {
      const updated = await request(`/ingestion/jobs/${jobId}/retry`, { method: "POST" });
      hydrateControls(updated);
      await loadHistory();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const report = activeJob?.analysis_report || {};
  const headers = report.headers || [];

  return (
    <section className="panel ff-doc-list" aria-label="Universal data ingestion">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">UNIVERSAL DATA INGESTION</p>
          <h2>Smart import & automatic module routing</h2>
        </div>
        <span className="ff-doc-status-note">CSV · Excel (.xlsx/.xls) · JSON · JSONL · Parquet · ZIP · PDF</span>
      </div>

      {error && <ErrorBanner message={error} />}
      {statusMsg && <p role="status" className="inline-notice">{statusMsg}</p>}

      <form
        onSubmit={handleAnalyze}
        style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "12px", alignItems: "end", margin: "12px 0" }}
      >
        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", fontWeight: 600 }}>
          Select dataset file
          <input
            type="file"
            accept=".csv,.xlsx,.xls,.json,.jsonl,.ndjson,.parquet,.zip,.pdf"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            disabled={busy}
            style={{ width: "100%" }}
          />
        </label>
        <button type="submit" className="button button-small" disabled={busy || !selectedFile} style={{ whiteSpace: "nowrap" }}>
          {busy ? "Analyzing…" : "Analyze & preview"}
        </button>
      </form>

      {activeJob && (
        <div className="ff-sales-preview" role="region" aria-label="Universal import preview">
          <p>
            <strong>{activeJob.filename}</strong> ({activeJob.file_format.toUpperCase()} · {formatSize(activeJob.file_size_bytes)})
            {" · "}Rows: <strong>{Number(activeJob.row_count || 0).toLocaleString("en-IN")}</strong>
            {report.row_count_is_estimate ? " (est.)" : ""}
            {" · "}Frequency: <strong>{report.reporting_frequency || "unknown"}</strong>
            {" · "}Classification: <strong>{activeJob.data_classification}</strong>
          </p>

          {report.duplicate_upload_warning && (
            <p className="inline-notice" role="alert">{report.duplicate_upload_warning}</p>
          )}
          {(report.ambiguities || []).length > 0 && (
            <ul className="muted">
              {report.ambiguities.map((a, i) => <li key={i}>{a}</li>)}
            </ul>
          )}

          {["queued", "processing"].includes(activeJob.status) && (
            <p role="status" className="inline-notice">
              Processing {Number(activeJob.processed_rows || 0).toLocaleString("en-IN")} rows… ({activeJob.progress_pct}%)
            </p>
          )}

          <div
            className="ff-sales-mapping-grid"
            style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "10px", marginTop: "10px" }}
          >
            <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", fontWeight: 600 }}>
              Destination module
              <select
                value={datasetType}
                onChange={(e) => setDatasetType(e.target.value)}
                disabled={busy}
                style={{ width: "100%" }}
              >
                {DATASET_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>

            {(activeJob.sheet_names || []).length > 1 && (
              <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", fontWeight: 600 }}>
                Excel sheet
                <select
                  value={selectedSheet}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSelectedSheet(next);
                    handleRefreshPreview({ selectedSheet: next });
                  }}
                  disabled={busy}
                  style={{ width: "100%" }}
                >
                  {activeJob.sheet_names.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            )}

            <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", fontWeight: 600 }}>
              Date format
              <select value={dateFormat} onChange={(e) => setDateFormat(e.target.value)} disabled={busy} style={{ width: "100%" }}>
                <option value="">Auto-detect ({report.date_format_detected || "ISO"})</option>
                <option value="YYYY-MM">YYYY-MM</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                <option value="DD/MM/YYYY">DD/MM/YYYY (India/UK)</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY (US)</option>
              </select>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", fontWeight: 600 }}>
              Currency
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} disabled={busy} style={{ width: "100%" }}>
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($ → FX to INR)</option>
                <option value="EUR">EUR (€ → FX to INR)</option>
                <option value="GBP">GBP (£ → FX to INR)</option>
              </select>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", fontWeight: 600 }}>
              Amount unit
              <select value={revenueUnit} onChange={(e) => setRevenueUnit(e.target.value)} disabled={busy} style={{ width: "100%" }}>
                <option value="INR">INR (Exact ₹)</option>
                <option value="INR_THOUSAND">INR Thousand (K)</option>
                <option value="INR_LAKH">INR Lakh (L)</option>
                <option value="INR_CRORE">INR Crore (Cr)</option>
                <option value="AS_REPORTED">As reported</option>
              </select>
            </label>
          </div>

          {headers.length > 0 && (
            <div
              className="ff-sales-mapping-grid"
              style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px", marginTop: "12px" }}
            >
              {SEMANTIC_FIELDS.map((field) => (
                <label key={field.key} style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", fontWeight: 600 }}>
                  {field.label}
                  <select
                    value={mappingOverride[field.key] || ""}
                    onChange={(e) => setMappingOverride((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    disabled={busy}
                    style={{ width: "100%" }}
                  >
                    <option value="">— unmapped —</option>
                    {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </label>
              ))}
            </div>
          )}

          {activeJob.data_classification === "synthetic_demo" && (
            <label className="ff-inline-check" style={{ marginTop: "8px", display: "flex", gap: "8px", alignItems: "center" }}>
              <input
                type="checkbox"
                checked={allowSynthetic}
                onChange={(e) => setAllowSynthetic(e.target.checked)}
              />
              I understand this dataset is synthetic/demo data and must not be treated as verified real company performance.
            </label>
          )}

          {(report.sample_rows || []).length > 0 && headers.length > 0 && (
            <div className="ff-doc-table-wrap" style={{ marginTop: "8px" }}>
              <table className="ff-doc-table">
                <thead>
                  <tr>{headers.slice(0, 6).map((h) => <th key={h}>{h}</th>)}</tr>
                </thead>
                <tbody>
                  {report.sample_rows.slice(0, 5).map((r, i) => (
                    <tr key={i}>
                      {headers.slice(0, 6).map((h) => <td key={h}>{r[h] !== null && r[h] !== undefined ? String(r[h]) : "—"}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {(report.zip_entries || []).length > 0 && (
            <div className="ff-doc-table-wrap" style={{ marginTop: "8px" }}>
              <table className="ff-doc-table">
                <thead><tr><th>Archive entry</th><th>Format</th><th>Size</th><th>Status</th></tr></thead>
                <tbody>
                  {report.zip_entries.map((entry, idx) => (
                    <tr key={idx}>
                      <td>{entry.path}</td>
                      <td>{entry.format.toUpperCase()}</td>
                      <td>{formatSize(entry.size_bytes)}</td>
                      <td>{entry.supported ? "Supported" : "Unsupported"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ display: "flex", gap: "10px", marginTop: "10px", flexWrap: "wrap" }}>
            <button
              type="button"
              className="button button-small"
              disabled={busy || ["queued", "processing", "completed"].includes(activeJob.status)}
              onClick={handleConfirmImport}
            >
              {busy ? "Working…" : activeJob.status === "completed" ? "Imported" : "Confirm & import"}
            </button>
            <button
              type="button"
              className="button button-outline button-small"
              disabled={busy || ["queued", "processing"].includes(activeJob.status)}
              onClick={() => handleRefreshPreview()}
            >
              Re-analyze with mappings
            </button>
            {activeJob.result_summary?.destination_route && activeJob.status === "completed" && (
              <Link className="button button-outline button-small" to={activeJob.result_summary.destination_route}>
                Open destination
              </Link>
            )}
            <button type="button" className="button button-outline button-small" onClick={() => setActiveJob(null)}>
              Close preview
            </button>
          </div>
        </div>
      )}

      {txAgg && (
        <p className="muted" style={{ marginTop: "10px" }}>
          Transaction Analytics active: <strong>{Number(txAgg.total_transactions).toLocaleString("en-IN")}</strong> transactions totaling{" "}
          <strong>₹{Number(txAgg.total_amount_inr).toLocaleString("en-IN")}</strong> across{" "}
          <strong>{txAgg.fiscal_years.length}</strong> fiscal year(s) (stored separately from monthly Sales CSV).
        </p>
      )}

      {jobs.length > 0 && (
        <div className="ff-doc-table-wrap" style={{ marginTop: "12px" }}>
          <table className="ff-doc-table">
            <thead>
              <tr><th>File</th><th>Format</th><th>Destination</th><th>Rows</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td><strong>{job.filename}</strong><small>{job.data_classification}</small></td>
                  <td>{job.file_format.toUpperCase()}</td>
                  <td>{job.selected_destination || job.recommended_destination || "Review"}</td>
                  <td>{Number(job.row_count || 0).toLocaleString("en-IN")}</td>
                  <td>{job.status}{job.status === "processing" ? ` (${job.progress_pct}%)` : ""}</td>
                  <td>
                    <button type="button" className="button button-outline button-small" onClick={() => hydrateControls(job)}>
                      Inspect
                    </button>
                    {job.status === "failed" && (
                      <button type="button" className="button button-small" onClick={() => handleRetry(job.id)} style={{ marginLeft: "6px" }}>
                        Retry
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
