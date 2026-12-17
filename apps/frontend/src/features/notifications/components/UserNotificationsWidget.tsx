"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Bell, Check, CheckCheck, Copy, MessageSquare, Sparkles, Tag, Trash2, Wrench, X } from "lucide-react";
import { Modal } from "@/components/common";
import { SquareSpin } from "@/components/ui/loader";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  clearAllUserNotificationsApi,
  fetchUserNotificationsApi,
  markAllUserNotificationsReadApi,
  markUserNotificationReadApi,
  UserNotificationItem,
} from "@/services/notificationService";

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

function getTypeStyle(type: UserNotificationItem["type"]) {
  switch (type) {
    case "coupon":
      return {
        label: "Exclusive Offer",
        icon: Tag,
        border: "rgba(236, 72, 153, 0.35)",
        bg: "rgba(236, 72, 153, 0.12)",
        color: "#f472b6",
      };
    case "maintenance":
      return {
        label: "Maintenance Alert",
        icon: Wrench,
        border: "rgba(245, 158, 11, 0.4)",
        bg: "rgba(245, 158, 11, 0.14)",
        color: "#fbbf24",
      };
    case "renewal":
      return {
        label: "Renewal Alert",
        icon: Sparkles,
        border: "rgba(124, 58, 237, 0.4)",
        bg: "rgba(124, 58, 237, 0.14)",
        color: "#c4b5fd",
      };
    case "support":
      return {
        label: "Support Reply",
        icon: MessageSquare,
        border: "rgba(6, 182, 212, 0.35)",
        bg: "rgba(6, 182, 212, 0.14)",
        color: "#67e8f9",
      };
    default:
      return {
        label: "Notification",
        icon: Bell,
        border: "rgba(56, 189, 248, 0.35)",
        bg: "rgba(56, 189, 248, 0.12)",
        color: "#38bdf8",
      };
  }
}

export default function UserNotificationsWidget() {
  const [notifications, setNotifications] = useState<UserNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [hiddenPopupIds, setHiddenPopupIds] = useState<Set<string>>(() => new Set());
  const unreadCountRef = useRef(0);
  const hasLoadedRef = useRef(false);
  const lastFetchedAtRef = useRef(0);
  const autoMarkingRef = useRef(false);

  const syncUnreadCount = useCallback((count: number) => {
    unreadCountRef.current = count;
    setUnreadCount(count);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("user-notifications-count", { detail: { unreadCount: count } })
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
        const res = await fetchUserNotificationsApi();
        hasLoadedRef.current = true;
        lastFetchedAtRef.current = Date.now();
        setNotifications(res.notifications);
        syncUnreadCount(res.unreadCount);
      } catch (err) {
        console.warn("Could not load website notifications:", err);
      } finally {
        if (shouldShowLoader) setLoading(false);
      }
    },
    [syncUnreadCount]
  );

  useEffect(() => {
    let active = true;
    const fetchInitial = async () => {
      if (typeof window === "undefined") return;
      const token = localStorage.getItem("token");
      if (!token) return;
      try {
        const res = await fetchUserNotificationsApi();
        if (!active) return;
        hasLoadedRef.current = true;
        lastFetchedAtRef.current = Date.now();
        setNotifications(res.notifications);
        syncUnreadCount(res.unreadCount);
      } catch (err) {
        console.warn("Could not load website notifications:", err);
      }
    };

    void fetchInitial();

    const POLL_INTERVAL_MS = 60_000;
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void loadNotifications(false);
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (
        typeof document !== "undefined" &&
        !document.hidden &&
        Date.now() - lastFetchedAtRef.current >= POLL_INTERVAL_MS
      ) {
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
        new CustomEvent("user-notifications-count", {
          detail: { unreadCount: unreadCountRef.current },
        })
      );
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("open-user-notifications", handleOpen);
    window.addEventListener("user-notifications-updated", handleRefresh);
    window.addEventListener("subscription-updated", handleRefresh);
    window.addEventListener("request-user-notifications-count", handleCountRequest);

    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("open-user-notifications", handleOpen);
      window.removeEventListener("user-notifications-updated", handleRefresh);
      window.removeEventListener("subscription-updated", handleRefresh);
      window.removeEventListener("request-user-notifications-count", handleCountRequest);
    };
  }, [loadNotifications, syncUnreadCount]);

  const handleMarkRead = useCallback(
    async (id: string) => {
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
        syncUnreadCount(next.filter((n) => !n.isRead).length);
        return next;
      });
      setHiddenPopupIds((prev) => new Set(prev).add(id));

      try {
        await markUserNotificationReadApi(id);
      } catch (err) {
        console.error("Failed to mark notification read:", err);
        toast.error("Failed to mark notification as read.");
      }
    },
    [syncUnreadCount]
  );

  const handleMarkAllRead = useCallback(
    async (silent = false) => {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      syncUnreadCount(0);

      try {
        await markAllUserNotificationsReadApi();
        if (!silent) {
          toast.success("All notifications marked as read.");
        }
      } catch (err) {
        console.error("Failed to mark all notifications read:", err);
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
      await clearAllUserNotificationsApi();
      setNotifications([]);
      syncUnreadCount(0);
      setHiddenPopupIds(new Set());
      toast.success("All notifications cleared.");
    } catch (err) {
      console.error("Failed to clear notifications:", err);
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
    void markAllUserNotificationsReadApi()
      .then(() => {
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        syncUnreadCount(0);
      })
      .catch((err) => {
        console.error("Failed to auto-mark notifications as read:", err);
      })
      .finally(() => {
        autoMarkingRef.current = false;
      });
  }, [isModalOpen, loading, notifications, syncUnreadCount]);

  const handleCopyCoupon = (code: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
      setCopiedCode(code);
      toast.success(`Coupon code "${code}" copied to clipboard!`);
      setTimeout(() => setCopiedCode(null), 2000);
    }
  };

  const latestUnreadPopup = useMemo(() => {
    if (isModalOpen) return null;
    const newestUnread = notifications.find((n) => !n.isRead);
    if (!newestUnread || hiddenPopupIds.has(newestUnread.id)) return null;
    return newestUnread;
  }, [notifications, hiddenPopupIds, isModalOpen]);

  // Display floating notification popup for only 3 seconds, then automatically dismiss
  useEffect(() => {
    if (!latestUnreadPopup) return;
    const popupId = latestUnreadPopup.id;
    const timer = setTimeout(() => {
      setHiddenPopupIds((prev) => {
        if (prev.has(popupId)) return prev;
        const next = new Set(prev);
        next.add(popupId);
        return next;
      });
    }, 3000);
    return () => clearTimeout(timer);
  }, [latestUnreadPopup]);

  const popupStyle = latestUnreadPopup ? getTypeStyle(latestUnreadPopup.type) : null;
  const PopupIcon = popupStyle?.icon || Bell;

  return (
    <>
      {/* Live Unread Website Notification Card (non-intrusive, dismissible) */}
      {latestUnreadPopup && popupStyle && (
        <div
          role="status"
          style={{
            position: "fixed",
            top: 20,
            right: 24,
            zIndex: 998,
            width: "min(360px, calc(100vw - 32px))",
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
                width: 32,
                height: 32,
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
                  aria-label="Dismiss notification popup"
                  onClick={() => handleMarkRead(latestUnreadPopup.id)}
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
              <p style={{ fontSize: 12, color: "#cbd5e1", margin: "4px 0 0", lineHeight: 1.45 }}>
                {latestUnreadPopup.message}
              </p>

              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                {latestUnreadPopup.type === "coupon" && latestUnreadPopup.metadata?.couponCode && (
                  <button
                    type="button"
                    onClick={() => handleCopyCoupon(latestUnreadPopup.metadata!.couponCode!)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "4px 10px",
                      borderRadius: 6,
                      background: "rgba(236, 72, 153, 0.2)",
                      border: "1px solid rgba(236, 72, 153, 0.4)",
                      color: "#f472b6",
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <Copy className="size-3" />
                    {copiedCode === latestUnreadPopup.metadata.couponCode
                      ? "Copied!"
                      : latestUnreadPopup.metadata.couponCode}
                  </button>
                )}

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
                  All ({notifications.length})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Website User Module Notification Center Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Notifications"
        subtitle="Announcements, exclusive coupon offers & system updates"
        icon={<Bell className="size-5 text-violet-400" />}
        maxWidth={560}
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/35 bg-violet-500/15 px-3 py-1.5 text-xs font-semibold text-violet-300 transition-colors hover:bg-violet-500/25 cursor-pointer"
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
        {loading ? (
          <SquareSpin size="md" text="Loading notifications..." minHeight={140} />
        ) : notifications.length === 0 ? (
          <div className="py-10 text-center">
            <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-400">
              <Bell className="size-5" />
            </div>
            <p className="text-sm font-semibold text-white">No notifications right now</p>
            <p className="mt-1 text-xs text-slate-400">
              Coupon announcements and maintenance updates will appear here.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {notifications.map((item) => {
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
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-[10px] font-bold uppercase tracking-wider"
                          style={{ color: style.color }}
                        >
                          {style.label}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>

                      <h4 className="mt-0.5 text-sm font-bold text-white">
                        {item.title}
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-slate-300">
                        {item.message}
                      </p>

                      {((item.type === "coupon" && item.metadata?.couponCode) || !item.isRead) && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          {item.type === "coupon" && item.metadata?.couponCode && (
                            <button
                              type="button"
                              onClick={() => handleCopyCoupon(item.metadata!.couponCode!)}
                              className="inline-flex items-center gap-1 rounded-md border border-pink-500/35 bg-pink-500/15 px-2.5 py-1 text-[11px] font-bold text-pink-300 hover:bg-pink-500/25 cursor-pointer"
                            >
                              <Copy className="size-3" />
                              {copiedCode === item.metadata.couponCode
                                ? "Copied!"
                                : `Copy ${item.metadata.couponCode}`}
                            </button>
                          )}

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
                      )}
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
