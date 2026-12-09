import { describe, expect, it } from "vitest";
import { getFounderOnboardingDestination, hasCompleteFounderProfile } from "./founderOnboarding.js";

const profile = {
  display_name: "Founder",
  contact_data: {},
  startup: {
    name: "Example startup",
    stage: "seed",
    subsector: "payments",
    geography: "India",
  },
};

describe("founder onboarding access", () => {
  it("requires a saved founder and startup profile, but not LinkedIn", () => {
    expect(hasCompleteFounderProfile(profile)).toBe(true);
    expect(hasCompleteFounderProfile({ ...profile, display_name: "" })).toBe(false);
    expect(hasCompleteFounderProfile({ ...profile, startup: { ...profile.startup, subsector: "" } })).toBe(false);
  });

  it("redirects incomplete profiles to Profile and missing required files to Documents", () => {
    expect(getFounderOnboardingDestination(null, [], null)).toBe("/founder/profile");
    expect(getFounderOnboardingDestination(profile, [], null)).toBe("/founder/documents");
    expect(getFounderOnboardingDestination(profile, [{ deck_id: "deck" }], { available: false }))
      .toBe("/founder/documents");
    expect(getFounderOnboardingDestination(profile, [{ deck_id: "deck" }], { available: true }))
      .toBeNull();
  });
});
