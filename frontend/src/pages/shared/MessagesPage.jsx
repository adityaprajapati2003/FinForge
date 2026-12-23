import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getToken, jsonRequest, request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import FounderIcon from "../../components/FounderIcons.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";

const MAX_MESSAGE_LENGTH = 2000;

function initialsOf(label, fallback = "P") {
  const parts = String(label || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return fallback;
  return parts.slice(0, 2).map((p) => p[0]).join("").toUpperCase();
}

function formatMessageTime(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatFullTimestamp(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ParticipantAvatar({ conv, size = "md" }) {
  const [photoUrl, setPhotoUrl] = useState("");
  useEffect(() => {
    let active = true;
    let objUrl = "";
    if (!conv?.id || !conv?.counterparty_has_photo) {
      setPhotoUrl("");
      return undefined;
    }
    const token = getToken();
    fetch(`/api/v1/conversations/${encodeURIComponent(conv.id)}/counterparty-photo`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        objUrl = URL.createObjectURL(blob);
        setPhotoUrl(objUrl);
      })
      .catch(() => {
        if (active) setPhotoUrl("");
      });
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [conv?.id, conv?.counterparty_has_photo]);

  const label = conv?.counterparty_name || conv?.startup_name || "Participant";
  return (
    <span className={`ff-msg-avatar is-${size}`} aria-hidden="true">
      {photoUrl ? <img src={photoUrl} alt="" /> : initialsOf(label)}
    </span>
  );
}

function notifyBadgesChanged() {
  window.dispatchEvent(new CustomEvent("finforge:notifications-updated"));
}

export default function MessagesPage() {
  const role = sessionStorage.getItem("finforge.session.role") || "founder";
  const [searchParams, setSearchParams] = useSearchParams();
  const deepConvId = searchParams.get("conversation") || "";
  const threadEndRef = useRef(null);
  const autoOpenedRef = useRef("");

  const [interests, setInterests] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState("");
  const [messages, setMessages] = useState([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [filterMode, setFilterMode] = useState("all"); // all | unread
  const [searchQuery, setSearchQuery] = useState("");
  const [viewTab, setViewTab] = useState("conversations"); // conversations | requests
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false);
  const [body, setBody] = useState("");
  const [inputError, setInputError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId],
  );

  const loadAll = useCallback(async () => {
    try {
      const [intRes, convRes] = await Promise.all([
        request("/interests"),
        request("/conversations"),
      ]);
      const nextInterests = Array.isArray(intRes?.interests) ? intRes.interests : [];
      const nextConvs = Array.isArray(convRes?.conversations) ? convRes.conversations : [];
      setInterests(nextInterests);
      setConversations(nextConvs);
      return { nextInterests, nextConvs };
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchMessages = useCallback(async (convId, { markRead = false } = {}) => {
    if (!convId) return;
    setMessagesLoading(true);
    try {
      const res = await request(`/conversations/${encodeURIComponent(convId)}/messages`);
      setMessages(Array.isArray(res?.messages) ? res.messages : []);
      if (markRead) {
        await request(`/conversations/${encodeURIComponent(convId)}/read`, { method: "POST" });
        await loadAll();
        notifyBadgesChanged();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setMessagesLoading(false);
    }
  }, [loadAll]);

  const openConversation = useCallback(async (conv, { syncUrl = true } = {}) => {
    if (!conv?.id) return;
    setViewTab("conversations");
    setActiveConvId(conv.id);
    setMobileThreadOpen(true);
    setError("");
    setInputError("");
    if (syncUrl) {
      const next = new URLSearchParams(searchParams);
      next.set("conversation", conv.id);
      setSearchParams(next, { replace: true });
    }
    await fetchMessages(conv.id, { markRead: true });
  }, [fetchMessages, searchParams, setSearchParams]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Honor ?conversation=<id> deep links (e.g., from Discover "Message Founder" or notifications)
  useEffect(() => {
    if (loading || !conversations.length) return;
    if (deepConvId && autoOpenedRef.current !== deepConvId) {
      const match = conversations.find((c) => c.id === deepConvId);
      if (match) {
        autoOpenedRef.current = deepConvId;
        openConversation(match, { syncUrl: false });
        return;
      }
    }
    if (!activeConvId && !deepConvId && conversations[0] && window.innerWidth > 900) {
      autoOpenedRef.current = conversations[0].id;
      openConversation(conversations[0], { syncUrl: false });
    }
  }, [loading, conversations, deepConvId, activeConvId, openConversation]);

  // Auto-scroll active thread when new messages load
  useEffect(() => {
    if (messages.length && typeof threadEndRef.current?.scrollIntoView === "function") {
      threadEndRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages.length, activeConvId]);

  // Auto-refresh conversations & active thread on live SSE notification events
  useEffect(() => {
    const onLiveUpdate = async (event) => {
      // Avoid infinite loop for self-dispatched read notifications
      if (event?.detail?.source === "messages-read") return;
      await loadAll();
      if (activeConvId) {
        try {
          const res = await request(`/conversations/${encodeURIComponent(activeConvId)}/messages`);
          setMessages(Array.isArray(res?.messages) ? res.messages : []);
        } catch {
          // non-blocking refresh
        }
      }
    };
    window.addEventListener("finforge:notifications-updated", onLiveUpdate);
    return () => window.removeEventListener("finforge:notifications-updated", onLiveUpdate);
  }, [activeConvId, loadAll]);

  const sortedConversations = useMemo(() => {
    const copy = [...conversations];
    copy.sort((a, b) => {
      const ta = new Date(a.last_message_at || a.updated_at || 0).getTime();
      const tb = new Date(b.last_message_at || b.updated_at || 0).getTime();
      return tb - ta;
    });
    return copy;
  }, [conversations]);

  const totalUnread = useMemo(
    () => conversations.reduce((sum, c) => sum + Number(c?.unread_count || 0), 0),
    [conversations],
  );

  const pendingRequests = useMemo(
    () => interests.filter((i) => ["interested", "intro_requested"].includes(i.status)),
    [interests],
  );

  const filteredConversations = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return sortedConversations.filter((c) => {
      if (filterMode === "unread" && !(c.unread_count > 0)) return false;
      if (!term) return true;
      const hay = `${c.counterparty_name || ""} ${c.counterparty_org || ""} ${c.startup_name || ""} ${c.last_message || ""}`.toLowerCase();
      return hay.includes(term);
    });
  }, [sortedConversations, filterMode, searchQuery]);

  async function handleRespond(interestId, decision) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await request(`/interests/${encodeURIComponent(interestId)}/respond`, jsonRequest("POST", { decision }));
      setNotice(decision === "accept" ? "Request accepted — conversation opened." : "Request declined.");
      const loaded = await loadAll();
      notifyBadgesChanged();
      if (decision === "accept" && res?.conversation_id) {
        const found = loaded?.nextConvs?.find((c) => c.id === res.conversation_id);
        if (found) await openConversation(found);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkInvested(interestId) {
    if (!window.confirm("Record this as an investor-reported investment claim? This does not transfer funds or verify a bank transaction.")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(`/interests/${encodeURIComponent(interestId)}/mark-invested`, { method: "POST" });
      setNotice("Investment claim recorded (self-reported, not a verified transaction). Founder notified.");
      await loadAll();
      notifyBadgesChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendCurrentMessage() {
    if (!activeConv) return;
    const trimmed = body.trim();
    if (!trimmed) {
      setInputError("Please enter a message before sending.");
      return;
    }
    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      setInputError(`Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`);
      return;
    }
    setSending(true);
    setInputError("");
    setError("");
    try {
      await request(`/conversations/${encodeURIComponent(activeConv.id)}/messages`, jsonRequest("POST", { body: trimmed }));
      setBody("");
      const res = await request(`/conversations/${encodeURIComponent(activeConv.id)}/messages`);
      setMessages(Array.isArray(res?.messages) ? res.messages : []);
      await loadAll();
      window.dispatchEvent(new CustomEvent("finforge:notifications-updated", { detail: { source: "messages-read" } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  function handleSendSubmit(event) {
    event.preventDefault();
    sendCurrentMessage();
  }

  function handleComposerKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!sending) sendCurrentMessage();
    }
  }

  async function handleBlock(convId) {
    if (!window.confirm("Block this conversation? Neither participant will be able to send new messages.")) return;
    setBusy(true);
    setError("");
    try {
      await request(`/conversations/${encodeURIComponent(convId)}/block`, { method: "POST" });
      setNotice("Conversation blocked.");
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleReport(convId) {
    const reason = window.prompt("Briefly describe why you are reporting this conversation:");
    if (!reason) return;
    setBusy(true);
    setError("");
    try {
      await request(`/conversations/${encodeURIComponent(convId)}/report`, jsonRequest("POST", { reason }));
      setNotice("Conversation reported to support operators.");
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <main className={role === "investor" ? "ff-investor-page" : "ff-messages-page"}>
        <LoadingInline />
      </main>
    );
  }

  const pageClass = role === "investor" ? "ff-investor-page ff-messages-page" : "ff-messages-page";

  return (
    <main className={pageClass}>
      <header className="ff-messages-header">
        <div>
          <p className="ff-page-eyebrow">{role === "investor" ? "INVESTOR WORKSPACE" : "FOUNDER WORKSPACE"} <span>›</span> MESSAGES</p>
          <h1>Messages</h1>
          <p className="muted">Secure, consent-gated two-way communication between founders and investors.</p>
        </div>
        <div className="ff-messages-top-tabs" role="tablist" aria-label="Messaging views">
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === "conversations"}
            className={viewTab === "conversations" ? "is-active" : ""}
            onClick={() => setViewTab("conversations")}
          >
            Conversations{totalUnread > 0 ? ` (${totalUnread})` : ""}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === "requests"}
            className={viewTab === "requests" ? "is-active" : ""}
            onClick={() => setViewTab("requests")}
          >
            Requests{pendingRequests.length > 0 ? ` (${pendingRequests.length})` : ""}
          </button>
        </div>
      </header>

      {error && <ErrorBanner message={error} />}
      {notice && <p role="status" className="inline-notice">{notice}</p>}

      {viewTab === "conversations" && pendingRequests.length > 0 && (
        <section className="ff-founder-card ff-msg-pending-strip" aria-label="Pending connection requests">
          <div>
            <strong>{pendingRequests.length} pending connection {pendingRequests.length === 1 ? "request" : "requests"}</strong>
            <span>
              {role === "founder"
                ? "Accept an investor request to open a direct conversation."
                : "Messaging opens once the founder accepts your request."}
            </span>
          </div>
          <button type="button" className="button button-outline button-small" onClick={() => setViewTab("requests")}>
            Review Requests
          </button>
        </section>
      )}

      {viewTab === "requests" ? (
        <section className="ff-founder-card ff-msg-requests-card" aria-label="Founder–Investor requests">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">INTERESTS &amp; REQUESTS</p>
              <h2>Founder–Investor connections</h2>
            </div>
            <span className="muted">Messaging opens only after founder acceptance.</span>
          </div>
          {!interests.length ? (
            <div className="empty-state">
              {role === "investor"
                ? <>No interest requests yet. Visit <Link className="text-link" to="/investor/discover">Discover Startups</Link> to connect with founders.</>
                : "No investor interest requests yet."}
            </div>
          ) : (
            <div className="ff-doc-table-wrap">
              <table className="ff-doc-table">
                <thead>
                  <tr><th>Startup</th><th>Counterparty</th><th>Status</th><th>Details</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {interests.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.startup_name || item.startup_id}</strong>
                        <small>{[item.startup_stage, item.startup_subsector].filter(Boolean).join(" · ").replaceAll("_", " ")}</small>
                      </td>
                      <td>{item.investor_label}</td>
                      <td>
                        <span className={`ff-msg-status-pill is-${item.status}`}>
                          {item.status.replaceAll("_", " ")}
                        </span>
                        {item.claim_notice && <small style={{ display: "block", marginTop: 3 }}>Investor-reported claim</small>}
                      </td>
                      <td>{item.shared_profile?.ticket_range || item.shared_profile?.thesis || item.note || "—"}</td>
                      <td>
                        <div className="ff-msg-row-actions">
                          {role === "founder" && ["interested", "intro_requested"].includes(item.status) && (
                            <>
                              <button type="button" className="button button-small" disabled={busy} onClick={() => handleRespond(item.id, "accept")}>Accept</button>
                              <button type="button" className="button button-outline button-small" disabled={busy} onClick={() => handleRespond(item.id, "decline")}>Decline</button>
                            </>
                          )}
                          {role === "investor" && item.status === "accepted" && (
                            <button type="button" className="button button-outline button-small" disabled={busy} onClick={() => handleMarkInvested(item.id)}>
                              Record investment claim
                            </button>
                          )}
                          {item.conversation_id && (
                            <button
                              type="button"
                              className="button button-outline button-small"
                              onClick={() => {
                                const found = conversations.find((c) => c.id === item.conversation_id);
                                if (found) openConversation(found);
                              }}
                            >
                              Open chat
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className={`ff-messages-shell${mobileThreadOpen && activeConv ? " is-thread-open" : ""}`} aria-label="Direct messaging workspace">
          {/* 1. Conversation List */}
          <aside className="ff-msg-list-pane" aria-label="Conversations">
            <div className="ff-msg-list-controls">
              <label className="ff-msg-search">
                <FounderIcon name="search" size={16} />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search conversations…"
                  aria-label="Search conversations"
                />
              </label>
              <div className="ff-msg-filter-pills" role="group" aria-label="Filter conversations">
                <button
                  type="button"
                  className={filterMode === "all" ? "is-active" : ""}
                  aria-pressed={filterMode === "all"}
                  onClick={() => setFilterMode("all")}
                >
                  All ({conversations.length})
                </button>
                <button
                  type="button"
                  className={filterMode === "unread" ? "is-active" : ""}
                  aria-pressed={filterMode === "unread"}
                  onClick={() => setFilterMode("unread")}
                >
                  Unread ({conversations.filter((c) => c.unread_count > 0).length})
                </button>
              </div>
            </div>

            <div className="ff-msg-list">
              {!filteredConversations.length ? (
                <div className="ff-msg-empty-list">
                  <FounderIcon name="message" size={28} />
                  <strong>{filterMode === "unread" ? "No unread conversations" : searchQuery.trim() ? "No matching conversations" : "No conversations yet"}</strong>
                  <p>
                    {role === "investor"
                      ? "Accept or send an intro request from Discover Startups to start messaging founders."
                      : "Conversations open here once you accept an investor interest or intro request."}
                  </p>
                </div>
              ) : (
                filteredConversations.map((c) => {
                  const isActive = c.id === activeConvId;
                  const statusLabel = c.is_blocked ? "Blocked" : c.interest_status === "invested" ? "Invested" : c.is_reported ? "Reported" : "Active";
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`ff-msg-item${isActive ? " is-active" : ""}${c.unread_count > 0 ? " is-unread" : ""}`}
                      onClick={() => openConversation(c)}
                    >
                      <ParticipantAvatar conv={c} size="md" />
                      <div className="ff-msg-item-body">
                        <div className="ff-msg-item-top">
                          <strong>{c.counterparty_name || c.startup_name}</strong>
                          <time>{formatMessageTime(c.last_message_at || c.updated_at)}</time>
                        </div>
                        <small className="ff-msg-item-startup">{c.startup_name}</small>
                        <div className="ff-msg-item-bottom">
                          <span className="ff-msg-item-preview">
                            {c.last_message
                              ? `${c.last_message_sender_is_mine ? "You: " : ""}${c.last_message}`
                              : "No messages yet — say hello."}
                          </span>
                          {c.unread_count > 0 && (
                            <b className="ff-msg-unread-pill" aria-label={`${c.unread_count} unread`}>{c.unread_count}</b>
                          )}
                        </div>
                        <div className="ff-msg-item-meta">
                          <span className={`ff-msg-status-pill is-${statusLabel.toLowerCase()}`}>{statusLabel}</span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* 2. Active Conversation */}
          <div className="ff-msg-thread-pane" aria-label="Active conversation">
            {!activeConv ? (
              <div className="ff-msg-empty-thread">
                <FounderIcon name="message" size={38} />
                <h2>Select a conversation</h2>
                <p>Choose a thread from the list to view message history and reply securely.</p>
              </div>
            ) : (
              <>
                <header className="ff-msg-thread-head">
                  <button
                    type="button"
                    className="ff-msg-back-btn"
                    onClick={() => setMobileThreadOpen(false)}
                    aria-label="Back to conversations"
                  >
                    ← Back
                  </button>
                  <ParticipantAvatar conv={activeConv} size="sm" />
                  <div className="ff-msg-thread-title">
                    <h2>{activeConv.counterparty_name || activeConv.startup_name}</h2>
                    <span>
                      {activeConv.startup_name}
                      {activeConv.startup_stage ? ` · ${activeConv.startup_stage.replaceAll("_", " ")}` : ""}
                    </span>
                  </div>
                  <div className="ff-msg-thread-actions">
                    <button
                      type="button"
                      className="button button-outline button-small"
                      disabled={busy || activeConv.is_blocked}
                      onClick={() => handleBlock(activeConv.id)}
                    >
                      {activeConv.is_blocked ? "Blocked" : "Block"}
                    </button>
                    <button
                      type="button"
                      className="button button-outline button-small"
                      disabled={busy}
                      onClick={() => handleReport(activeConv.id)}
                    >
                      Report
                    </button>
                  </div>
                </header>

                <div className="ff-msg-stream" role="log" aria-live="polite">
                  {messagesLoading && !messages.length ? (
                    <LoadingInline />
                  ) : !messages.length ? (
                    <div className="ff-msg-empty-list" style={{ margin: "auto" }}>
                      <FounderIcon name="message" size={28} />
                      <strong>No messages yet</strong>
                      <p>Start the conversation about {activeConv.startup_name}.</p>
                    </div>
                  ) : (
                    messages.map((m) => (
                      <article
                        key={m.id}
                        className={`ff-msg-bubble-row${m.is_mine ? " is-mine" : " is-theirs"}`}
                      >
                        <div className="ff-msg-bubble">
                          <span className="ff-msg-sender">{m.is_mine ? "You" : (m.sender_name || activeConv.counterparty_name || "Participant")}</span>
                          <p>{m.body}</p>
                          <footer className="ff-msg-meta">
                            <time>{formatFullTimestamp(m.created_at)}</time>
                            {m.is_mine && <span>{m.read_at ? "Read" : "Sent"}</span>}
                          </footer>
                        </div>
                      </article>
                    ))
                  )}
                  <div ref={threadEndRef} />
                </div>

                {activeConv.is_blocked ? (
                  <div className="ff-msg-blocked-banner" role="status">
                    This conversation is blocked. New messages cannot be sent.
                  </div>
                ) : (
                  <form className="ff-msg-composer" onSubmit={handleSendSubmit}>
                    {inputError && <p className="ff-msg-input-error" role="alert">{inputError}</p>}
                    <div className="ff-msg-composer-row">
                      <textarea
                        value={body}
                        onChange={(e) => {
                          setBody(e.target.value);
                          if (inputError) setInputError("");
                        }}
                        onKeyDown={handleComposerKeyDown}
                        maxLength={MAX_MESSAGE_LENGTH}
                        rows={2}
                        placeholder="Write a message… (Enter to send, Shift+Enter for new line)"
                        aria-label="Message input"
                        disabled={sending}
                      />
                      <button
                        type="submit"
                        className="button ff-msg-send-btn"
                        disabled={sending}
                      >
                        <FounderIcon name="send" size={16} />
                        <span>{sending ? "Sending…" : "Send"}</span>
                      </button>
                    </div>
                    <small className="ff-msg-char-count">{body.length} / {MAX_MESSAGE_LENGTH}</small>
                  </form>
                )}
              </>
            )}
          </div>

          {/* 3. Context Panel */}
          <aside className="ff-msg-context-pane" aria-label="Conversation context">
            {!activeConv ? (
              <p className="muted" style={{ fontSize: 12 }}>Select a thread to view startup and relationship context.</p>
            ) : (
              <>
                <div className="ff-msg-ctx-profile">
                  <ParticipantAvatar conv={activeConv} size="lg" />
                  <h3>{activeConv.counterparty_name || activeConv.startup_name}</h3>
                  <span className="ff-msg-ctx-role">
                    {activeConv.counterparty_role === "investor" ? "Investor" : "Founder"}
                    {activeConv.counterparty_org && activeConv.counterparty_org !== activeConv.counterparty_name
                      ? ` · ${activeConv.counterparty_org}`
                      : ""}
                  </span>
                </div>

                <div className="ff-msg-ctx-card">
                  <h4>Associated Startup</h4>
                  <strong>{activeConv.startup_name}</strong>
                  <dl>
                    <div><dt>Stage</dt><dd>{activeConv.startup_stage ? activeConv.startup_stage.replaceAll("_", " ") : "Not specified"}</dd></div>
                    <div><dt>Subsector</dt><dd>{activeConv.startup_subsector || "Not specified"}</dd></div>
                    <div><dt>Relationship</dt><dd>{activeConv.is_blocked ? "Blocked" : (activeConv.interest_status || "Accepted").replaceAll("_", " ")}</dd></div>
                  </dl>
                  {activeConv.interest_status === "invested" && (
                    <p className="ff-msg-claim-note">Investor-reported claim, not a verified bank transaction.</p>
                  )}
                  <Link
                    className="button button-outline button-small ff-msg-ctx-link"
                    to={role === "investor" ? `/investor/discover?startup=${encodeURIComponent(activeConv.startup_id)}` : "/founder/investors"}
                  >
                    {role === "investor" ? "View Public Profile" : "Open Investor Navigator"}
                  </Link>
                </div>

                {role === "investor" && activeConv.interest_status === "accepted" && activeConv.interest_id && (
                  <button
                    type="button"
                    className="button button-outline button-small ff-msg-ctx-link"
                    disabled={busy}
                    onClick={() => handleMarkInvested(activeConv.interest_id)}
                  >
                    Record investment claim
                  </button>
                )}

                <div className="ff-msg-privacy-box">
                  <FounderIcon name="shield" size={16} />
                  <p>
                    Only non-private participant identity and public startup details appear here. Private founder records and private investor diligence notes are never shared.
                  </p>
                </div>
              </>
            )}
          </aside>
        </section>
      )}
    </main>
  );
}
