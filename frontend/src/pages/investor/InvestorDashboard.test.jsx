import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import InvestorDashboard from "./InvestorDashboard.jsx";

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
  });
});
