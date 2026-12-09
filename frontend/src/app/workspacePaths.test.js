import { describe, expect, it } from "vitest";
import {
  FOUNDER_NAVIGATION,
  INVESTOR_NAVIGATION,
  WORKSPACE_ROUTES,
} from "./workspacePaths.js";

describe("role workspace navigation", () => {
  it("maps every founder navigation item to a founder route without adding an AI page", () => {
    expect(FOUNDER_NAVIGATION.map(({ route }) => route)).toEqual([
      WORKSPACE_ROUTES.founder.profile,
      WORKSPACE_ROUTES.founder.dashboard,
      WORKSPACE_ROUTES.founder.investors,
      WORKSPACE_ROUTES.founder.documents,
      WORKSPACE_ROUTES.founder.support,
      WORKSPACE_ROUTES.founder.settings,
    ]);
    expect(FOUNDER_NAVIGATION.some(({ route }) => route === WORKSPACE_ROUTES.investor.agent)).toBe(false);
  });

  it("retains the investor-only AI route and keeps each role's paths distinct", () => {
    expect(INVESTOR_NAVIGATION.map(({ route }) => route)).toEqual([
      WORKSPACE_ROUTES.investor.profile,
      WORKSPACE_ROUTES.investor.dashboard,
      WORKSPACE_ROUTES.investor.agent,
      WORKSPACE_ROUTES.investor.documents,
      WORKSPACE_ROUTES.investor.support,
      WORKSPACE_ROUTES.investor.fundability,
    ]);
    expect(FOUNDER_NAVIGATION.map(({ route }) => route))
      .not.toContain(WORKSPACE_ROUTES.investor.agent);
    expect(WORKSPACE_ROUTES.founder.investors).not.toBe(WORKSPACE_ROUTES.investor.agent);
  });
});
