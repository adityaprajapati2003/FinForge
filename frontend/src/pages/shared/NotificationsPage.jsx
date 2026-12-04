import { useEffect, useState } from "react";
import { request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import DashboardLayout from "../../layouts/DashboardLayout.jsx";

export default function NotificationsPage() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { request("/notifications").then(setItems).catch((err) => setError(err.message)); }, []);
  async function markRead(id) {
    try {
      await request(`/notifications/${id}/read`, { method: "PATCH" });
      setItems((current) => current.map((item) => item.id === id ? { ...item, read: true } : item));
    } catch (err) {
      setError(err.message);
    }
  }
  return <DashboardLayout eyebrow="UPDATES" title="Notifications" intro="Stay on top of your account activity and updates."><section className="panel">{error && <ErrorBanner message={error} />}{items === null ? <LoadingInline /> : items.length === 0 ? <div className="empty-state">You’re all caught up. Updates will show up here when something changes.</div> : items.map((item) => <article className={`notification ${item.read ? "is-read" : ""}`} key={item.id}><div><strong>{item.title}</strong><p>{item.body}</p><small>{new Date(item.created_at).toLocaleString()}</small></div>{!item.read && <button className="button button-small" onClick={() => markRead(item.id)}>Mark read</button>}</article>)}</section></DashboardLayout>;
}
