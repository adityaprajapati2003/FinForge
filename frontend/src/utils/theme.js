import { useEffect, useState } from "react";

export const THEME_STORAGE_KEY = "finforge.theme";
export const THEME_EVENT = "finforge:theme-changed";

export function normalizeTheme(theme) {
  const raw = String(theme || "").trim().toLowerCase();
  if (raw === "dark") return "Dark";
  if (raw === "system") return "System";
  return "Light";
}

export function resolveTheme(theme) {
  const normalized = normalizeTheme(theme);
  if (normalized === "Dark") return "dark";
  if (normalized === "System") {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return "light";
  }
  return "light";
}

export function getStoredTheme() {
  if (typeof window === "undefined") return "Light";
  try {
    return normalizeTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "Light";
  }
}

export function applyTheme(theme, { persist = true, notify = true } = {}) {
  const normalized = normalizeTheme(theme);
  const resolved = resolveTheme(normalized);
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themePreference = normalized.toLowerCase();
    document.documentElement.style.colorScheme = resolved;
  }
  if (persist && typeof window !== "undefined") {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch {
      // ignore storage errors
    }
  }
  if (notify && typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: { theme: normalized, resolved } }));
  }
  return { theme: normalized, resolved };
}

export function initStoredTheme() {
  return applyTheme(getStoredTheme(), { persist: false, notify: false });
}

export function watchSystemTheme() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const handler = () => {
    if (getStoredTheme() === "System") {
      applyTheme("System", { persist: false, notify: true });
    }
  };
  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", handler);
    return () => media.removeEventListener("change", handler);
  }
  if (typeof media.addListener === "function") {
    media.addListener(handler);
    return () => media.removeListener(handler);
  }
  return () => {};
}

export function useResolvedTheme() {
  const read = () =>
    typeof document !== "undefined" && document.documentElement?.dataset?.theme === "dark"
      ? "dark"
      : "light";
  const [resolved, setResolved] = useState(read);

  useEffect(() => {
    setResolved(read());
    const onThemeEvent = (event) => {
      if (event?.detail?.resolved) {
        setResolved(event.detail.resolved);
      } else {
        setResolved(read());
      }
    };
    window.addEventListener(THEME_EVENT, onThemeEvent);
    let observer = null;
    if (typeof MutationObserver !== "undefined" && document.documentElement) {
      observer = new MutationObserver(() => setResolved(read()));
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });
    }
    return () => {
      window.removeEventListener(THEME_EVENT, onThemeEvent);
      observer?.disconnect();
    };
  }, []);

  return resolved;
}
