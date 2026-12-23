const API_BASE = import.meta.env.VITE_API_BASE || "";
const TOKEN_KEY = "fundable.session.token";

function announceInvestorMutation(path, method) {
  if (typeof window === "undefined" || !/^\/(investors\/me|matches|notifications)(\/|$)/.test(path)) return;
  const event = new Event("finforge:investor-data-changed");
  event.detail = { path, method };
  window.dispatchEvent(event);
}

export function formatApiErrorDetail(detail, fallbackStatus = 0) {
  if (!detail) return fallbackStatus ? `Request failed (${fallbackStatus})` : "Request failed";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const parts = detail.map((item) => {
      if (typeof item === "string") return item;
      const loc = Array.isArray(item?.loc) ? item.loc.filter((p) => p !== "body").join(".") : "";
      const msg = item?.msg || item?.message || JSON.stringify(item);
      return loc ? `${loc}: ${msg}` : String(msg);
    }).filter(Boolean);
    return parts.length ? parts.join("; ") : (fallbackStatus ? `Request failed (${fallbackStatus})` : "Request failed");
  }
  if (typeof detail === "object") {
    const base = detail.message || detail.error || detail.detail;
    if (base) {
      return detail.suggestion ? `${base} ${detail.suggestion}` : String(base);
    }
    try {
      return JSON.stringify(detail);
    } catch {
      return fallbackStatus ? `Request failed (${fallbackStatus})` : "Request failed";
    }
  }
  return String(detail);
}

export class ApiError extends Error {
  constructor(message, status = 0, details = null) {
    super(typeof message === "string" ? message : formatApiErrorDetail(message, status));
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

export function saveToken(token) {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export async function request(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getToken();
  const requestPath = path.split("?")[0].replace(/\/+$/, "") || "/";
  const isPublicAuthRequest = ["/auth/token", "/auth/register"].includes(requestPath);
  if (isPublicAuthRequest) headers.delete("Authorization");
  else if (token) headers.set("Authorization", `Bearer ${token}`);
  const bodyIsForm = options.body instanceof FormData;
  if (options.body && !bodyIsForm && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  let response;
  try {
    response = await fetch(`${API_BASE}/api/v1${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError("The service is unreachable. Check your connection and try again.");
  }
  if (response.status === 204) {
    if (options.method && options.method.toUpperCase() !== "GET") announceInvestorMutation(path, options.method.toUpperCase());
    return null;
  }
  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json")
    ? await response.json()
    : await response.text();
  if (!response.ok) {
    if (
      response.status === 401
      && typeof payload === "object"
      && payload?.detail === "Invalid or expired token"
      && token
      && getToken() === token
      && headers.get("Authorization") === `Bearer ${token}`
    ) {
      clearToken();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("finforge:auth-expired"));
      }
    }
    const message = typeof payload === "object" && payload?.detail
      ? formatApiErrorDetail(payload.detail, response.status)
      : `Request failed (${response.status})`;
    throw new ApiError(message, response.status, payload);
  }
  if (options.method && options.method.toUpperCase() !== "GET") announceInvestorMutation(path, options.method.toUpperCase());
  return payload;
}

export function jsonRequest(method, data) {
  return { method, body: JSON.stringify(data) };
}

export async function downloadBlob(path, filename) {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let response;
  try {
    response = await fetch(`${API_BASE}/api/v1${path}`, { headers });
  } catch {
    throw new ApiError("The service is unreachable. Check your connection and try again.");
  }
  if (!response.ok) {
    const contentType = response.headers.get("content-type") || "";
    const payload = contentType.includes("application/json")
      ? await response.json().catch(() => ({}))
      : await response.text().catch(() => "");
    if (
      response.status === 401
      && typeof payload === "object"
      && payload?.detail === "Invalid or expired token"
      && token
      && getToken() === token
    ) {
      clearToken();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("finforge:auth-expired"));
      }
    }
    const message = typeof payload === "object" && payload?.detail
      ? formatApiErrorDetail(payload.detail, response.status)
      : `Download failed (${response.status})`;
    throw new ApiError(message, response.status, payload);
  }
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
