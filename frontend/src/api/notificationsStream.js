import { getToken, request } from "./client.js";

const API_BASE = import.meta.env.VITE_API_BASE || "";

function dispatchUpdate(detail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("finforge:notifications-updated", { detail }));
}

export function resolveNotificationActionPath(actionUrl, role) {
  if (!actionUrl) return "";
  if (actionUrl === "/support") {
    if (role === "founder") return "/founder/support";
    if (role === "investor") return "/investor/support";
  }
  return actionUrl;
}

/**
 * Subscribe to real-time SSE notification updates with automatic polling fallback.
 * Returns a cleanup function.
 */
export function subscribeNotifications({ onEvent, pollIntervalMs = 30000 } = {}) {
  const token = getToken();
  if (!token || typeof window === "undefined") return () => {};

  const controller = new AbortController();
  let stopped = false;
  let timerId = null;

  const pollOnce = () => {
    request("/notifications/unread-count")
      .then((res) => {
        if (stopped) return;
        const payload = { type: "unread_sync", unread_count: res.unread_count ?? 0 };
        onEvent?.(payload);
        dispatchUpdate(payload);
      })
      .catch(() => {});
  };

  const startFallbackPolling = () => {
    if (stopped || timerId !== null) return;
    timerId = window.setInterval(pollOnce, pollIntervalMs);
  };

  async function connectStream() {
    try {
      const response = await fetch(`${API_BASE}/api/v1/notifications/stream`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        startFallbackPolling();
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let currentEvent = "message";
      while (!stopped) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line) {
            currentEvent = "message";
            continue;
          }
          if (line.startsWith("event:")) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            const raw = line.slice(5).trim();
            if (!raw) continue;
            try {
              const data = JSON.parse(raw);
              if (currentEvent === "init" || currentEvent === "notification") {
                onEvent?.(data);
                dispatchUpdate(data);
              }
            } catch {
              // Ignore malformed heartbeat frames
            }
          }
        }
      }
      if (!stopped) startFallbackPolling();
    } catch {
      if (!stopped) startFallbackPolling();
    }
  }

  connectStream();

  return () => {
    stopped = true;
    controller.abort();
    if (timerId !== null) window.clearInterval(timerId);
  };
}
