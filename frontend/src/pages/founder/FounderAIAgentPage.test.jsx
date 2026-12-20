import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import FounderAIAgentPage from "./FounderAIAgentPage.jsx";

describe("FounderAIAgentPage route", () => {
  it("renders cleanly on server without window errors", () => {
    const html = renderToString(
      <MemoryRouter>
        <FounderAIAgentPage />
      </MemoryRouter>
    );
    expect(html).toContain("ff-founder-agent");
  });
});
