import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import FounderStartupConsentNotice from "./FounderStartupConsentNotice.jsx";
import {
  getMissingStartupConsent,
  updateStartupDraft,
} from "../pages/founder/startupConsent.js";

describe("founder startup consent guidance", () => {
  it("explains missing storage consent and links directly to Privacy Settings", () => {
    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(FounderStartupConsentNotice, { purpose: "profile_storage" }),
      ),
    );

    expect(markup).toContain("Profile storage permission is required");
    expect(markup).toContain("does not grant storage permission");
    expect(markup).toContain('href="/founder/settings"');
    expect(markup).toContain("Your filled startup draft is preserved");
  });

  it("recognizes missing storage permission without treating discovery consent as storage", () => {
    expect(getMissingStartupConsent({
      status: 403,
      message: "Active profile_storage consent is required",
    })).toBe("profile_storage");
    expect(getMissingStartupConsent({
      status: 403,
      message: "Active profile_discovery consent is required",
    })).toBe("profile_discovery");
    expect(getMissingStartupConsent({
      status: 403,
      message: "Access denied",
    })).toBeNull();
  });

  it("preserves other filled fields while the founder updates the draft", () => {
    const draft = {
      name: "Northstar Payments",
      stage: "seed",
      subsector: "payments",
      geography: "India",
      raise_amount: "3.5",
      thesis: "Merchant tools",
      public: true,
    };

    expect(updateStartupDraft(draft, null, {
      name: "stage",
      type: "select-one",
      value: "series_a",
    })).toEqual({ ...draft, stage: "series_a" });
    expect(updateStartupDraft(draft, null, {
      name: "profile_visibility",
      type: "select-one",
      value: "private",
    })).toEqual({ ...draft, public: false });
  });
});
