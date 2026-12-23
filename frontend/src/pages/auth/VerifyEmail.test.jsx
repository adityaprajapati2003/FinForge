import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import VerifyEmail from "./VerifyEmail.jsx";

describe("email verification route", () => {
  it("renders resend controls without displaying a token", () => {
    const html = renderToString(
      <MemoryRouter initialEntries={["/verify-email?token=do-not-render-this-token"]}>
        <VerifyEmail />
      </MemoryRouter>,
    );
    expect(html).toContain("Verifying your email");
    expect(html).toContain("Verifying your email");
    expect(html).not.toContain("do-not-render-this-token");
  });

  it("renders a resend option when no verification token is present", () => {
    const html = renderToString(
      <MemoryRouter initialEntries={["/verify-email"]}>
        <VerifyEmail />
      </MemoryRouter>,
    );
    expect(html).toContain("Resend verification email");
    expect(html).toContain("email address");
  });
});
