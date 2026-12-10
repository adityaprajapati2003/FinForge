import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { request } from "../../api/client.js";
import ConsentCenter from "../../components/ConsentCenter.jsx";
import ErrorBanner from "../../components/ErrorBanner.jsx";

function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function InvestorCompanyDataPage() {
  const { companyData, refreshCompanyData } = useOutletContext();
  const [companyName, setCompanyName] = useState("");
  const [sectionErrors, setSectionErrors] = useState({});
  const [sectionNotices, setSectionNotices] = useState({});
  const [busy, setBusy] = useState("");

  useEffect(() => {
    setCompanyName(companyData?.company_details?.company_name || "");
  }, [companyData?.company_details?.company_name]);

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
        [kind]: `${result.filename} validated and saved. Uploading again replaces this file.`,
      }));
      form.reset();
      await refreshCompanyData();
    } catch (requestError) {
      setSectionErrors((prev) => ({ ...prev, [kind]: requestError.message }));
    } finally {
      setBusy("");
    }
  }

  async function removeDocument(endpoint, kind, label) {
    if (!window.confirm(`Remove your uploaded ${label}? Associated metrics will lock until replaced.`)) {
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
      await refreshCompanyData();
    } catch (requestError) {
      setSectionErrors((prev) => ({ ...prev, [kind]: requestError.message }));
    } finally {
      setBusy("");
    }
  }

  const pdfDone = Boolean(companyData?.company_details?.available);
  const salesDone = Boolean(companyData?.sales?.record_count >= 2);
  const testimonialsDone = Boolean(companyData?.testimonials?.record_count >= 1);

  return (
    <main className="investor-page">
      <p className="eyebrow">COMPANY DOCUMENTS</p>
      <h1>Upload and manage company evidence</h1>
      <p className="muted">
        Upload the required company-details PDF to unlock your dashboard, plus a validated sales CSV
        and customer testimonials to unlock evidence-backed analysis.
      </p>

      <section className="investor-metric-grid" aria-label="Upload checklist status">
        <article className="investor-metric-card">
          <span className="eyebrow">1. COMPANY DETAILS PDF</span>
          <strong>{pdfDone ? "Uploaded" : "Required"}</strong>
          <small>{pdfDone ? companyData.company_details.filename : "Unlocks dashboard access"}</small>
        </article>
        <article className="investor-metric-card">
          <span className="eyebrow">2. SALES CSV</span>
          <strong>{salesDone ? `${companyData.sales.record_count} periods` : "Pending"}</strong>
          <small>{salesDone ? companyData.sales.filename : "Requires >= 2 dated rows"}</small>
        </article>
        <article className="investor-metric-card">
          <span className="eyebrow">3. TESTIMONIALS</span>
          <strong>{testimonialsDone ? `${companyData.testimonials.record_count} items` : "Pending"}</strong>
          <small>{testimonialsDone ? companyData.testimonials.filename : "CSV or plain text"}</small>
        </article>
      </section>

      <ConsentCenter />

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">REQUIRED · STEP 1</p>
            <h2>Company details PDF</h2>
          </div>
          <span className={`pill ${pdfDone ? "pill-green" : ""}`}>{pdfDone ? "Uploaded" : "Missing"}</span>
        </div>
        {companyData?.company_details && (
          <div className={pdfDone ? "welcome-strip" : "investor-locked-card"}>
            <div>
              <strong>{companyData.company_details.filename}</strong>
              <small>
                {companyData.company_details.company_name} · {formatBytes(companyData.company_details.size_bytes)} ·{" "}
                Uploaded {new Date(companyData.company_details.uploaded_at).toLocaleString()}
                {pdfDone ? " · Dashboard unlocked" : " · File missing on storage; re-upload"}
              </small>
            </div>
            <button
              type="button"
              className="button button-danger button-small"
              disabled={Boolean(busy)}
              onClick={() => removeDocument("/investors/me/company-details", "company", "company details PDF")}
            >
              {busy === "delete-company" ? "Removing…" : "Delete PDF"}
            </button>
          </div>
        )}
        {sectionErrors.company && <ErrorBanner message={sectionErrors.company} />}
        {sectionNotices.company && <p className="inline-notice" role="status">{sectionNotices.company}</p>}
        <form className="form-stack" onSubmit={(event) => upload(event, "/investors/me/company-details", "company")}>
          <label>
            Company name
            <input value={companyName} onChange={(event) => setCompanyName(event.target.value)} required maxLength="160" />
          </label>
          <label>
            Company details PDF
            <input name="file" type="file" accept=".pdf,application/pdf" required />
          </label>
          <button className="button" disabled={Boolean(busy)}>
            {busy === "company" ? "Validating & saving…" : pdfDone ? "Replace PDF" : "Upload PDF"}
          </button>
        </form>
        <small className="muted">Only valid PDF files are accepted. The file is stored privately on disk; automated PDF text extraction is not enabled.</small>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">REQUIRED FOR ANALYSIS · STEP 2</p>
            <h2>Monthly sales CSV</h2>
          </div>
          <span className={`pill ${salesDone ? "pill-green" : ""}`}>{salesDone ? "Validated" : "Missing"}</span>
        </div>
        <p className="muted">
          Required columns: <code>Month</code>/<code>Date</code> (YYYY-MM) and <code>Sales</code>/<code>Revenue</code>/<code>Monthly_Sales_INR</code>.
          Optional unit-economics columns (transactions, active/new/churned customers, retention/churn rates, revenue per customer) are retained when provided.
        </p>
        {companyData?.sales && (
          <div className="welcome-strip">
            <div>
              <strong>{companyData.sales.filename}</strong>
              <small>
                {companyData.sales.record_count} validated periods · Uploaded {new Date(companyData.sales.uploaded_at).toLocaleString()}
              </small>
            </div>
            <button
              type="button"
              className="button button-danger button-small"
              disabled={Boolean(busy)}
              onClick={() => removeDocument("/investors/me/company-sales", "sales", "sales CSV")}
            >
              {busy === "delete-sales" ? "Removing…" : "Delete CSV"}
            </button>
          </div>
        )}
        {sectionErrors.sales && <ErrorBanner message={sectionErrors.sales} />}
        {sectionNotices.sales && <p className="inline-notice" role="status">{sectionNotices.sales}</p>}
        <form className="form-stack" onSubmit={(event) => upload(event, "/investors/me/company-sales", "sales")}>
          <label>
            Sales CSV
            <input name="file" type="file" accept=".csv,text/csv" required />
          </label>
          <button className="button button-outline" disabled={Boolean(busy)}>
            {busy === "sales" ? "Validating CSV…" : salesDone ? "Replace sales CSV" : "Upload sales CSV"}
          </button>
        </form>

        {companyData?.sales?.rows?.length > 0 && (
          <div className="ff-table-scroll">
            <table className="ff-table" aria-label="Validated sales rows preview">
              <thead>
                <tr>
                  <th>Period</th>
                  <th>Revenue</th>
                  <th>Transactions</th>
                  <th>Active Customers</th>
                  <th>Retention</th>
                </tr>
              </thead>
              <tbody>
                {companyData.sales.rows.slice(-6).map((row) => (
                  <tr key={row.period}>
                    <td>{row.period}</td>
                    <td>{Number(row.revenue).toLocaleString("en-IN")} ({row.revenue_unit})</td>
                    <td>{row.transactions ?? "—"}</td>
                    <td>{row.active_customers_end ?? "—"}</td>
                    <td>{row.retention_rate != null ? `${row.retention_rate}%` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">REQUIRED FOR ANALYSIS · STEP 3</p>
            <h2>Customer testimonials</h2>
          </div>
          <span className={`pill ${testimonialsDone ? "pill-green" : ""}`}>{testimonialsDone ? "Validated" : "Missing"}</span>
        </div>
        <p className="muted">
          Upload a UTF-8 <code>.txt</code> file (one statement per line) or a <code>.csv</code> with a{" "}
          <code>testimonial</code>, <code>quote</code>, <code>feedback</code>, or <code>Testimonial_Text</code> column.
        </p>
        {companyData?.testimonials && (
          <div className="welcome-strip">
            <div>
              <strong>{companyData.testimonials.filename}</strong>
              <small>
                {companyData.testimonials.record_count} validated statements · Uploaded {new Date(companyData.testimonials.uploaded_at).toLocaleString()}
              </small>
            </div>
            <button
              type="button"
              className="button button-danger button-small"
              disabled={Boolean(busy)}
              onClick={() => removeDocument("/investors/me/company-testimonials", "testimonials", "customer testimonials")}
            >
              {busy === "delete-testimonials" ? "Removing…" : "Delete testimonials"}
            </button>
          </div>
        )}
        {sectionErrors.testimonials && <ErrorBanner message={sectionErrors.testimonials} />}
        {sectionNotices.testimonials && <p className="inline-notice" role="status">{sectionNotices.testimonials}</p>}
        <form className="form-stack" onSubmit={(event) => upload(event, "/investors/me/company-testimonials", "testimonials")}>
          <label>
            Testimonial file
            <input name="file" type="file" accept=".csv,.txt,text/csv,text/plain" required />
          </label>
          <button className="button button-outline" disabled={Boolean(busy)}>
            {busy === "testimonials" ? "Validating file…" : testimonialsDone ? "Replace testimonials" : "Upload testimonials"}
          </button>
        </form>
        {companyData?.testimonials?.items?.length > 0 && (
          <ul className="evidence-list">
            {companyData.testimonials.items.slice(0, 3).map((item, index) => (
              <li key={index}>“{item}”</li>
            ))}
          </ul>
        )}
        <p className="investor-data-disclaimer">
          Files explicitly classified as synthetic, fictional, illustrative, or sample data are rejected
          and cannot unlock analysis. Enable company data storage in the privacy controls above before uploading.
        </p>
      </section>

      <div className="button-row">
        {pdfDone && <Link className="button" to="/investor/dashboard">Go to dashboard</Link>}
        <Link className="button button-outline" to="/investor/fundability">Go to fundability</Link>
      </div>
    </main>
  );
}
