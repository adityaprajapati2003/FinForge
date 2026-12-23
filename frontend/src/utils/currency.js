export function formatInrCompact(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  const sign = num < 0 ? "-" : "";
  const abs = Math.abs(num);
  const trim = (n) => n.toFixed(2).replace(/\.?0+$/, "");
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7)} crore`;
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5)} lakh`;
  return `${sign}₹${abs.toLocaleString("en-IN", { maximumFractionDigits: Number.isInteger(abs) ? 0 : 2 })}`;
}

export function formatTicketRangeInr(min, max, emptyLabel = "Ticket size not provided") {
  const low = formatInrCompact(min);
  const high = formatInrCompact(max);
  if (low && high) return `${low} – ${high}`;
  if (low) return `${low}+`;
  if (high) return `Up to ${high}`;
  return emptyLabel;
}
