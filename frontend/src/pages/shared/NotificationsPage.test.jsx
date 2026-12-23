import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import NotificationsPage from "./NotificationsPage.jsx";
import { resolveNotificationActionPath } from "../../api/notificationsStream.js";

describe("NotificationsPage and action resolution", () => {
  it("renders Notification filters and loading shell cleanly", () => {
    const html = renderToString(
      <MemoryRouter>
        <NotificationsPage />
      </MemoryRouter>,
    );
    expect(html).toContain("Notifications");
    expect(html).toContain("All Categories");
    expect(html).toContain("Unread only");
  });

  it("resolves workspace-aware support URLs without altering direct workspace paths", () => {
    expect(resolveNotificationActionPath("/support", "founder")).toBe("/founder/support");
    expect(resolveNotificationActionPath("/support", "investor")).toBe("/investor/support");
    expect(resolveNotificationActionPath("/founder/dashboard", "founder")).toBe("/founder/dashboard");
    expect(resolveNotificationActionPath(null, "founder")).toBe("");
  });
});
