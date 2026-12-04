import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, clearToken, getToken, request, saveToken } from "./client.js";

afterEach(() => {
  vi.unstubAllGlobals();
  clearToken();
});

describe("API client", () => {
  it("adds the bearer token and parses JSON responses", async () => {
    saveToken("session-token");
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"ok":true}', {
      status: 200, headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(request("/founders/me/profile")).resolves.toEqual({ ok: true });
    expect(fetchMock.mock.calls[0][1].headers.get("Authorization")).toBe("Bearer session-token");
    expect(getToken()).toBe("session-token");
  });

  it("surfaces API errors without swallowing the message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"detail":"Forbidden"}', {
      status: 403, headers: { "content-type": "application/json" },
    })));
    await expect(request("/private")).rejects.toMatchObject({
      name: "ApiError", status: 403, message: "Forbidden",
    });
  });

  it("returns explicit network errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await expect(request("/health")).rejects.toBeInstanceOf(ApiError);
  });
});
