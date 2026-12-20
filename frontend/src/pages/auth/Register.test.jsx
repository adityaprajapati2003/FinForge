import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import Register from "./Register.jsx";

describe("Register page", () => {
  it("renders password hint once without duplicate error on initial load", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/register?role=investor"]}>
        <Register />
      </MemoryRouter>,
    );
    const hintMatches = html.match(/Use at least 12 characters\./g) || [];
    expect(hintMatches.length).toBe(1);
    expect(html).not.toContain("ff-auth-field-error");
    expect(html).toContain('placeholder="Create a password"');
    expect(html).toContain('placeholder="Confirm your password"');
  });
});
