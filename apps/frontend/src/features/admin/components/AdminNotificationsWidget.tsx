"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowUpRight,
  Bell,
  Check,
  CheckCheck,
  MessageSquareWarning,
  ShieldAlert,
  Trash2,
  UserX,
  X,
} from "lucide-react";
import { Modal } from "@/components/common";
import { SquareSpin } from "@/components/ui/loader";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AdminInboxNotificationItem,
  clearAllAdminInboxNotificationsApi,
  fetchAdminInboxNotificationsApi,
  markAdminInboxNotificationReadApi,
  markAllAdminInboxNotificationsReadApi,
} from "@/services/notificationService";

type InboxFilter =
  | "all"
  | "action"
  | "account_suspended"
  | "support_ticket"
  | "account_deletion";

function formatRelativeTime(dateString?: string): string {
  if (!dateString) return "";
  const time = new Date(dateString).getTime();
  if (Number.isNaN(time)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(dateString).toLocaleDateString();
}

function getTypeStyle(type: AdminInboxNotificationItem["type"]) {
  if (type === "account_suspended") {
    return {
      label: "Account Suspended",
      actionLabel: "Review Account",
      icon: ShieldAlert,
      border: "rgba(245, 158, 11, 0.45)",
      bg: "rgba(245, 158, 11, 0.14)",
      color: "#fbbf24",
    };
  }
  if (type === "account_deletion") {
    return {
      label: "Account Deletion",
      actionLabel: "Review Deletion",
      icon: UserX,
      border: "rgba(244, 63, 94, 0.4)",
      bg: "rgba(244, 63, 94, 0.14)",
      color: "#fda4af",
    };
  }
  return {
    label: "User Query",
    actionLabel: "View Ticket",
    icon: MessageSquareWarning,
    border: "rgba(6, 182, 212, 0.4)",
    bg: "rgba(6, 182, 212, 0.14)",
    color: "#67e8f9",
  };
}

const ADMIN_HIDDEN_POPUPS_KEY = "jobprep_admin_hidden_notification_popups";

function readStoredHiddenPopupIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(ADMIN_HIDDEN_POPUPS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function persistHiddenPopupIds(ids: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    // Keep only the most recent 200 IDs so storage stays bounded
    const list = Array.from(ids).slice(-200);
    window.localStorage.setItem(ADMIN_HIDDEN_POPUPS_KEY, JSON.stringify(list));
  } catch {}
}

export default function AdminNotificationsWidget() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<AdminInboxNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [hiddenPopupIds, setHiddenPopupIds] = useState<Set<string>>(() => readStoredHiddenPopupIds());
  const unreadCountRef = useRef(0);
  const hasLoadedRef = useRef(false);
  const lastFetchedAtRef = useRef(0);
  const autoMarkingRef = useRef(false);

  const hidePopupIds = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setHiddenPopupIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const id of ids) {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      }
      if (!changed) return prev;
      persistHiddenPopupIds(next);
      return next;
    });
  }, []);

  const syncUnreadCount = useCallback((count: number) => {
    unreadCountRef.current = count;
    setUnreadCount(count);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("admin-notifications-count", { detail: { unreadCount: count } })
      );
    }
  }, []);

  const loadNotifications = useCallback(
    async (showLoader = false) => {
      if (typeof window === "undefined") return;
      const token = localStorage.getItem("token");
      if (!token) return;

      const shouldShowLoader = showLoader && !hasLoadedRef.current;
      try {
        if (shouldShowLoader) setLoading(true);
        const isInitialFetch = !hasLoadedRef.current;
        const res = await fetchAdminInboxNotificationsApi();
        hasLoadedRef.current = true;
        lastFetchedAtRef.current = Date.now();
        if (isInitialFetch && res.notifications.length > 0) {
          // Do not re-open floating notification popups on every page reload
          hidePopupIds(res.notifications.map((n) => n.id));
        }
        setNotifications(res.notifications);
        syncUnreadCount(res.unreadCount);
      } catch (err) {
        console.warn("Could not load admin inbox notifications:", err);
      } finally {
        if (shouldShowLoader) setLoading(false);
      }
    },
    [syncUnreadCount, hidePopupIds]
  );

  useEffect(() => {
    void loadNotifications(false);

    const POLL_INTERVAL_MS = 30_000;
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void loadNotifications(false);
    }, POLL_INTERVAL_MS);

    const handleVisibilityOrFocus = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (Date.now() - lastFetchedAtRef.current >= 20_000) {
        void loadNotifications(false);
      }
    };

    const handleOpen = () => {
      setIsModalOpen(true);
      void loadNotifications(true);
    };
    const handleRefresh = () => {
      void loadNotifications(false);
    };
    const handleCountRequest = () => {
      window.dispatchEvent(
        new CustomEvent("admin-notifications-count", {
          detail: { unreadCount: unreadCountRef.current },
        })
      );
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);
    window.addEventListener("open-admin-notifications", handleOpen);
    window.addEventListener("admin-notifications-updated", handleRefresh);
    window.addEventListener("admin-users-updated", handleRefresh);
    window.addEventListener("admin-deletion-requests-updated", handleRefresh);
    window.addEventListener("support_tickets_updated", handleRefresh);
    window.addEventListener("request-admin-notifications-count", handleCountRequest);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      window.removeEventListener("open-admin-notifications", handleOpen);
      window.removeEventListener("admin-notifications-updated", handleRefresh);
      window.removeEventListener("admin-users-updated", handleRefresh);
      window.removeEventListener("admin-deletion-requests-updated", handleRefresh);
      window.removeEventListener("support_tickets_updated", handleRefresh);
      window.removeEventListener("request-admin-notifications-count", handleCountRequest);
    };
  }, [loadNotifications]);

  const handleMarkRead = useCallback(
    async (id: string) => {
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
        syncUnreadCount(next.filter((n) => !n.isRead).length);
        return next;
      });
      hidePopupIds([id]);

      try {
        await markAdminInboxNotificationReadApi(id);
      } catch (err) {
        console.error("Failed to mark admin notification read:", err);
        toast.error("Failed to mark notification as read.");
      }
    },
    [hidePopupIds, syncUnreadCount]
  );

  const handleMarkAllRead = useCallback(
    async (silent = false) => {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      syncUnreadCount(0);

      try {
        await markAllAdminInboxNotificationsReadApi();
        if (!silent) {
          toast.success("All admin notifications marked as read.");
        }
      } catch (err) {
        console.error("Failed to mark all admin notifications read:", err);
        if (!silent) {
          toast.error("Failed to mark all notifications as read.");
        }
      }
    },
    [syncUnreadCount]
  );

  const handleClearAll = async () => {
    try {
      setClearingAll(true);
      await clearAllAdminInboxNotificationsApi();
      setNotifications([]);
      syncUnreadCount(0);
      toast.success("All admin notifications cleared.");
    } catch (err) {
      console.error("Failed to clear admin notifications:", err);
      toast.error("Failed to clear notifications.");
    } finally {
      setClearingAll(false);
    }
  };

  // Automatically mark viewed notifications as Read in DB when Notification Center opens
  useEffect(() => {
    if (!isModalOpen || loading || autoMarkingRef.current) return;
    const hasUnread = notifications.some((n) => !n.isRead);
    if (!hasUnread) return;

    autoMarkingRef.current = true;
    void markAllAdminInboxNotificationsReadApi()
      .then(() => {
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        syncUnreadCount(0);
      })
      .catch((err) => {
        console.error("Failed to auto-mark admin notifications as read:", err);
      })
      .finally(() => {
        autoMarkingRef.current = false;
      });
  }, [isModalOpen, loading, notifications, syncUnreadCount]);

  const handleNavigateToItem = (item: AdminInboxNotificationItem) => {
    if (!item.isRead) {
      void handleMarkRead(item.id);
    }
    setIsModalOpen(false);
    router.push(item.href);
  };

  const filteredNotifications = useMemo(() => {
    if (filter === "action") return notifications.filter((n) => n.isActionRequired);
    if (filter === "account_suspended")
      return notifications.filter((n) => n.type === "account_suspended");
    if (filter === "support_ticket") return notifications.filter((n) => n.type === "support_ticket");
    if (filter === "account_deletion") return notifications.filter((n) => n.type === "account_deletion");
    return notifications;
  }, [notifications, filter]);

  const actionCount = useMemo(
    () => notifications.filter((n) => n.isActionRequired).length,
    [notifications]
  );

  const latestUnreadPopup = useMemo(() => {
    if (isModalOpen) return null;
    const newestUnread = notifications.find((n) => !n.isRead && n.isActionRequired);
    if (!newestUnread || hiddenPopupIds.has(newestUnread.id)) return null;
    return newestUnread;
  }, [notifications, hiddenPopupIds, isModalOpen]);

  // Display floating notification popup for only 3 seconds, then automatically dismiss
  useEffect(() => {
    if (!latestUnreadPopup) return;
    const popupId = latestUnreadPopup.id;
    const timer = setTimeout(() => {
      hidePopupIds([popupId]);
    }, 3000);
    return () => clearTimeout(timer);
  }, [latestUnreadPopup, hidePopupIds]);

  const popupStyle = latestUnreadPopup ? getTypeStyle(latestUnreadPopup.type) : null;
  const PopupIcon = popupStyle?.icon || Bell;

  return (
    <>
      {/* Non-intrusive live popup for unread user queries or deletion requests */}
      {latestUnreadPopup && popupStyle && (
        <div
          role="status"
          style={{
            position: "fixed",
            top: 20,
            right: 24,
            zIndex: 998,
            width: "min(370px, calc(100vw - 32px))",
            background: "rgba(15, 23, 42, 0.96)",
            border: `1px solid ${popupStyle.border}`,
            borderRadius: 16,
            padding: 14,
            boxShadow: "0 18px 40px rgba(0, 0, 0, 0.65)",
            backdropFilter: "blur(16px)",
            color: "#f8fafc",
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: popupStyle.bg,
                border: `1px solid ${popupStyle.border}`,
                color: popupStyle.color,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <PopupIcon className="size-4" />
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    color: popupStyle.color,
                  }}
                >
                  {popupStyle.label}
                </span>
                <button
                  type="button"
                  aria-label="Dismiss admin notification popup"
                  onClick={() => hidePopupIds([latestUnreadPopup.id])}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#94a3b8",
                    cursor: "pointer",
                    padding: 2,
                    display: "flex",
                    alignItems: "center",
                  }}
                >
                  <X className="size-3.5" />
                </button>
              </div>

              <div style={{ fontSize: 13, fontWeight: 700, color: "white", marginTop: 2 }}>
                {latestUnreadPopup.title}
              </div>
              <p
                style={{
                  fontSize: 12,
                  color: "#cbd5e1",
                  margin: "4px 0 0",
                  lineHeight: 1.45,
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {latestUnreadPopup.message}
              </p>

              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => handleNavigateToItem(latestUnreadPopup)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "4px 10px",
                    borderRadius: 6,
                    background: popupStyle.bg,
                    border: `1px solid ${popupStyle.border}`,
                    color: popupStyle.color,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {popupStyle.actionLabel}
                  <ArrowUpRight className="size-3" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsModalOpen(true)}
                  style={{
                    marginLeft: "auto",
                    background: "transparent",
                    border: "none",
                    color: "#94a3b8",
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  View all ({notifications.length})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Admin Notification Center Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Admin Notifications"
        icon={<Bell className="size-5 text-pink-400" />}
        maxWidth={600}
        footer={
          notifications.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-400">
                {unreadCount > 0
                  ? `${unreadCount} unread`
                  : `${notifications.length} notification${notifications.length === 1 ? "" : "s"}`}
              </span>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleMarkAllRead(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-pink-500/35 bg-pink-500/15 px-3 py-1.5 text-xs font-semibold text-pink-300 transition-colors hover:bg-pink-500/25 cursor-pointer"
                  >
                    <CheckCheck className="size-3.5" />
                    Mark all as read
                  </button>
                )}
                <button
                  type="button"
                  disabled={clearingAll}
                  onClick={handleClearAll}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                >
                  <Trash2 className="size-3.5" />
                  {clearingAll ? "Clearing..." : "Clear All Notifications"}
                </button>
              </div>
            </div>
          ) : undefined
        }
      >
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {([
            { id: "all", label: `All (${notifications.length})` },
            { id: "action", label: `Action Required (${actionCount})` },
            { id: "account_suspended", label: "Suspended Accounts" },
            { id: "support_ticket", label: "User Queries" },
            { id: "account_deletion", label: "Account Deletions" },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                filter === tab.id
                  ? "border-pink-500/50 bg-pink-500/20 text-pink-300"
                  : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <SquareSpin size="md" text="Loading admin notifications..." minHeight={140} />
        ) : filteredNotifications.length === 0 ? (
          <div className="py-10 text-center">
            <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-400">
              <Bell className="size-5" />
            </div>
            <p className="text-sm font-semibold text-white">No notifications right now</p>
            <p className="mt-1 text-xs text-slate-400">
              Suspended account alerts, support queries, and deletion requests will appear here.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {filteredNotifications.map((item) => {
              const style = getTypeStyle(item.type);
              const Icon = style.icon;
              return (
                <div
                  key={item.id}
                  className="rounded-xl p-3.5 transition-colors"
                  style={{
                    background: item.isRead
                      ? "rgba(255, 255, 255, 0.02)"
                      : "rgba(255, 255, 255, 0.05)",
                    border: item.isRead
                      ? "1px solid rgba(255, 255, 255, 0.07)"
                      : `1px solid ${style.border}`,
                  }}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg"
                      style={{
                        background: style.bg,
                        border: `1px solid ${style.border}`,
                        color: style.color,
                      }}
                    >
                      <Icon className="size-4" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="text-[10px] font-bold uppercase tracking-wider"
                            style={{ color: style.color }}
                          >
                            {style.label}
                          </span>
                          <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                            {item.status}
                          </span>
                          {item.priority && (
                            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                              {item.priority}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>

                      <h4 className="mt-1 text-sm font-bold text-white">
                        {item.title}
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-slate-300">
                        {item.message}
                      </p>

                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleNavigateToItem(item)}
                          className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition hover:brightness-110 cursor-pointer"
                          style={{
                            background: style.bg,
                            border: `1px solid ${style.border}`,
                            color: style.color,
                          }}
                        >
                          {style.actionLabel}
                          <ArrowUpRight className="size-3" />
                        </button>

                        {!item.isRead && (
                          <div className="ml-auto flex items-center gap-2">
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <button
                                    type="button"
                                    onClick={() => handleMarkRead(item.id)}
                                    className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10 cursor-pointer"
                                  >
                                    <Check className="size-3" />
                                    Read
                                  </button>
                                }
                              />
                              <TooltipContent side="top" sideOffset={6}>
                                Mark as read
                              </TooltipContent>
                            </Tooltip>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </>
  );
}
