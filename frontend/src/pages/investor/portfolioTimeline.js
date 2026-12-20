export function buildPortfolioTimeline(portfolio) {
  const transactions = Array.isArray(portfolio?.transactions) ? portfolio.transactions : [];
  const valuations = Array.isArray(portfolio?.valuations) ? portfolio.valuations : [];
  const parseDate = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  };
  const periods = new Set();
  [...transactions.map((item) => item.transacted_at), ...valuations.map((item) => item.valued_at)].forEach((value) => {
    const date = parseDate(value);
    if (date) periods.add(`${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`);
  });

  return [...periods].sort().map((period) => {
    const [year, month] = period.split("-").map(Number);
    const through = Date.UTC(year, month, 0, 23, 59, 59, 999);
    let invested = 0;
    let proceeds = 0;
    const capital = new Map();
    const costBasis = new Map();
    for (const item of transactions) {
      const date = parseDate(item.transacted_at);
      const amount = Number(item.amount);
      if (!date || date.getTime() > through || !Number.isFinite(amount)) continue;
      if (["investment", "follow_on"].includes(item.transaction_type)) {
        invested += amount;
        capital.set(item.startup_id, (capital.get(item.startup_id) || 0) + amount);
      } else if (item.transaction_type === "realization") {
        proceeds += amount;
        costBasis.set(item.startup_id, (costBasis.get(item.startup_id) || 0) + Number(item.cost_basis || 0));
      }
    }
    const latest = new Map();
    for (const item of valuations) {
      const date = parseDate(item.valued_at);
      const value = Number(item.value);
      if (!date || date.getTime() > through || !Number.isFinite(value)) continue;
      const previous = latest.get(item.startup_id);
      if (!previous || date.getTime() > previous.date.getTime()) latest.set(item.startup_id, { date, value });
    }
    const active = [...capital.entries()].filter(([startupId, amount]) => amount - (costBasis.get(startupId) || 0) > 0.005);
    const complete = active.length > 0 && active.every(([startupId]) => latest.has(startupId));
    const valuation = complete ? active.reduce((total, [startupId]) => total + latest.get(startupId).value, 0) : null;
    const grossValue = valuation == null ? null : valuation + proceeds;
    return {
      period,
      invested: invested > 0 ? invested : null,
      proceeds: proceeds > 0 ? proceeds : 0,
      valuation,
      portfolio_value: valuation,
      returns: grossValue == null || (!invested && !proceeds) ? null : grossValue - invested,
      moic: grossValue == null || !invested ? null : grossValue / invested,
    };
  });
}

function monthKeyOffset(baseDate, monthsBack) {
  const total = baseDate.getUTCFullYear() * 12 + baseDate.getUTCMonth() - monthsBack;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function filterPortfolioTimeline(timeline = [], { range = "all", customStart = "", customEnd = "", now = new Date() } = {}) {
  const sorted = (Array.isArray(timeline) ? timeline : [])
    .slice()
    .sort((a, b) => String(a.period || "").localeCompare(String(b.period || "")));
  if (range === "all") return { points: sorted, error: "" };

  if (range === "custom") {
    const startKey = String(customStart || "").slice(0, 7);
    const endKey = String(customEnd || "").slice(0, 7);
    if (startKey && endKey && startKey > endKey) {
      return { points: [], error: "Start date cannot be after end date." };
    }
    return {
      points: sorted.filter((point) => {
        const p = String(point.period || "").slice(0, 7);
        if (startKey && p < startKey) return false;
        if (endKey && p > endKey) return false;
        return true;
      }),
      error: "",
    };
  }

  const endKey = monthKeyOffset(now, 0);
  const startKey = range === "6m" ? monthKeyOffset(now, 5) : monthKeyOffset(now, 11);
  return {
    points: sorted.filter((point) => {
      const p = String(point.period || "").slice(0, 7);
      return p >= startKey && p <= endKey;
    }),
    error: "",
  };
}
