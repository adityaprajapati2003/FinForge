import { useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import Feature from "../../components/Feature.jsx";
import DashboardLayout from "../../layouts/DashboardLayout.jsx";
import { syntheticNotice } from "../../utils/constants.js";

export default function AnalyticsPage() {
  const [filter, setFilter] = useState("all");
  const series = {
    all: [{ month: "Jan", index: 22 }, { month: "Feb", index: 37 }, { month: "Mar", index: 31 }, { month: "Apr", index: 46 }],
    founders: [{ month: "Jan", index: 15 }, { month: "Feb", index: 28 }, { month: "Mar", index: 24 }, { month: "Apr", index: 39 }],
    investors: [{ month: "Jan", index: 34 }, { month: "Feb", index: 42 }, { month: "Mar", index: 37 }, { month: "Apr", index: 53 }],
  };
  const data = series[filter];
  return <DashboardLayout eyebrow="ANALYTICS & CONTEXT" title="Numbers with proper context." intro="We only show market claims when there’s a real, dated source behind them. Right now, no live market feed is connected here.">
    <div className="notice-card"><span className="notice-icon">i</span><div><strong>No live market report connected yet</strong><p>There isn’t a verified market dataset loaded in this workspace, so we won’t invent funding totals, valuations, or sector forecasts.</p></div></div>
    <div className="two-column"><section className="panel"><p className="eyebrow">SAMPLE VIEW</p><h2>Illustrative progress chart</h2><p className="chart-label">{syntheticNotice}</p><label className="demo-filter">View
      <select value={filter} onChange={(event) => setFilter(event.target.value)}>
        <option value="all">All sample views</option>
        <option value="founders">Founder readiness sample</option>
        <option value="investors">Investor pipeline sample</option>
      </select>
    </label><div className="chart-wrap analytics-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data}><CartesianGrid stroke="#e8ece8" vertical={false} /><XAxis dataKey="month" /><YAxis /><Tooltip /><Area dataKey="index" stroke="#24735f" fill="#d9ebe4" /></AreaChart></ResponsiveContainer></div><small>Sample chart for layout only—not real market or fundraising figures.</small></section><section className="panel"><p className="eyebrow">SOURCES</p><h2>Data source log</h2><div className="empty-state">No external market reports are connected yet. When connected, every figure will list its source, date, and what period or region it covers.</div></section></div>
    <div className="feature-grid compact-grid"><Feature title="Filter by FinTech category" text="Payments, lending, wealth, insurtech, and regtech—once verified data is added." icon="⌕" /><Feature title="Check dates & sources" text="Every market stat needs a clear source and date so you know how fresh it is." icon="◷" /><Feature title="Plain-spoken assistant" text="Won’t guess market numbers or give pushy financial advice." icon="✳" /></div>
  </DashboardLayout>;
}
