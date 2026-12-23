import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import InvestorDashboard from "./InvestorDashboard.jsx";
import { buildPortfolioTimeline, filterPortfolioTimeline } from "./portfolioTimeline.js";

describe("InvestorDashboard initial rendering", () => {
  it("renders its cards and loading states without a runtime exception", () => {
    const html = renderToString(
      <MemoryRouter>
        <InvestorDashboard />
      </MemoryRouter>,
    );

    expect(html).toContain("Investor Dashboard");
    expect(html).toContain("Portfolio Performance");
    expect(html).toContain("Recent Activity");
    expect(html).toContain("Portfolio chart visualization type");
    expect(html).toContain("Line");
    expect(html).toContain("Bar");
    expect(html).toContain("Area");
    expect(html).toContain("Composed");
    expect(html).toContain("History range");
  });

  it("builds honest non-interpolated timeline points and filters ranges cleanly", () => {
    const portfolio = {
      transactions: [
        { startup_id: "s1", transaction_type: "investment", amount: 5000000, transacted_at: "2026-05-10T00:00:00Z" },
      ],
      valuations: [
        { startup_id: "s1", value: 5000000, valued_at: "2026-05-15T00:00:00Z" },
        { startup_id: "s1", value: 8500000, valued_at: "2026-11-15T00:00:00Z" },
      ],
    };
    const tl = buildPortfolioTimeline(portfolio);
    // Only months with actual records exist — zero interpolated months!
    expect(tl.map((p) => p.period)).toEqual(["2026-05", "2026-11"]);
    expect(tl[1].portfolio_value).toBe(8500000);
    expect(tl[1].returns).toBe(3500000);
    expect(tl[1].moic).toBeCloseTo(1.7, 5);
    expect(tl[1].invested).toBe(5000000);

    const now = new Date("2026-12-20T00:00:00Z");
    const last6 = filterPortfolioTimeline(tl, { range: "6m", now });
    expect(last6.error).toBe("");
    expect(last6.points.map((p) => p.period)).toEqual(["2026-11"]);

    const last12 = filterPortfolioTimeline(tl, { range: "12m", now });
    expect(last12.points.map((p) => p.period)).toEqual(["2026-05", "2026-11"]);

    const invalid = filterPortfolioTimeline(tl, { range: "custom", customStart: "2026-11", customEnd: "2026-05", now });
    expect(invalid.error).toBe("Start date cannot be after end date.");
    expect(invalid.points).toEqual([]);
  });

  it("returns null returns and MOIC when valuations are missing instead of fabricating zero", () => {
    const tl = buildPortfolioTimeline({
      transactions: [{ startup_id: "s1", transaction_type: "investment", amount: 1000000, transacted_at: "2026-05-10T00:00:00Z" }],
      valuations: [],
    });
    expect(tl).toHaveLength(1);
    expect(tl[0].portfolio_value).toBeNull();
    expect(tl[0].returns).toBeNull();
    expect(tl[0].moic).toBeNull();
  });
});
