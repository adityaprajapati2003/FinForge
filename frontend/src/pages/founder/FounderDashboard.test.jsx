import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import FounderDashboard, {
  aggregateSalesSeries,
  computeDashboardMetrics,
  fiscalLabel,
  formatCompactCurrency,
} from "./FounderDashboard.jsx";

const sampleRows = [
  {
    period: "2023-04",
    revenue: 2400000,
    revenue_unit: "INR",
    gross_revenue: 2600000,
    net_sales: 2400000,
    operating_revenue: 2400000,
    operating_cost: 2100000,
    profit_after_tax: 300000,
    financial_unit: "INR",
    retention_rate: 91.2,
    transactions: 1200,
    active_customers_end: 900,
  },
  {
    period: "2024-03",
    revenue: 2600000,
    revenue_unit: "INR",
    gross_revenue: 2800000,
    net_sales: 2600000,
    operating_revenue: 2600000,
    operating_cost: 2200000,
    profit_after_tax: 400000,
    financial_unit: "INR",
    retention_rate: 92.4,
    transactions: 1400,
    active_customers_end: 950,
  },
  {
    period: "2024-04",
    revenue: 3924000,
    revenue_unit: "INR",
    gross_revenue: 4200000,
    net_sales: 3924000,
    operating_revenue: 3924000,
    operating_cost: 3400000,
    profit_after_tax: 524000,
    financial_unit: "INR",
    retention_rate: 93.8,
    transactions: 1500,
    active_customers_end: 1420,
  },
  {
    period: "2025-03",
    revenue: 5483000,
    revenue_unit: "INR",
    gross_revenue: 5900000,
    net_sales: 5483000,
    operating_revenue: 5483000,
    operating_cost: 4600000,
    profit_after_tax: 883000,
    financial_unit: "INR",
    retention_rate: 94.91,
    transactions: 1911,
    active_customers_end: 1876,
  },
];

describe("FounderDashboard rendering and calculations", () => {
  it("renders initial loading state safely without crashing", () => {
    const html = renderToString(
      <MemoryRouter>
        <FounderDashboard />
      </MemoryRouter>,
    );
    expect(html).toContain("ff-founder-dashboard");
  });

  it("maps dates to Indian fiscal years accurately", () => {
    expect(fiscalLabel({ period: "2024-04" })).toBe("FY25");
    expect(fiscalLabel({ period: "2025-03" })).toBe("FY25");
    expect(fiscalLabel({ period: "2023-11" })).toBe("FY24");
  });

  it("formats INR values into compact Cr, L, and K display units", () => {
    expect(formatCompactCurrency(53000000, "INR")).toBe("₹5.30 Cr");
    expect(formatCompactCurrency(3924000, "INR")).toBe("₹39.24 L");
    expect(formatCompactCurrency(45200, "INR")).toBe("₹45.2K");
    expect(formatCompactCurrency(null, "INR")).toBe("Unavailable");
  });

  it("computes YoY growth, peak sales, retention, transactions, customers, and P&L from persisted rows", () => {
    const m = computeDashboardMetrics(sampleRows, "FY25", "all");
    expect(m.years).toEqual(["FY24", "FY25"]);
    expect(m.selectedYear).toBe("FY25");
    expect(m.prevYear).toBe("FY24");
    expect(m.revenueTotal).toBe(9407000);
    // FY24 = 5,000,000 -> FY25 = 9,407,000 => +88.14%
    expect(m.yoyGrowthPct).toBeCloseTo(88.14, 2);
    expect(m.startRow.period).toBe("2024-04");
    expect(m.peakRow.period).toBe("2025-03");
    expect(m.monthlyAvg).toBe(4703500);
    expect(m.retention).toBe(94.91);
    expect(Math.round(m.averageTransactions)).toBe(1706);
    expect(m.peakTransactions).toBe(1911);
    // FY25 avg tx (1706) - FY24 avg tx (1300) = +406
    expect(m.transactionDelta).toBe(406);
    expect(m.customerCount).toBe(1876);
    // 1876 - 950 = +926
    expect(m.customerDelta).toBe(926);
    expect(m.hasProfitAndLoss).toBe(true);
    expect(m.operatingRevenue).toBe(9407000);
    expect(m.operatingCost).toBe(8000000);
    expect(m.profitAfterTax).toBe(1407000);
    expect(m.profitMargin).toBeCloseTo((1407000 / 9407000) * 100, 2);
  });

  it("handles earliest FY selection and empty datasets honestly without inventing YoY or P&L", () => {
    const fy24 = computeDashboardMetrics(sampleRows, "FY24", "all");
    expect(fy24.prevYear).toBeNull();
    expect(fy24.yoyGrowthPct).toBeNull();
    expect(fy24.transactionDelta).toBeNull();
    expect(fy24.customerDelta).toBeNull();

    const empty = computeDashboardMetrics([], "", "all");
    expect(empty.selectedRows).toEqual([]);
    expect(empty.revenueTotal).toBeNull();
    expect(empty.yoyGrowthPct).toBeNull();
    expect(empty.hasProfitAndLoss).toBe(false);
    expect(empty.retention).toBeNull();
    expect(empty.averageTransactions).toBeNull();
    expect(empty.customerCount).toBeNull();
  });

  it("refuses to aggregate mixed revenue units", () => {
    const mixed = computeDashboardMetrics(
      [
        { period: "2024-04", revenue: 100, revenue_unit: "INR" },
        { period: "2024-05", revenue: 200, revenue_unit: "as reported" },
      ],
      "FY25",
      "all",
    );
    expect(mixed.revenueTotal).toBeNull();
  });

  it("supports Latest 12 Months, Last 6 Months, Current FY, Previous FY, and validated Custom Date Range", () => {
    const multiRows = [
      { period: "2024-04", revenue: 100, revenue_unit: "INR" },
      { period: "2024-05", revenue: 100, revenue_unit: "INR" },
      { period: "2024-10", revenue: 200, revenue_unit: "INR" },
      { period: "2025-03", revenue: 300, revenue_unit: "INR" },
      { period: "2025-04", revenue: 400, revenue_unit: "INR" },
      { period: "2025-05", revenue: 500, revenue_unit: "INR" },
      { period: "2025-10", revenue: 600, revenue_unit: "INR" },
      { period: "2026-03", revenue: 700, revenue_unit: "INR" },
    ];
    expect(computeDashboardMetrics(multiRows, "", "current_fy").revenueTotal).toBe(2200);
    expect(computeDashboardMetrics(multiRows, "", "prev_fy").revenueTotal).toBe(700);
    expect(computeDashboardMetrics(multiRows, "", "6m").selectedRows).toHaveLength(6);
    expect(computeDashboardMetrics(multiRows, "", "6m").revenueTotal).toBe(2700);
    expect(computeDashboardMetrics(multiRows, "", "12m").selectedRows).toHaveLength(8);
    expect(computeDashboardMetrics(multiRows, "", "custom", "2025-04", "2025-10").revenueTotal).toBe(1500);
    const bad = computeDashboardMetrics(multiRows, "", "custom", "2026-03", "2025-04");
    expect(bad.rangeError).toBe("Start date cannot be after end date.");
    expect(bad.selectedRows).toEqual([]);
  });

  it("aggregates monthly rows into Indian fiscal quarters and fiscal years", () => {
    const rows = [
      { period: "2025-04", revenue: 100 },
      { period: "2025-05", revenue: 200 },
      { period: "2025-07", revenue: 300 },
      { period: "2026-01", revenue: 400 },
      { period: "2026-04", revenue: 500 },
    ];
    const q = aggregateSalesSeries(rows, "quarterly");
    expect(q.map((x) => [x.period, x.revenue, x.monthCount])).toEqual([
      ["FY26-Q1", 300, 2],
      ["FY26-Q2", 300, 1],
      ["FY26-Q4", 400, 1],
      ["FY27-Q1", 500, 1],
    ]);
    const y = aggregateSalesSeries(rows, "yearly");
    expect(y.map((x) => [x.period, x.revenue, x.monthCount])).toEqual([
      ["FY26", 1000, 4],
      ["FY27", 500, 1],
    ]);
    expect(y[0].isPeak).toBe(true);
  });
});
