import { describe, expect, it } from "vitest";
import { validateRegistration, workspacePathForRole } from "./authValidation.js";

const valid = {
  displayName: "A Founder",
  email: "founder@example.in",
  password: "strong-pass-12345",
  confirmPassword: "strong-pass-12345",
  role: "founder",
  accountConsent: true,
};

describe("authentication form validation", () => {
  it("accepts valid signup fields and role selection", () => {
    expect(validateRegistration(valid)).toEqual({});
    expect(workspacePathForRole("founder")).toBe("/founder/dashboard");
    expect(workspacePathForRole("investor")).toBe("/investor/dashboard");
  });

  it("requires valid identity, password confirmation, role, and account consent", () => {
    const errors = validateRegistration({
      ...valid,
      displayName: "  ",
      email: "not-an-email",
      password: "short",
      confirmPassword: "different",
      role: "admin",
      accountConsent: false,
    });
    expect(errors).toMatchObject({
      displayName: expect.any(String),
      email: expect.any(String),
      password: expect.any(String),
      confirmPassword: "Passwords do not match.",
      role: expect.any(String),
      accountConsent: expect.any(String),
    });
  });

  it("does not choose a destination for an unknown backend role", () => {
    expect(workspacePathForRole("admin")).toBeNull();
  });
});
