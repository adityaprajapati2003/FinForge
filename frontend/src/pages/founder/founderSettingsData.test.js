import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearToken, saveToken } from "../../api/client.js";
import { fetchFounderSettingsData } from "./founderSettingsData.js";

const apiPayloads = {
  "/api/v1/auth/me": { email: "founder@example.in" },
  "/api/v1/founders/me/profile": {
    display_name: "Founder",
    email_verified: true,
    profile_photo_available: true,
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
      emailVerified: true,
      profilePhotoAvailable: true,
      displayName: "Founder",
      phone: "",
      location: "",
      founderProfileSaved: true,
      startupName: "Northstar Payments",
      companyAdded: true,
      pitchDeckCount: 2,
      startupIdeaAvailable: true,
      salesPeriodCount: 2,
      testimonialCount: 1,
      supportTicketCount: 1,
      unavailableSections: [],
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
        "/api/v1/founders/me/profile": { display_name: "", email_verified: false, profile_photo_available: false, contact_data: {}, startup: null },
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
      emailVerified: false,
      profilePhotoAvailable: false,
      displayName: "",
      phone: "",
      location: "",
      founderProfileSaved: false,
      startupName: "",
      companyAdded: false,
      pitchDeckCount: 0,
      startupIdeaAvailable: false,
      salesPeriodCount: 0,
      testimonialCount: 0,
      supportTicketCount: 0,
      unavailableSections: [],
    });
  });

  it("keeps PostgreSQL account details visible when Mongo-backed records are unavailable", async () => {
    const fetchMock = vi.fn(async (url) => {
      const path = new URL(url, "http://localhost").pathname;
      if (["/api/v1/founders/me/startup-idea", "/api/v1/founders/me/company-data"].includes(path)) {
        return new Response(JSON.stringify({ detail: "Document store unavailable" }), { status: 503, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify(apiPayloads[path]), { status: 200, headers: { "content-type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchFounderSettingsData()).resolves.toMatchObject({
      email: "founder@example.in",
      startupName: "Northstar Payments",
      pitchDeckCount: 2,
      startupIdeaAvailable: null,
      salesPeriodCount: null,
      testimonialCount: null,
      unavailableSections: ["startup idea status", "company data"],
    });
  });
});
