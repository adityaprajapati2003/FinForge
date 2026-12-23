import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import InvestorAgentPage from "./InvestorAgentPage.jsx";

describe("InvestorAgentPage", () => {
  it("renders its loading state and workspace cards without a runtime exception", () => {
    const html = renderToString(
      <MemoryRouter>
        <InvestorAgentPage />
      </MemoryRouter>,
    );

    expect(html).toContain("AI Agents for");
    expect(html).toContain("Investor AI Workspace");
    expect(html).toContain("Recent Analyses");
  });
});
