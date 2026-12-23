import { describe, expect, it } from "vitest";
import {
  FOUNDER_NAVIGATION,
  INVESTOR_NAVIGATION,
  WORKSPACE_ROUTES,
} from "./workspacePaths.js";

describe("role workspace navigation", () => {
  it("maps the full founder workspace navigation to founder routes", () => {
    expect(FOUNDER_NAVIGATION.map(({ route }) => route)).toEqual([
      WORKSPACE_ROUTES.founder.dashboard,
      WORKSPACE_ROUTES.founder.profile,
      WORKSPACE_ROUTES.founder.agent,
      WORKSPACE_ROUTES.founder.investors,
      WORKSPACE_ROUTES.founder.documents,
      WORKSPACE_ROUTES.founder.messages,
      WORKSPACE_ROUTES.founder.support,
      WORKSPACE_ROUTES.founder.settings,
    ]);
    expect(FOUNDER_NAVIGATION.some(({ label }) => label === "AI Agent")).toBe(true);
    expect(FOUNDER_NAVIGATION.some(({ label }) => label === "Messages")).toBe(true);
  });

  it("maps all investor workspace screens and keeps each role's paths distinct", () => {
    expect(INVESTOR_NAVIGATION.map(({ route }) => route)).toEqual([
      WORKSPACE_ROUTES.investor.dashboard,
      WORKSPACE_ROUTES.investor.profile,
      WORKSPACE_ROUTES.investor.agent,
      WORKSPACE_ROUTES.investor.discover,
      WORKSPACE_ROUTES.investor.portfolio,
      WORKSPACE_ROUTES.investor.documents,
      WORKSPACE_ROUTES.investor.messages,
      WORKSPACE_ROUTES.investor.support,
      WORKSPACE_ROUTES.investor.settings,
    ]);
    expect(FOUNDER_NAVIGATION.map(({ route }) => route))
      .toContain(WORKSPACE_ROUTES.founder.agent);
    expect(`/founder/${WORKSPACE_ROUTES.founder.agent}`).not.toBe(`/investor/${WORKSPACE_ROUTES.investor.agent}`);
  });
});
