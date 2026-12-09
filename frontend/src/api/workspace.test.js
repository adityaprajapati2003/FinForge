import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearToken, jsonRequest, request, saveToken } from "./client.js";
import { syntheticNotice } from "../utils/constants.js";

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

describe("Workspace API & notices", () => {
  it("surfaces 503 unavailable messages from AI agent cleanly", async () => {
    saveToken("investor-jwt");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ detail: "AI answers are unavailable: no Ollama or xAI/Grok provider and model are configured." }),
        { status: 503, headers: { "content-type": "application/json" } },
      )
    ));
    await expect(
      request("/investors/me/assistant/ask", jsonRequest("POST", { question: "What are the risks?" }))
    ).rejects.toMatchObject({
      name: "ApiError",
      status: 503,
      message: "AI answers are unavailable: no Ollama or xAI/Grok provider and model are configured.",
    });
  });

  it("handles 204 no-content on document delete", async () => {
    saveToken("investor-jwt");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(request("/investors/me/company-details", { method: "DELETE" })).resolves.toBeNull();
  });

  it("exposes clear synthetic disclaimer notice", () => {
    expect(syntheticNotice).toContain("not real-world performance");
  });
});
