import { useState } from "react";
import { clearToken, request } from "../api/client.js";

export default function PrivacyActions() {
  const [message, setMessage] = useState("");
  async function exportData() {
    try {
      const data = await request("/privacy/export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "finforge-data-export.json";
      link.click();
      URL.revokeObjectURL(url);
      setMessage("Your data export has downloaded.");
    } catch (error) {
      setMessage(error.message);
    }
  }
  async function eraseData() {
    if (!window.confirm("Permanently delete your account data and uploaded files? You can’t undo this.")) return;
    try {
      await request("/privacy/account", { method: "DELETE" });
      clearToken();
      sessionStorage.removeItem("finforge.session.role");
      window.location.assign("/");
    } catch (error) {
      setMessage(error.message);
    }
  }
  return <div className="button-row"><button type="button" className="button button-outline button-small" onClick={exportData}>Download my data</button><button type="button" className="button button-danger button-small" onClick={eraseData}>Delete account</button>{message && <small role="status">{message}</small>}</div>;
}
