import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, clearToken, getToken, jsonRequest, request, saveToken } from "./client.js";

beforeEach(() => {
  const values = new Map();
  vi.stubGlobal("sessionStorage", {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  });
});

afterEach(() => {
  clearToken();
  vi.unstubAllGlobals();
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

  it("announces successful investor writes without announcing reads", async () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response("[]", { status: 200, headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(new Response('{"id":"tx-1"}', { status: 201, headers: { "content-type": "application/json" } })));

    await request("/investors/me/portfolio");
    expect(dispatchEvent).not.toHaveBeenCalled();
    await request("/investors/me/portfolio/transactions", jsonRequest("POST", { amount: 1 }));
    expect(dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({
      type: "finforge:investor-data-changed",
      detail: { path: "/investors/me/portfolio/transactions", method: "POST" },
    }));
  });

  it("surfaces API errors without swallowing the message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"detail":"Forbidden"}', {
      status: 403, headers: { "content-type": "application/json" },
    })));
    await expect(request("/private")).rejects.toMatchObject({
      name: "ApiError", status: 403, message: "Forbidden",
    });
  });

  it("does not attach a stale bearer token to login or registration requests", async () => {
    saveToken("malformed-stale-token");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('{"detail":"Invalid email or password"}', {
        status: 401, headers: { "content-type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response('{"created":true}', {
        status: 201, headers: { "content-type": "application/json" },
      }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(request("/auth/token", jsonRequest("POST", {
      email: "founder@example.in", password: "example-password",
    }))).rejects.toMatchObject({ status: 401, message: "Invalid email or password" });
    await expect(request("/auth/register", {
      method: "POST",
      headers: { Authorization: "Bearer caller-supplied-stale-token" },
      body: JSON.stringify({}),
    })).resolves.toEqual({ created: true });

    expect(fetchMock.mock.calls[0][1].headers.has("Authorization")).toBe(false);
    expect(fetchMock.mock.calls[1][1].headers.has("Authorization")).toBe(false);
  });

  it("clears an expired protected-session token and announces the auth expiry", async () => {
    saveToken("expired-session-token");
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"detail":"Invalid or expired token"}', {
      status: 401, headers: { "content-type": "application/json" },
    })));

    await expect(request("/auth/me")).rejects.toMatchObject({
      status: 401, message: "Invalid or expired token",
    });
    expect(getToken()).toBeNull();
    expect(dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "finforge:auth-expired" }));
  });

  it("returns explicit network errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await expect(request("/health")).rejects.toBeInstanceOf(ApiError);
  });
});
