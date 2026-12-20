import { afterEach, describe, expect, it, vi } from "vitest";
import { applyTheme, normalizeTheme, resolveTheme, THEME_STORAGE_KEY } from "./theme.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("workspace theme utilities", () => {
  it("normalizes supported theme names and falls back to Light", () => {
    expect(normalizeTheme("dark")).toBe("Dark");
    expect(normalizeTheme("DARK")).toBe("Dark");
    expect(normalizeTheme("system")).toBe("System");
    expect(normalizeTheme("System")).toBe("System");
    expect(normalizeTheme("light")).toBe("Light");
    expect(normalizeTheme("")).toBe("Light");
    expect(normalizeTheme(undefined)).toBe("Light");
  });

  it("resolves System against prefers-color-scheme", () => {
    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: true }),
    });
    expect(resolveTheme("System")).toBe("dark");
    expect(resolveTheme("Light")).toBe("light");
    expect(resolveTheme("Dark")).toBe("dark");

    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: false }),
    });
    expect(resolveTheme("System")).toBe("light");
  });

  it("applies dataset attributes, colorScheme, storage, and custom event", () => {
    const store = new Map();
    const dispatched = [];
    const docEl = { dataset: {}, style: {} };
    vi.stubGlobal("document", { documentElement: docEl });
    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: true }),
      localStorage: {
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, v) => store.set(k, v),
      },
      dispatchEvent: (evt) => dispatched.push(evt),
    });

    const result = applyTheme("System");
    expect(result).toEqual({ theme: "System", resolved: "dark" });
    expect(docEl.dataset.theme).toBe("dark");
    expect(docEl.dataset.themePreference).toBe("system");
    expect(docEl.style.colorScheme).toBe("dark");
    expect(store.get(THEME_STORAGE_KEY)).toBe("System");
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0].detail).toEqual({ theme: "System", resolved: "dark" });
  });
});
