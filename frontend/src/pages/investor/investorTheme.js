import { getToken } from "../../api/client.js";
import { applyTheme } from "../../utils/theme.js";

const API_BASE = import.meta.env.VITE_API_BASE || "";

export function applyInvestorTheme(theme) {
  return applyTheme(theme);
}

export async function fetchInvestorPhotoUrl() {
  const token = getToken();
  if (!token) return null;
  try {
    const res = await fetch(`${API_BASE}/api/v1/investors/me/profile-photo`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}
