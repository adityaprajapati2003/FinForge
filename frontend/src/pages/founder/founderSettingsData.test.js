import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearToken, saveToken } from "../../api/client.js";
import { fetchFounderSettingsData } from "./founderSettingsData.js";

const apiPayloads = {
  "/api/v1/auth/me": { email: "founder@example.in" },
  "/api/v1/founders/me/profile": {
    display_name: "Founder",
    contact_data: {},
    startup: { name: "Northstar Payments" },
  },
  "/api/v1/pitch-decks": [{ deck_id: "deck-1" }, { deck_id: "deck-2" }],
  "/api/v1/founders/me/startup-idea": { available: true, filename: "idea.pdf" },
  "/api/v1/founders/me/company-data": {
    sales: { record_count: 2 },
    testimonials: { record_count: 1 },
  },
  "/api/v1/support/tickets": [{ id: "ticket-1" }],
};

beforeEach(() => {
  const values = new Map();
  vi.stubGlobal("sessionStorage", {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  });
  saveToken("founder-session-token");
});

afterEach(() => {
  clearToken();
  vi.unstubAllGlobals();
});

describe("founder settings data snapshot", () => {
  it("uses only authenticated founder records for the summary", async () => {
    const fetchMock = vi.fn(async (url) => new Response(
      JSON.stringify(apiPayloads[new URL(url, "http://localhost").pathname]),
      { status: 200, headers: { "content-type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchFounderSettingsData()).resolves.toEqual({
      email: "founder@example.in",
      founderProfileSaved: true,
      startupName: "Northstar Payments",
      pitchDeckCount: 2,
      startupIdeaAvailable: true,
      salesPeriodCount: 2,
      testimonialCount: 1,
      supportTicketCount: 1,
    });
    expect(fetchMock).toHaveBeenCalledTimes(6);
    for (const [, options] of fetchMock.mock.calls) {
      expect(options.headers.get("Authorization")).toBe("Bearer founder-session-token");
    }
  });

  it("shows empty persisted state when the account has no saved founder records", async () => {
    const fetchMock = vi.fn(async (url) => {
      const path = new URL(url, "http://localhost").pathname;
      const payload = {
        "/api/v1/auth/me": { email: "new-founder@example.in" },
        "/api/v1/founders/me/profile": { display_name: "", contact_data: {}, startup: null },
        "/api/v1/pitch-decks": [],
        "/api/v1/founders/me/startup-idea": { available: false },
        "/api/v1/founders/me/company-data": { sales: null, testimonials: null },
        "/api/v1/support/tickets": [],
      }[path];
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchFounderSettingsData()).resolves.toEqual({
      email: "new-founder@example.in",
      founderProfileSaved: false,
      startupName: "",
      pitchDeckCount: 0,
      startupIdeaAvailable: false,
      salesPeriodCount: 0,
      testimonialCount: 0,
      supportTicketCount: 0,
    });
  });
});
