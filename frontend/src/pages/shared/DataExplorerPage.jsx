import { useEffect, useState } from "react";
import { request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";

export default function DataExplorerPage() {
  const [explorer, setExplorer] = useState(null);
  const [demo, setDemo] = useState(null);
  const [tab, setTab] = useState("Explorer");
  const [classification, setClassification] = useState("");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      if (classification) qs.set("classification", classification);
      if (q.trim()) qs.set("q", q.trim());
      const [exp, dm] = await Promise.all([
        request(`/data-ecosystem/explorer?${qs}`),
        request("/demo/workspace"),
      ]);
      setExplorer(exp);
      setDemo(dm);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [classification]);

  return (
    <main className="dashboard wrap">
      <p className="eyebrow">DATA ECOSYSTEM &amp; DEMO WORKSPACE</p>
      <h1>External Data Explorer &amp; Isolated Demo</h1>
      <p className="muted">
        Public research datasets and DEMO/SIMULATED records are strictly separated from real user portfolios and transactions.
      </p>
      {error && <ErrorBanner message={error} />}

      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        {["Explorer", "Demo Workspace (SIMULATED)"].map((t) => (
          <button
            key={t}
            type="button"
            className={`button button-small ${tab === t ? "" : "button-outline"}`}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingInline />
      ) : tab === "Explorer" ? (
        <div style={{ display: "grid", gap: 16 }}>
          <section className="panel">
            <h2>Datasets ({explorer?.total_datasets ?? 0}) · Matching Records ({explorer?.total_records ?? 0})</h2>
            <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
              <select value={classification} onChange={(e) => setClassification(e.target.value)} aria-label="Filter by classification">
                <option value="">All Classifications</option>
                <option value="public_external">Public External</option>
                <option value="synthetic_demo">Synthetic Demo</option>
                <option value="research_training">Research / Training</option>
              </select>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search records..." />
              <button type="button" className="button button-small" onClick={load}>Search</button>
            </div>
            {(explorer?.datasets || []).length ? (
              <div className="ff-table-scroll">
                <table className="ff-table">
                  <thead>
                    <tr>
                      <th>Source</th>
                      <th>Classification</th>
                      <th>Licence</th>
                      <th>Version</th>
                      <th>Records</th>
                      <th>Quality</th>
                    </tr>
                  </thead>
                  <tbody>
                    {explorer.datasets.map((d) => (
                      <tr key={d.id}>
                        <td><strong>{d.source_name}</strong></td>
                        <td>{d.data_classification}</td>
                        <td>{d.licence}</td>
                        <td>{d.dataset_version}</td>
                        <td>{d.record_count}</td>
                        <td>{d.quality_score != null ? `${d.quality_score}%` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state">No external datasets imported yet.</div>
            )}
          </section>

          <section className="panel">
            <h2>Imported Records Preview</h2>
            {(explorer?.records || []).length ? (
              <div className="ff-table-scroll">
                <table className="ff-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Type</th>
                      <th>Classification</th>
                      <th>Sector</th>
                      <th>Geography</th>
                      <th>Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {explorer.records.map((r) => (
                      <tr key={r.id}>
                        <td><strong>{r.name}</strong></td>
                        <td>{r.record_type}</td>
                        <td>{r.data_classification}</td>
                        <td>{r.sector || "—"}</td>
                        <td>{r.geography || "—"}</td>
                        <td>{r.source_name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state">No records match the selected filters.</div>
            )}
          </section>
        </div>
      ) : (
        <section className="panel">
          <p className="inline-notice">{demo?.banner}</p>
          <h2>Demo Startups ({demo?.startups?.length ?? 0})</h2>
          <div className="matches-list">
            {(demo?.startups || []).map((s) => (
              <article className="match-card" key={s.external_record_id}>
                <strong>{s.name}</strong>
                <span>{s.sector} · {s.stage} · {s.geography}</span>
                <p>{s.thesis}</p>
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
