import { useCallback, useEffect, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import { InvestorCard, InvestorEmpty, InvestorHeading, InvestorMetric, InvestorTabs } from "./InvestorUi.jsx";
import { buildPortfolioTimeline } from "./portfolioTimeline.js";

const tabs = ["Overview", "My Investments", "Performance", "Company Updates", "Exits"];
const ALLOCATION_COLORS = ["#16a34a", "#3b82f6", "#f59e0b", "#8b5cf6", "#94a3b8"];
const money = (value) =>
  value == null
    ? "Unavailable"
    : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
const isoDate = () => new Date().toISOString().slice(0, 10);

function RecordEditForm({ kind, record, onCancel, onSave, busy }) {
  const [transactionType, setTransactionType] = useState(record.transaction_type || "investment");
  const dateValue = (kind === "transaction" ? record.transacted_at : record.valued_at)?.slice(0, 10) || isoDate();
  return (
    <form
      className="ff-investor-portfolio-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(event, kind === "transaction" ? "transactions" : "valuations", record);
      }}
    >
      {kind === "transaction" ? (
        <>
          <label>
            Transaction type
            <select name="transaction_type" value={transactionType} onChange={(event) => setTransactionType(event.target.value)}>
              <option value="investment">Initial investment</option>
              <option value="follow_on">Follow-on investment</option>
              <option value="realization">Realization / exit proceeds</option>
            </select>
          </label>
          <label>
            Amount (INR)
            <input name="amount" type="number" min="0.01" step="0.01" defaultValue={record.amount} required />
          </label>
          {transactionType === "realization" && (
            <label>
              Cost basis (INR)
              <input name="cost_basis" type="number" min="0.01" step="0.01" defaultValue={record.cost_basis ?? ""} required />
            </label>
          )}
          <label>
            Transaction date
            <input name="record_date" type="date" max={isoDate()} defaultValue={dateValue} required />
          </label>
        </>
      ) : (
        <>
          <label>
            Current value (INR)
            <input name="value" type="number" min="0" step="0.01" defaultValue={record.value} required />
          </label>
          <label>
            Valuation date
            <input name="record_date" type="date" max={isoDate()} defaultValue={dateValue} required />
          </label>
        </>
      )}
      <label className="ff-investor-full-row">
        Source note
        <input name="source_note" maxLength={1000} defaultValue={record.source_note || ""} />
      </label>
      <div className="ff-investor-card-actions">
        <button className="button button-small" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </button>
        <button className="button button-outline button-small" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function InvestorPortfolioPage() {
  const [active, setActive] = useState("Overview");
  const [perfMetric, setPerfMetric] = useState("Value");
  const [stageFilter, setStageFilter] = useState("All");
  const [portfolio, setPortfolio] = useState(null);
  const [milestones, setMilestones] = useState([]);
  const [startups, setStartups] = useState([]);
  const [startupLoadError, setStartupLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    const [portfolioResult, matchResult, milestoneResult] = await Promise.allSettled([
      request("/investors/me/portfolio"),
      request("/startups/discover?page=1&page_size=100"),
      request("/investors/me/portfolio/milestones"),
    ]);
    if (portfolioResult.status === "fulfilled") setPortfolio(portfolioResult.value);
    else {
      setPortfolio(null);
      setError(portfolioResult.reason.message);
    }
    if (matchResult.status === "fulfilled") {
      setStartups(matchResult.value.results || []);
      setStartupLoadError("");
    } else {
      setStartups([]);
      setStartupLoadError(matchResult.reason.message);
    }
    if (milestoneResult.status === "fulfilled" && Array.isArray(milestoneResult.value)) {
      setMilestones(milestoneResult.value);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function saveRecord(event, kind) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const startupId = data.get("startup_id");
    const payload =
      kind === "transaction"
        ? {
            startup_id: startupId,
            transaction_type: data.get("transaction_type"),
            amount: Number(data.get("amount")),
            cost_basis: data.get("transaction_type") === "realization" ? Number(data.get("cost_basis")) : null,
            transacted_at: new Date(`${data.get("transacted_at")}T12:00:00Z`).toISOString(),
            source_note: data.get("source_note"),
          }
        : {
            startup_id: startupId,
            value: Number(data.get("value")),
            valued_at: new Date(`${data.get("valued_at")}T12:00:00Z`).toISOString(),
            source_note: data.get("source_note"),
          };
    setBusy(kind);
    setError("");
    try {
      await request(`/investors/me/portfolio/${kind === "transaction" ? "transactions" : "valuations"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      form.reset();
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy("");
    }
  }

  async function removeRecord(kind, id) {
    if (!window.confirm("Remove this investor-owned record? Portfolio metrics will recalculate.")) return;
    setBusy(id);
    setError("");
    try {
      await request(`/investors/me/portfolio/${kind}/${id}`, { method: "DELETE" });
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy("");
    }
  }

  async function saveEditedRecord(event, kind, record) {
    const data = new FormData(event.currentTarget);
    const payload =
      kind === "transactions"
        ? {
            startup_id: record.startup_id,
            transaction_type: data.get("transaction_type"),
            amount: Number(data.get("amount")),
            cost_basis: data.get("transaction_type") === "realization" ? Number(data.get("cost_basis")) : null,
            transacted_at: new Date(`${data.get("record_date")}T12:00:00Z`).toISOString(),
            source_note: data.get("source_note"),
          }
        : {
            startup_id: record.startup_id,
            value: Number(data.get("value")),
            valued_at: new Date(`${data.get("record_date")}T12:00:00Z`).toISOString(),
            source_note: data.get("source_note"),
          };
    setBusy(record.id);
    setError("");
    try {
      await request(`/investors/me/portfolio/${kind}/${record.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setEditing(null);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy("");
    }
  }

  function editForm(kind, record) {
    return (
      editing?.id === record.id &&
      editing.kind === kind && (
        <RecordEditForm
          kind={kind === "transactions" ? "transaction" : "valuation"}
          record={record}
          onCancel={() => setEditing(null)}
          onSave={saveEditedRecord}
          busy={busy === record.id}
        />
      )
    );
  }

  const summary = portfolio?.summary || {};
  const holdings = portfolio?.holdings || [];
  const transactions = portfolio?.transactions || [];
  const allocation = summary.allocation || [];

  const performanceSeries = useMemo(() => buildPortfolioTimeline(portfolio), [portfolio]);
  const selectedChartField = perfMetric === "MOIC" ? "moic" : perfMetric === "Returns" ? "returns" : "portfolio_value";
  const hasSelectedChartData = performanceSeries.some((item) => item[selectedChartField] != null);

  const topPerformers = useMemo(
    () =>
      holdings
        .filter((item) => item.current_valuation != null && Number(item.amount_invested) > 0)
        .map((item) => ({ ...item, multiple: Number(item.current_valuation) / Number(item.amount_invested) }))
        .sort((a, b) => b.multiple - a.multiple)
        .slice(0, 4),
    [holdings],
  );

  const filteredHoldings = useMemo(() => {
    if (stageFilter === "All") return holdings;
    return holdings.filter((item) => (item.stage || "").toLowerCase().replaceAll("_", " ") === stageFilter.toLowerCase());
  }, [holdings, stageFilter]);

  return (
    <main className="ff-investor-page">
      <InvestorHeading
        eyebrow="Investor Dashboard > Portfolio"
        title="Investment"
        accent="Portfolio"
        description="Manage your investments, track performance, and monitor portfolio companies."
      />
      {error && <ErrorBanner message={error} />}
      {startupLoadError && <ErrorBanner message={`Eligible startups could not be loaded: ${startupLoadError}`} />}

      <section className="ff-investor-metric-grid">
        <InvestorMetric icon="layers" value={money(summary.total_invested)} label="Total Invested" />
        <InvestorMetric icon="building" value={summary.portfolio_companies ?? 0} label="Portfolio Companies" />
        <InvestorMetric icon="trend" value={summary.moic == null ? "Unavailable" : `${Number(summary.moic).toFixed(2)}x`} label="Portfolio Multiple (MOIC)" />
        <InvestorMetric icon="chart" value={summary.irr == null ? "Unavailable" : `${(Number(summary.irr) * 100).toFixed(2)}%`} label="IRR (Annualized)" />
      </section>

      <InvestorTabs items={tabs} active={active} onChange={setActive} label="Portfolio sections" />

      {loading ? (
        <LoadingInline />
      ) : active === "Overview" ? (
        <>
          <section className="ff-investor-portfolio-top-row">
            <InvestorCard
              title="Portfolio Performance"
              icon="trend"
              action={
                <div className="ff-investor-seg-pills">
                  {["Value", "Returns", "MOIC"].map((label) => (
                    <button key={label} type="button" className={perfMetric === label ? "is-active" : ""} onClick={() => setPerfMetric(label)}>
                      {label}
                    </button>
                  ))}
                </div>
              }
            >
              {hasSelectedChartData ? (
                <div className="ff-investor-chart-box">
                  <ResponsiveContainer width="100%" height={180}>
                    <AreaChart data={performanceSeries}>
                      <defs>
                        <linearGradient id="ffPortPerfGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#16a34a" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#16a34a" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="period" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} width={52} />
                      <Tooltip formatter={(val) => [val == null ? "Unavailable" : perfMetric === "MOIC" ? `${Number(val).toFixed(2)}x` : money(val), perfMetric]} />
                      <Area
                        type="monotone"
                        dataKey={selectedChartField}
                        stroke="#16a34a"
                        strokeWidth={2.5}
                        fill="url(#ffPortPerfGrad)"
                        connectNulls={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <InvestorEmpty>
                  Portfolio value: {money(summary.portfolio_value)}.{" "}
                  <button type="button" className="ff-investor-inline-button" onClick={() => setActive("My Investments")}>
                    Record transactions &amp; valuations in My Investments →
                  </button>
                </InvestorEmpty>
              )}
            </InvestorCard>

            <InvestorCard title="Portfolio Allocation" icon="chart">
              {allocation.length ? (
                <div className="ff-investor-allocation-body">
                  <div className="ff-investor-donut-wrap">
                    <ResponsiveContainer width={150} height={150}>
                      <PieChart>
                        <Pie data={allocation} dataKey="value" nameKey="sector" innerRadius={44} outerRadius={66} paddingAngle={2}>
                          {allocation.map((entry, idx) => (
                            <Cell key={entry.sector} fill={ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="ff-investor-allocation-legend">
                    {allocation.map((item, idx) => (
                      <li key={item.sector}>
                        <span className="ff-legend-dot" style={{ background: ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length] }} />
                        <span>{item.sector}</span>
                        <strong>{item.percent}%</strong>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <InvestorEmpty>Sector allocation requires valuations for active holdings.</InvestorEmpty>
              )}
            </InvestorCard>

            <InvestorCard title="Portfolio Health" icon="check">
              <div className="ff-investor-health-box">
                <div className="ff-investor-health-head">
                  <strong>{holdings.length ? `${holdings.length} Active` : "No Holdings"}</strong>
                  <span className="ff-investor-status-pill">{summary.unverified_valuation_count ? "Unverified Valuations" : "Empty"}</span>
                </div>
                <ul className="ff-investor-trust-list">
                  <li><span>•</span><span>Sectors Covered</span><strong>{allocation.length}</strong></li>
                  <li><span>•</span><span>Valued Holdings</span><strong>{topPerformers.length}</strong></li>
                  <li><span>•</span><span>Unverified Records</span><strong>{summary.unverified_valuation_count ?? 0}</strong></li>
                </ul>
              </div>
            </InvestorCard>
          </section>

          <section className="ff-investor-portfolio-mid-row">
            <InvestorCard
              title="Recent Investments"
              icon="layers"
              action={<button type="button" className="ff-investor-text-link ff-investor-link-btn" onClick={() => setActive("My Investments")}>View All →</button>}
            >
              {transactions.length ? (
                <ul className="ff-investor-entity-list">
                  {transactions.slice(0, 4).map((item) => (
                    <li key={item.id}>
                      <span className="ff-investor-entity-badge">{item.startup_name?.slice(0, 1) || "S"}</span>
                      <div className="ff-investor-entity-copy">
                        <strong>{item.startup_name}</strong>
                        <small>{item.transaction_type.replaceAll("_", " ")} · {new Date(item.transacted_at).toLocaleDateString()}</small>
                      </div>
                      <strong className="ff-investor-entity-value">{money(item.amount)}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <InvestorEmpty>No investment transactions recorded.</InvestorEmpty>
              )}
            </InvestorCard>

            <InvestorCard
              title="Top Performers"
              icon="trend"
              action={<button type="button" className="ff-investor-text-link ff-investor-link-btn" onClick={() => setActive("Performance")}>View All →</button>}
            >
              {topPerformers.length ? (
                <ul className="ff-investor-entity-list">
                  {topPerformers.map((item) => (
                    <li key={item.startup_id}>
                      <span className="ff-investor-entity-badge">{item.startup_name?.slice(0, 1) || "S"}</span>
                      <div className="ff-investor-entity-copy">
                        <strong>{item.startup_name}</strong>
                        <small>Invested {money(item.amount_invested)}</small>
                      </div>
                      <span className="ff-investor-pill-green">{item.multiple.toFixed(2)}x</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <InvestorEmpty>Performance comparisons are unavailable until valuations are recorded for holdings.</InvestorEmpty>
              )}
            </InvestorCard>

            <InvestorCard title="Upcoming Milestones" icon="calendar">
              {milestones.length ? (
                <ul className="ff-investor-entity-list">
                  {milestones.slice(0, 4).map((m) => (
                    <li key={m.id}>
                      <span className="ff-investor-entity-badge">{m.startup_name?.slice(0, 1) || "M"}</span>
                      <div className="ff-investor-entity-copy">
                        <strong>{m.startup_name} · {m.title}</strong>
                        <small>{m.category} · {m.status}{m.due_date ? ` · ${new Date(m.due_date).toLocaleDateString()}` : ""}</small>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <InvestorEmpty>No upcoming milestones recorded for your portfolio or watchlisted startups.</InvestorEmpty>
              )}
            </InvestorCard>
          </section>

          <InvestorCard
            title={`Portfolio Companies (${summary.portfolio_companies ?? 0})`}
            icon="building"
            action={
              <div className="ff-investor-seg-pills">
                {["All", "Seed", "Series A", "Series B+"].map((pill) => (
                  <button key={pill} type="button" className={stageFilter === pill ? "is-active" : ""} onClick={() => setStageFilter(pill)}>
                    {pill}
                  </button>
                ))}
              </div>
            }
          >
            {filteredHoldings.length ? (
              <div className="ff-investor-portfolio-strip">
                {filteredHoldings.map((item) => (
                  <article className="ff-investor-holding-mini" key={item.startup_id}>
                    <div className="ff-investor-holding-head">
                      <span className="ff-investor-entity-badge">{item.startup_name?.slice(0, 1) || "S"}</span>
                      <div>
                        <strong>{item.startup_name}</strong>
                        <small>{item.subsector || "Sector unavailable"}</small>
                      </div>
                      <span className="ff-investor-status-pill">{(item.stage || "N/A").replaceAll("_", " ")}</span>
                    </div>
                    <div className="ff-investor-holding-foot">
                      <small>{item.valuation_status}</small>
                      <strong>{money(item.current_valuation)}</strong>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <InvestorEmpty>No holdings match this filter. Record transactions in My Investments.</InvestorEmpty>
            )}
          </InvestorCard>
        </>
      ) : active === "My Investments" ? (
        <>
          <section className="ff-investor-dashboard-grid ff-investor-portfolio-forms">
            <InvestorCard title="Record Investment Transaction" icon="layers">
              <p>Records are private to your investor account and marked unverified. Company operating revenue is not used as investment capital.</p>
              {startups.length ? (
                <form className="ff-investor-portfolio-form" onSubmit={(event) => saveRecord(event, "transaction")}>
                  <label>
                    Public startup
                    <select name="startup_id" required>
                      {startups.map((item) => (
                        <option value={item.startup_id} key={item.startup_id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Transaction type
                    <select name="transaction_type">
                      <option value="investment">Initial investment</option>
                      <option value="follow_on">Follow-on investment</option>
                      <option value="realization">Realization / exit proceeds</option>
                    </select>
                  </label>
                  <label>
                    Amount (INR)
                    <input name="amount" type="number" min="0.01" step="0.01" required />
                  </label>
                  <label>
                    Transaction date
                    <input name="transacted_at" type="date" max={isoDate()} defaultValue={isoDate()} required />
                  </label>
                  <label>
                    Cost basis for realized shares (INR)
                    <input name="cost_basis" type="number" min="0.01" step="0.01" />
                  </label>
                  <label>
                    Source note (optional)
                    <input name="source_note" maxLength="1000" />
                  </label>
                  <button type="submit" className="button ff-investor-green-btn" disabled={busy === "transaction" || !startups.length}>
                    {busy === "transaction" ? "Saving…" : "Save Transaction"}
                  </button>
                </form>
              ) : (
                <InvestorEmpty>Publicly discoverable startups are required before recording an investment.</InvestorEmpty>
              )}
            </InvestorCard>

            <InvestorCard title="Record Current Valuation" icon="chart">
              <p>Valuations are investor-reported and remain visibly unverified.</p>
              {holdings.length ? (
                <form className="ff-investor-portfolio-form" onSubmit={(event) => saveRecord(event, "valuation")}>
                  <label>
                    Portfolio company
                    <select name="startup_id" required>
                      {holdings.map((item) => (
                        <option value={item.startup_id} key={item.startup_id}>
                          {item.startup_name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Current value (INR)
                    <input name="value" type="number" min="0" step="0.01" required />
                  </label>
                  <label>
                    Valuation date
                    <input name="valued_at" type="date" max={isoDate()} defaultValue={isoDate()} required />
                  </label>
                  <label>
                    Source note
                    <input name="source_note" maxLength="1000" />
                  </label>
                  <button type="submit" className="button ff-investor-green-btn" disabled={busy === "valuation"}>
                    {busy === "valuation" ? "Saving…" : "Save Valuation"}
                  </button>
                </form>
              ) : (
                <InvestorEmpty>Record an investment first to add a valuation.</InvestorEmpty>
              )}
            </InvestorCard>
          </section>

          <InvestorCard title="Recorded Transactions" icon="layers">
            {transactions.length ? (
              <ul className="ff-investor-activity-list">
                {transactions.map((item) => (
                  <li key={item.id}>
                    <strong>{item.startup_name}</strong>
                    <small>
                      {item.transaction_type.replaceAll("_", " ")} · {new Date(item.transacted_at).toLocaleDateString()} · {item.verification_status}
                    </small>
                    <time>{money(item.amount)}</time>
                    <button type="button" className="ff-investor-inline-button" disabled={busy === item.id} onClick={() => setEditing({ kind: "transactions", id: item.id })}>
                      Edit
                    </button>
                    <button type="button" className="ff-investor-inline-button" disabled={busy === item.id} onClick={() => removeRecord("transactions", item.id)}>
                      Remove
                    </button>
                    {editForm("transactions", item)}
                  </li>
                ))}
              </ul>
            ) : (
              <InvestorEmpty>No investment transactions have been recorded.</InvestorEmpty>
            )}
          </InvestorCard>

          {portfolio?.valuations?.length > 0 && (
            <InvestorCard title="Recorded Valuations" icon="chart">
              <ul className="ff-investor-activity-list">
                {portfolio.valuations.map((item) => (
                  <li key={item.id}>
                    <strong>{item.startup_name}</strong>
                    <small>
                      {new Date(item.valued_at).toLocaleDateString()} · {item.verification_status}
                    </small>
                    <time>{money(item.value)}</time>
                    <button type="button" className="ff-investor-inline-button" disabled={busy === item.id} onClick={() => setEditing({ kind: "valuations", id: item.id })}>
                      Edit
                    </button>
                    <button type="button" className="ff-investor-inline-button" disabled={busy === item.id} onClick={() => removeRecord("valuations", item.id)}>
                      Remove
                    </button>
                    {editForm("valuations", item)}
                  </li>
                ))}
              </ul>
            </InvestorCard>
          )}
        </>
      ) : active === "Performance" ? (
        <InvestorCard title="Portfolio Performance" icon="trend">
          <InvestorEmpty>
            Current portfolio value: {money(summary.portfolio_value)}. Realized returns: {money(summary.realized_returns)}. Unrealized returns:{" "}
            {money(summary.unrealized_returns)}. These values use recorded cash flows and the latest investor-entered valuations.
          </InvestorEmpty>
        </InvestorCard>
      ) : active === "Company Updates" ? (
        <InvestorCard title="Company Updates" icon="info">
          <InvestorEmpty>Company update feeds are not available.</InvestorEmpty>
        </InvestorCard>
      ) : (
        <InvestorCard title="Exits" icon="layers">
          {transactions.filter((item) => item.transaction_type === "realization").length ? (
            <ul className="ff-investor-activity-list">
              {transactions
                .filter((item) => item.transaction_type === "realization")
                .map((item) => (
                  <li key={item.id}>
                    <strong>{item.startup_name}</strong>
                    <small>
                      Proceeds {money(item.amount)} · cost basis {money(item.cost_basis)}
                    </small>
                    <time>{new Date(item.transacted_at).toLocaleDateString()}</time>
                  </li>
                ))}
            </ul>
          ) : (
            <InvestorEmpty>No exit transactions are recorded.</InvestorEmpty>
          )}
        </InvestorCard>
      )}

      <p className="ff-investor-source-note">
        {portfolio?.disclaimer} {portfolio?.currency_note}
      </p>
    </main>
  );
}
