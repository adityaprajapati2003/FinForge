import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { request } from "../../api/client.js";
import { resolveNotificationActionPath } from "../../api/notificationsStream.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";
import DashboardLayout from "../../layouts/DashboardLayout.jsx";

const CATEGORIES = [
  ["", "All Categories"],
  ["sales", "Sales"],
  ["documents", "Documents"],
  ["ai_agents", "AI Agents"],
  ["fundability", "Fundability"],
  ["profile", "Profile"],
  ["support", "Support"],
  ["matching", "Matching"],
  ["account_security", "Account & Security"],
];

const PAGE_SIZE = 20;

export default function NotificationsPage() {
  const navigate = useNavigate();
  const role = typeof sessionStorage !== "undefined" ? sessionStorage.getItem("finforge.session.role") : "";
  const [items, setItems] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [category, setCategory] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [busyAll, setBusyAll] = useState(false);
  const [error, setError] = useState("");

  const fetchFeed = useCallback(
    async (offset = 0, append = false) => {
      const params = new URLSearchParams({
        include_meta: "true",
        limit: String(PAGE_SIZE),
        offset: String(offset),
      });
      if (category) params.set("category", category);
      if (unreadOnly) params.set("unread_only", "true");
      try {
        const res = await request(`/notifications?${params.toString()}`);
        const list = Array.isArray(res) ? res : (res.items || []);
        setItems((prev) => (append && prev ? [...prev, ...list] : list));
        setUnreadCount(Array.isArray(res) ? list.filter((i) => !i.read).length : (res.unread_count ?? 0));
        setHasMore(Boolean(!Array.isArray(res) && res.has_more));
        setError("");
      } catch (err) {
        setError(err.message);
      }
    },
    [category, unreadOnly],
  );

  useEffect(() => {
    fetchFeed(0, false);
  }, [fetchFeed]);

  useEffect(() => {
    const onLiveUpdate = () => {
      fetchFeed(0, false);
    };
    window.addEventListener("finforge:notifications-updated", onLiveUpdate);
    return () => window.removeEventListener("finforge:notifications-updated", onLiveUpdate);
  }, [fetchFeed]);

  async function markRead(id) {
    try {
      await request(`/notifications/${id}/read`, { method: "PATCH" });
      setItems((current) =>
        (current || []).map((item) => (item.id === id ? { ...item, read: true } : item)),
      );
      setUnreadCount((count) => Math.max(0, count - 1));
    } catch (err) {
      setError(err.message);
    }
  }

  async function markAllRead() {
    if (busyAll) return;
    setBusyAll(true);
    try {
      await request("/notifications/read-all", { method: "PATCH" });
      setItems((current) => (current || []).map((item) => ({ ...item, read: true })));
      setUnreadCount(0);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAll(false);
    }
  }

  async function openNotification(item) {
    if (!item.read) {
      await markRead(item.id);
    }
    const target = resolveNotificationActionPath(item.action_url, role);
    if (target) navigate(target);
  }

  return (
    <DashboardLayout
      eyebrow="UPDATES"
      title="Notifications"
      intro="Stay on top of your account activity, sales uploads, documents, AI analyses, and support updates."
    >
      <section className="panel">
        <div className="ff-notif-toolbar">
          <div className="ff-notif-summary">
            <strong>{unreadCount} unread</strong>
            <select
              aria-label="Filter notifications by category"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              {CATEGORIES.map(([value, label]) => (
                <option key={value || "all"} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <label className="ff-notif-check">
              <input
                type="checkbox"
                checked={unreadOnly}
                onChange={(event) => setUnreadOnly(event.target.checked)}
              />
              <span>Unread only</span>
            </label>
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              className="button button-outline button-small"
              disabled={busyAll}
              onClick={markAllRead}
            >
              {busyAll ? "Marking…" : "Mark all as read"}
            </button>
          )}
        </div>

        {error && <ErrorBanner message={error} />}
        {items === null && !error ? (
          <LoadingInline />
        ) : items === null ? null : items.length === 0 ? (
          <div className="empty-state">You’re all caught up. Updates will show up here when something changes.</div>
        ) : (
          <>
            {items.map((item) => (
              <article className={`notification ${item.read ? "is-read" : ""}`} key={item.id}>
                <div className="ff-notif-copy">
                  <div className="ff-notif-meta">
                    <span className="ff-notif-badge">{(item.category || "system").replaceAll("_", " ")}</span>
                    {item.priority && item.priority !== "normal" && (
                      <span className={`ff-notif-priority is-${item.priority}`}>{item.priority}</span>
                    )}
                    <small>{new Date(item.created_at).toLocaleString()}</small>
                  </div>
                  <strong>{item.title}</strong>
                  {item.body && <p>{item.body}</p>}
                </div>
                <div className="ff-notif-actions">
                  {item.action_url && (
                    <button
                      type="button"
                      className="button button-outline button-small"
                      onClick={() => openNotification(item)}
                    >
                      Open
                    </button>
                  )}
                  {!item.read && (
                    <button type="button" className="button button-small" onClick={() => markRead(item.id)}>
                      Mark read
                    </button>
                  )}
                </div>
              </article>
            ))}
            {hasMore && (
              <div className="ff-notif-more">
                <button
                  type="button"
                  className="button button-outline button-small"
                  onClick={() => fetchFeed(items.length, true)}
                >
                  Load more notifications
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </DashboardLayout>
  );
}
