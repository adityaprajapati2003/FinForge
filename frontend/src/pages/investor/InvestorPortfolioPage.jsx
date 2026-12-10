import { useCallback, useEffect, useState } from "react";
import { request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import { InvestorCard, InvestorEmpty, InvestorHeading, InvestorMetric, InvestorTabs } from "./InvestorUi.jsx";

const tabs = ["Overview", "My Investments", "Performance", "Company Updates", "Exits"];
const money = (value) => value == null ? "Unavailable" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
const isoDate = () => new Date().toISOString().slice(0, 10);

function RecordEditForm({ kind, record, onCancel, onSave, busy }) {
  const [transactionType, setTransactionType] = useState(record.transaction_type || "investment");
  const dateValue = (kind === "transaction" ? record.transacted_at : record.valued_at)?.slice(0, 10) || isoDate();
  return <form className="ff-investor-portfolio-form" onSubmit={(event) => { event.preventDefault(); onSave(event, kind === "transaction" ? "transactions" : "valuations", record); }}>
    {kind === "transaction" ? <>
      <label>Transaction type<select name="transaction_type" value={transactionType} onChange={(event) => setTransactionType(event.target.value)}><option value="investment">Initial investment</option><option value="follow_on">Follow-on investment</option><option value="realization">Realization / exit proceeds</option></select></label>
      <label>Amount (INR)<input name="amount" type="number" min="0.01" step="0.01" defaultValue={record.amount} required/></label>
      {transactionType === "realization" && <label>Cost basis (INR)<input name="cost_basis" type="number" min="0.01" step="0.01" defaultValue={record.cost_basis ?? ""} required/></label>}
      <label>Transaction date<input name="record_date" type="date" max={isoDate()} defaultValue={dateValue} required/></label>
    </> : <>
      <label>Current value (INR)<input name="value" type="number" min="0" step="0.01" defaultValue={record.value} required/></label>
      <label>Valuation date<input name="record_date" type="date" max={isoDate()} defaultValue={dateValue} required/></label>
    </>}
    <label className="ff-investor-full-row">Source note<input name="source_note" maxLength={1000} defaultValue={record.source_note || ""}/></label>
    <div className="ff-investor-card-actions"><button className="button button-small" type="submit" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button><button className="button button-outline button-small" type="button" onClick={onCancel}>Cancel</button></div>
  </form>;
}

export default function InvestorPortfolioPage() {
  const [active, setActive] = useState("Overview");
  const [portfolio, setPortfolio] = useState(null);
  const [startups, setStartups] = useState([]);
  const [startupLoadError, setStartupLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    const [portfolioResult, matchResult] = await Promise.allSettled([
      request("/investors/me/portfolio"), request("/startups/discover?page=1&page_size=100"),
    ]);
    if (portfolioResult.status === "fulfilled") setPortfolio(portfolioResult.value);
    else { setPortfolio(null); setError(portfolioResult.reason.message); }
    if (matchResult.status === "fulfilled") {
      setStartups(matchResult.value.results || []);
      setStartupLoadError("");
    } else {
      setStartups([]);
      setStartupLoadError(matchResult.reason.message);
    }
    setLoading(false);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  async function saveRecord(event, kind) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const startupId = data.get("startup_id");
    const payload = kind === "transaction" ? {
      startup_id: startupId,
      transaction_type: data.get("transaction_type"),
      amount: Number(data.get("amount")),
      cost_basis: data.get("transaction_type") === "realization" ? Number(data.get("cost_basis")) : null,
      transacted_at: new Date(`${data.get("transacted_at")}T12:00:00Z`).toISOString(),
      source_note: data.get("source_note"),
    } : {
      startup_id: startupId,
      value: Number(data.get("value")),
      valued_at: new Date(`${data.get("valued_at")}T12:00:00Z`).toISOString(),
      source_note: data.get("source_note"),
    };
    setBusy(kind); setError("");
    try {
      await request(`/investors/me/portfolio/${kind === "transaction" ? "transactions" : "valuations"}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      form.reset();
      await refresh();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(""); }
  }

  async function removeRecord(kind, id) {
    if (!window.confirm("Remove this investor-owned record? Portfolio metrics will recalculate.")) return;
    setBusy(id); setError("");
    try { await request(`/investors/me/portfolio/${kind}/${id}`, { method: "DELETE" }); await refresh(); }
    catch (requestError) { setError(requestError.message); }
    finally { setBusy(""); }
  }

  async function saveEditedRecord(event, kind, record) {
    const data = new FormData(event.currentTarget);
    const payload = kind === "transactions" ? {
      startup_id: record.startup_id,
      transaction_type: data.get("transaction_type"),
      amount: Number(data.get("amount")),
      cost_basis: data.get("transaction_type") === "realization" ? Number(data.get("cost_basis")) : null,
      transacted_at: new Date(`${data.get("record_date")}T12:00:00Z`).toISOString(),
      source_note: data.get("source_note"),
    } : {
      startup_id: record.startup_id,
      value: Number(data.get("value")),
      valued_at: new Date(`${data.get("record_date")}T12:00:00Z`).toISOString(),
      source_note: data.get("source_note"),
    };
    setBusy(record.id); setError("");
    try {
      await request(`/investors/me/portfolio/${kind}/${record.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      setEditing(null);
      await refresh();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(""); }
  }

  function editForm(kind, record) {
    return editing?.id === record.id && editing.kind === kind && <RecordEditForm kind={kind === "transactions" ? "transaction" : "valuation"} record={record} onCancel={() => setEditing(null)} onSave={saveEditedRecord} busy={busy === record.id}/>;
  }

  const summary = portfolio?.summary || {};
  const transactionOptions = startups;
  const selectedSection = active === "Overview" ? "Overview" : active;
  return <main className="ff-investor-page">
    <InvestorHeading eyebrow="INVESTMENTS" title="Investment" accent="Portfolio" description="Review your recorded investments, company progress, and portfolio performance."/>
    {error && <ErrorBanner message={error}/>}
    {startupLoadError && <ErrorBanner message={`Eligible startups could not be loaded: ${startupLoadError}`}/>}
    <section className="ff-investor-metric-grid"><InvestorMetric icon="layers" value={money(summary.total_invested)} label="Total Invested" detail="Recorded investor transactions"/><InvestorMetric icon="building" value={summary.portfolio_companies ?? "Unavailable"} label="Portfolio Companies"/><InvestorMetric icon="trend" value={summary.moic == null ? "Unavailable" : `${Number(summary.moic).toFixed(2)}x`} label="Portfolio Multiple (MOIC)"/><InvestorMetric icon="chart" value={summary.irr == null ? "Unavailable" : `${(Number(summary.irr) * 100).toFixed(2)}%`} label="IRR (Annualized)"/></section>
    <InvestorTabs items={tabs} active={active} onChange={setActive} label="Portfolio sections"/>
    {loading ? <LoadingInline/> : <>
      <section className="ff-investor-dashboard-grid ff-investor-portfolio-grid">
        <InvestorCard title={selectedSection === "Performance" ? "Portfolio Performance" : selectedSection} icon="trend" className="ff-investor-performance">
          {active === "My Investments" ? portfolio?.transactions?.length ? <ul className="ff-investor-activity-list">{portfolio.transactions.map((item) => <li key={item.id}><strong>{item.startup_name}</strong><small>{item.transaction_type.replaceAll("_", " ")} · {new Date(item.transacted_at).toLocaleDateString()} · {item.verification_status}</small><time>{money(item.amount)}</time><button type="button" className="ff-investor-inline-button" disabled={busy === item.id} onClick={() => setEditing({ kind: "transactions", id: item.id })}>Edit</button><button type="button" className="ff-investor-inline-button" disabled={busy === item.id} onClick={() => removeRecord("transactions", item.id)}>Remove</button>{editForm("transactions", item)}</li>)}</ul> : <InvestorEmpty>No investment transactions have been recorded.</InvestorEmpty> : active === "Exits" ? portfolio?.transactions?.filter((item) => item.transaction_type === "realization").length ? <ul className="ff-investor-activity-list">{portfolio.transactions.filter((item) => item.transaction_type === "realization").map((item) => <li key={item.id}><strong>{item.startup_name}</strong><small>Proceeds {money(item.amount)} · cost basis {money(item.cost_basis)}</small><time>{new Date(item.transacted_at).toLocaleDateString()}</time></li>)}</ul> : <InvestorEmpty>No exit transactions are recorded.</InvestorEmpty> : active === "Company Updates" ? <InvestorEmpty>Company update feeds are not available.</InvestorEmpty> : <InvestorEmpty>Current portfolio value: {money(summary.portfolio_value)}. Realized returns: {money(summary.realized_returns)}. Unrealized returns: {money(summary.unrealized_returns)}. These values use recorded cash flows and the latest investor-entered valuations.</InvestorEmpty>}
        </InvestorCard>
        <InvestorCard title="Portfolio Allocation" icon="chart">{summary.allocation?.length ? <ul className="ff-investor-activity-list">{summary.allocation.map((item) => <li key={item.sector}><strong>{item.sector}</strong><small>{money(item.value)}</small><time>{item.percent}%</time></li>)}</ul> : <InvestorEmpty>Sector allocation requires valuations for active holdings.</InvestorEmpty>}</InvestorCard>
        <InvestorCard title="Portfolio Health" icon="check"><InvestorEmpty>{summary.unverified_valuation_count ? `${summary.unverified_valuation_count} valuation record(s) are investor-entered and unverified.` : "No valuation records to assess portfolio coverage."} No performance or risk ratings are generated without a validated methodology.</InvestorEmpty></InvestorCard>
      </section>
      <section className="ff-investor-dashboard-grid ff-investor-dashboard-secondary">
        <InvestorCard title="Recent Investments" icon="layers">{portfolio?.transactions?.length ? <ul className="ff-investor-activity-list">{portfolio.transactions.slice(0, 4).map((item) => <li key={item.id}><strong>{item.startup_name}</strong><small>{item.transaction_type.replaceAll("_", " ")} · {new Date(item.transacted_at).toLocaleDateString()}</small><time>{money(item.amount)}</time></li>)}</ul> : <InvestorEmpty>No investment transactions recorded.</InvestorEmpty>}</InvestorCard>
        <InvestorCard title="Top Performers" icon="trend"><InvestorEmpty>Performance comparisons are unavailable until valuations are recorded for holdings.</InvestorEmpty></InvestorCard>
        <InvestorCard title="Upcoming Milestones" icon="calendar"><InvestorEmpty>Company milestones are not provided by the current startup API.</InvestorEmpty></InvestorCard>
      </section>
      <section className="ff-investor-dashboard-grid ff-investor-portfolio-forms">
        <InvestorCard title="Record Investment Transaction" icon="layers"><p>Records are private to your investor account and marked unverified. Company operating revenue is not used as investment capital.</p>{transactionOptions.length ? <form className="ff-investor-portfolio-form" onSubmit={(event) => saveRecord(event, "transaction")}><label>Public startup<select name="startup_id" required>{transactionOptions.map((item) => <option value={item.startup_id} key={item.startup_id}>{item.name}</option>)}</select></label><label>Transaction type<select name="transaction_type"><option value="investment">Initial investment</option><option value="follow_on">Follow-on investment</option><option value="realization">Realization / exit proceeds</option></select></label><label>Amount (INR)<input name="amount" type="number" min="0.01" step="0.01" required/></label><label>Transaction date<input name="transacted_at" type="date" max={isoDate()} defaultValue={isoDate()} required/></label><label>Cost basis for realized shares (INR)<input name="cost_basis" type="number" min="0.01" step="0.01"/></label><label>Source note (optional)<input name="source_note" maxLength="1000"/></label><button type="submit" className="button" disabled={busy === "transaction" || !transactionOptions.length}>{busy === "transaction" ? "Saving…" : "Save Transaction"}</button></form> : <InvestorEmpty>Publicly discoverable startups are required before recording an investment. Grant startup discovery permission in Consent settings.</InvestorEmpty>}</InvestorCard>
        <InvestorCard title="Record Current Valuation" icon="chart"><p>Valuations are investor-reported and remain visibly unverified.</p>{(portfolio?.holdings || []).length ? <form className="ff-investor-portfolio-form" onSubmit={(event) => saveRecord(event, "valuation")}><label>Portfolio company<select name="startup_id" required>{portfolio.holdings.map((item) => <option value={item.startup_id} key={item.startup_id}>{item.startup_name}</option>)}</select></label><label>Current value (INR)<input name="value" type="number" min="0" step="0.01" required/></label><label>Valuation date<input name="valued_at" type="date" max={isoDate()} defaultValue={isoDate()} required/></label><label>Source note<input name="source_note" maxLength="1000"/></label><button type="submit" className="button" disabled={busy === "valuation"}>{busy === "valuation" ? "Saving…" : "Save Valuation"}</button></form> : <InvestorEmpty>Record an investment first to add a valuation.</InvestorEmpty>}{portfolio?.valuations?.length > 0 && <ul className="ff-investor-activity-list">{portfolio.valuations.map((item) => <li key={item.id}><strong>{item.startup_name}</strong><small>{new Date(item.valued_at).toLocaleDateString()} ? {item.verification_status}</small><time>{money(item.value)}</time><button type="button" className="ff-investor-inline-button" disabled={busy === item.id} onClick={() => setEditing({ kind: "valuations", id: item.id })}>Edit</button><button type="button" className="ff-investor-inline-button" disabled={busy === item.id} onClick={() => removeRecord("valuations", item.id)}>Remove</button>{editForm("valuations", item)}</li>)}</ul>}</InvestorCard>
      </section>
      <InvestorCard title={`Portfolio Companies (${summary.portfolio_companies ?? 0})`} icon="building">{portfolio?.holdings?.length ? <ul className="ff-investor-activity-list">{portfolio.holdings.map((item) => <li key={item.startup_id}><strong>{item.startup_name}</strong><small>{item.subsector || "Sector unavailable"} · {item.stage || "Stage unavailable"} · {item.valuation_status}</small><time>{money(item.current_valuation)}</time></li>)}</ul> : <InvestorEmpty>No holdings are associated with recorded investment transactions.</InvestorEmpty>}</InvestorCard>
      <p className="ff-investor-source-note">{portfolio?.disclaimer} {portfolio?.currency_note}</p>
    </>}
  </main>;
}
