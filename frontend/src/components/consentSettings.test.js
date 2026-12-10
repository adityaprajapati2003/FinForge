import { describe, expect, it } from "vitest";
import {
  CONSENT_DISCLAIMER,
  FOUNDER_CONSENTS,
  INVESTOR_CONSENTS,
  consentStatesFromRecords,
} from "./consentSettings.js";

describe("founder consent settings", () => {
  it("uses the four canonical, independently persisted founder purposes", () => {
    expect(FOUNDER_CONSENTS.map(([purpose]) => purpose)).toEqual([
      "profile_storage",
      "profile_discovery",
      "model_scoring",
      "document_storage",
    ]);
    expect(FOUNDER_CONSENTS.find(([purpose]) => purpose === "document_storage")[1])
      .not.toContain("securely");
  });

  it("displays server-saved defaults while preserving an explicit opt-out", () => {
    const records = FOUNDER_CONSENTS.map(([purpose]) => ({ purpose, granted: true }));
    records.find((item) => item.purpose === "profile_discovery").granted = false;
    expect(consentStatesFromRecords(
      records,
      FOUNDER_CONSENTS.map(([purpose]) => purpose),
    )).toEqual({
      profile_storage: true,
      profile_discovery: false,
      model_scoring: true,
      document_storage: true,
    });
  });

  it("leaves investor consent options and the required disclaimer intact", () => {
    expect(INVESTOR_CONSENTS.map(([purpose]) => purpose)).toEqual([
      "investor_matching",
      "investor_discovery",
      "investor_profile_sharing",
      "company_data_storage",
      "product_updates",
    ]);
    expect(CONSENT_DISCLAIMER)
      .toBe("This platform offers decision support, not legal, tax, or investment advice.");
  });
});
