"use client";

import React, { useState, useEffect } from "react";
import { Modal, LoadingSpinner } from "@/components/common";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  fetchNotificationSettingsApi,
  updateNotificationSettingApi,
  createNotificationSettingApi,
  broadcastNotificationApi,
  NotificationSettingItem,
} from "@/services/notificationService";

export default function NotificationSettingsScreen() {
  const [settings, setSettings] = useState<NotificationSettingItem[]>([]);
  const [activeTab, setActiveTab] = useState<
    "all" | "monetization" | "support" | "system"
  >("all");
  const [loading, setLoading] = useState(true);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // New setting modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newCategory, setNewCategory] = useState<
    "monetization" | "support" | "system" | "interview"
  >("system");
  const [newChannel, setNewChannel] = useState<"email" | "website">("email");

  // Broadcast alert modal state (for System Maintenance Window Alert)
  const [broadcastTarget, setBroadcastTarget] = useState<NotificationSettingItem | null>(null);
  const [broadcastTitle, setBroadcastTitle] = useState("");
  const [broadcastWindow, setBroadcastWindow] = useState("");
  const [broadcastMessage, setBroadcastMessage] = useState("");
  const [broadcastExpiresAt, setBroadcastExpiresAt] = useState("");
  const [isBroadcasting, setIsBroadcasting] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  // Load from database on mount
  useEffect(() => {
    let mounted = true;
    async function loadData() {
      try {
        setLoading(true);
        const data = await fetchNotificationSettingsApi();
        if (mounted) {
          setSettings(data);
        }
      } catch (err) {
        console.error("Error loading notification settings from database:", err);
      } finally {
        if (mounted) setLoading(false);
      }
    }
    loadData();
    return () => {
      mounted = false;
    };
  }, []);

  const handleToggleSetting = async (item: NotificationSettingItem) => {
    const targetId = item.id || item._id || item.notificationId || "";
    const newStatus = !item.enabled;

    // Optimistic UI update
    setSettings((prev) =>
      prev.map((s) =>
        (s.id === targetId || s._id === targetId || s.notificationId === targetId)
          ? { ...s, enabled: newStatus }
          : s
      )
    );

    try {
      await updateNotificationSettingApi(targetId, { enabled: newStatus });
      showToast(`Notification setting updated in database!`);
    } catch (err) {
      console.error("Failed to update notification setting in database:", err);
      showToast("Error updating notification setting");
    }
  };

  const handleCreateSetting = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await createNotificationSettingApi({
        title: newTitle,
        description: newDesc,
        category: newCategory,
        channel: newChannel,
        enabled: true,
      });

      setSettings((prev) => [...prev, created]);
      setIsModalOpen(false);
      setNewTitle("");
      setNewDesc("");
      showToast("New notification rule saved to database!");
    } catch (err) {
      console.error("Failed to create notification setting:", err);
      showToast("Error saving notification rule");
    }
  };

  const handleOpenBroadcast = (item: NotificationSettingItem) => {
    setBroadcastTarget(item);
    setBroadcastTitle(item.title);
    setBroadcastWindow("");
    setBroadcastMessage("");
    setBroadcastExpiresAt("");
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTarget || !broadcastMessage.trim()) return;

    const targetId =
      broadcastTarget.id || broadcastTarget._id || broadcastTarget.notificationId || "";

    try {
      setIsBroadcasting(true);
      const res = await broadcastNotificationApi(targetId, {
        title: broadcastTitle.trim() || broadcastTarget.title,
        message: broadcastMessage.trim(),
        windowText: broadcastWindow.trim() || undefined,
        expiresAt: broadcastExpiresAt ? new Date(broadcastExpiresAt).toISOString() : null,
      });
      setBroadcastTarget(null);
      showToast(res.message);
    } catch (err: unknown) {
      console.error("Failed to broadcast notification:", err);
      const axiosMsg =
        typeof err === "object" &&
        err !== null &&
        "response" in err &&
        typeof (err as { response?: { data?: { message?: string } } }).response?.data?.message ===
          "string"
          ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
          : undefined;
      showToast(axiosMsg || "Error sending notification");
    } finally {
      setIsBroadcasting(false);
    }
  };

  const filteredSettings =
    activeTab === "all"
      ? settings
      : settings.filter((s) => s.category === activeTab);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20, padding: "24px 32px" }}>
      {/* Toast Notification */}
      {toastMsg && (
        <div
          style={{
            position: "fixed",
            top: 20,
            right: 20,
            zIndex: 1100,
            background: "rgba(16, 185, 129, 0.9)",
            border: "1px solid #10b981",
            color: "white",
            padding: "10px 16px",
            borderRadius: 10,
            fontSize: 12,
            fontWeight: 700,
            backdropFilter: "blur(12px)",
            boxShadow: "0 8px 24px rgba(0,0,0,0.6)",
          }}
        >
          ✓ {toastMsg}
        </div>
      )}

      {/* Screen Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "white" }}>
            🔔 Notifications Settings
          </h3>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "#94a3b8" }}>
            Automated notifications, alerts and triggers configured and persisted in MongoDB database.
          </p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          style={{
            background: "linear-gradient(135deg, #ec4899, #7c3aed)",
            color: "white",
            border: "none",
            borderRadius: 10,
            padding: "8px 16px",
            fontSize: 12,
            fontWeight: 700,
            cursor: "pointer",
            boxShadow: "0 4px 14px rgba(236,72,153,0.3)",
          }}
        >
          + Add Notification Rule
        </button>
      </div>

      {/* CATEGORY FILTER TABS */}
      <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
        {[
          { id: "all", label: "All Notifications", icon: "⚡" },
          { id: "monetization", label: "Subscription & Billing", icon: "💳" },
          { id: "support", label: "Support Tickets", icon: "🎧" },
          { id: "system", label: "System & Security", icon: "🛡" },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              style={{
                padding: "8px 14px",
                borderRadius: 8,
                fontSize: 12,
                fontWeight: isActive ? 700 : 500,
                background: isActive
                  ? "rgba(236, 72, 153, 0.2)"
                  : "rgba(255,255,255,0.04)",
                border: isActive
                  ? "1px solid #ec4899"
                  : "1px solid rgba(255,255,255,0.08)",
                color: isActive ? "#f472b6" : "#cbd5e1",
                cursor: "pointer",
                whiteSpace: "nowrap",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {loading && (
        <LoadingSpinner
          text="Loading notification settings from database..."
          minHeight={160}
        />
      )}

      {/* NOTIFICATION RULES LIST */}
      {!loading && (
        <div className="glass-card" style={{ padding: 22 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {filteredSettings.map((item) => {
              const targetId = item.id || item._id || item.notificationId || "";
              return (
                <div
                  key={targetId}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: 14,
                    borderRadius: 10,
                    background: item.enabled
                      ? "rgba(255,255,255,0.03)"
                      : "rgba(255,255,255,0.01)",
                    border: item.enabled
                      ? "1px solid rgba(255,255,255,0.08)"
                      : "1px solid rgba(255,255,255,0.04)",
                    opacity: item.enabled ? 1 : 0.6,
                    gap: 16,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 12,
                      flex: 1,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={item.enabled}
                      onChange={() => handleToggleSetting(item)}
                      style={{
                        marginTop: 4,
                        width: 16,
                        height: 16,
                        accentColor: "#ec4899",
                        cursor: "pointer",
                      }}
                    />
                    <div>
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 700,
                          color: "white",
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span>{item.title}</span>
                        <span
                          style={{
                            fontSize: 10,
                            fontFamily: "JetBrains Mono",
                            padding: "2px 6px",
                            borderRadius: 4,
                            textTransform: "uppercase",
                            fontWeight: 700,
                            background:
                              item.category === "monetization"
                                ? "rgba(234, 179, 8, 0.15)"
                                : item.category === "support"
                                ? "rgba(6, 182, 212, 0.15)"
                                : "rgba(168, 85, 247, 0.15)",
                            color:
                              item.category === "monetization"
                                ? "#fde047"
                                : item.category === "support"
                                ? "#67e8f9"
                                : "#c084fc",
                          }}
                        >
                          {item.category}
                        </span>
                      </div>
                      <p
                        style={{
                          margin: "4px 0 0",
                          fontSize: 12,
                          color: "#94a3b8",
                          lineHeight: 1.4,
                        }}
                      >
                        {item.description}
                      </p>
                    </div>
                  </div>

                  {/* Delivery Channel Selector */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      flexShrink: 0,
                    }}
                  >
                    {item.notificationId === "notif-sys-1" && (
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <span className="inline-flex">
                              <button
                                type="button"
                                disabled={!item.enabled}
                                onClick={() => handleOpenBroadcast(item)}
                                style={{
                                  background: "rgba(124, 58, 237, 0.18)",
                                  border: "1px solid rgba(124, 58, 237, 0.4)",
                                  color: "#c4b5fd",
                                  padding: "4px 10px",
                                  borderRadius: 6,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: item.enabled ? "pointer" : "not-allowed",
                                  opacity: item.enabled ? 1 : 0.45,
                                }}
                              >
                                Broadcast
                              </button>
                            </span>
                          }
                        />
                        <TooltipContent side="top" sideOffset={6}>
                          {item.enabled
                            ? "Send System Maintenance Window Alert"
                            : "Enable this rule first to send alert"}
                        </TooltipContent>
                      </Tooltip>
                    )}
                    <span style={{ fontSize: 11, color: "#64748b" }}>Channel:</span>
                    <span
                      style={{
                        background: "#0d0d2b",
                        border: "1px solid rgba(255,255,255,0.15)",
                        color: "white",
                        padding: "4px 10px",
                        borderRadius: 6,
                        fontSize: 11,
                        fontWeight: 700,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {item.channel === "email"
                        ? "📧 Email"
                        : "🌐 Website User Module Notification"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Add Notification Rule Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Create Notification Rule"
        maxWidth={480}
      >
        <form onSubmit={handleCreateSetting} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
              Title:
            </label>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g. Plan Expiration Reminder"
              className="glass-input"
              style={{ width: "100%", marginTop: 4, padding: "8px 12px", fontSize: 13 }}
            />
          </div>

          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
              Description:
            </label>
            <textarea
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Details of the trigger..."
              className="glass-input"
              style={{ width: "100%", marginTop: 4, padding: "8px 12px", fontSize: 13, height: 70 }}
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
                Category:
              </label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as any)}
                style={{
                  width: "100%",
                  marginTop: 4,
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  color: "white",
                  padding: "8px 12px",
                  borderRadius: 8,
                  fontSize: 13,
                }}
              >
                <option value="system">System & Security</option>
                <option value="monetization">Subscription & Billing</option>
                <option value="support">Support Tickets</option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
                Channel:
              </label>
              <select
                value={newChannel}
                onChange={(e) => setNewChannel(e.target.value as any)}
                style={{
                  width: "100%",
                  marginTop: 4,
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  color: "white",
                  padding: "8px 12px",
                  borderRadius: 8,
                  fontSize: 13,
                }}
              >
                <option value="email">Email</option>
                <option value="website">Website User Module Notification</option>
              </select>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 14 }}>
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="btn-ghost"
              style={{ padding: "8px 16px", fontSize: 12, borderRadius: 8 }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              style={{
                padding: "8px 18px",
                fontSize: 12,
                borderRadius: 8,
                background: "linear-gradient(135deg, #ec4899, #7c3aed)",
              }}
            >
              Save to Database
            </button>
          </div>
        </form>
      </Modal>

      {/* Broadcast Maintenance Alert Modal */}
      <Modal
        isOpen={Boolean(broadcastTarget)}
        onClose={() => {
          if (!isBroadcasting) setBroadcastTarget(null);
        }}
        title={broadcastTarget ? `Broadcast: ${broadcastTarget.title}` : "Broadcast Notification"}
        subtitle={
          broadcastTarget?.channel === "email"
            ? "Delivery Channel: 📧 Email (Nodemailer)"
            : "Delivery Channel: 🌐 Website User Module Notification"
        }
        maxWidth={480}
      >
        <form onSubmit={handleSendBroadcast} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
              Alert Title:
            </label>
            <input
              type="text"
              required
              value={broadcastTitle}
              onChange={(e) => setBroadcastTitle(e.target.value)}
              placeholder="System Maintenance Window Alert"
              className="glass-input"
              style={{ width: "100%", marginTop: 4, padding: "8px 12px", fontSize: 13 }}
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
                Maintenance Window:
              </label>
              <input
                type="text"
                value={broadcastWindow}
                onChange={(e) => setBroadcastWindow(e.target.value)}
                placeholder="e.g. Sun 02:00 - 04:00 IST"
                className="glass-input"
                style={{ width: "100%", marginTop: 4, padding: "8px 12px", fontSize: 13 }}
              />
            </div>

            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
                Visible Until (Optional):
              </label>
              <input
                type="datetime-local"
                value={broadcastExpiresAt}
                onChange={(e) => setBroadcastExpiresAt(e.target.value)}
                className="glass-input"
                style={{ width: "100%", marginTop: 4, padding: "8px 12px", fontSize: 13 }}
              />
            </div>
          </div>

          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
              Message for Candidates:
            </label>
            <textarea
              required
              value={broadcastMessage}
              onChange={(e) => setBroadcastMessage(e.target.value)}
              placeholder="Enter details of the planned maintenance window..."
              className="glass-input"
              style={{ width: "100%", marginTop: 4, padding: "8px 12px", fontSize: 13, height: 84 }}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 10 }}>
            <button
              type="button"
              disabled={isBroadcasting}
              onClick={() => setBroadcastTarget(null)}
              className="btn-ghost"
              style={{ padding: "8px 16px", fontSize: 12, borderRadius: 8 }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBroadcasting}
              className="btn-primary"
              style={{
                padding: "8px 18px",
                fontSize: 12,
                borderRadius: 8,
                background: "linear-gradient(135deg, #ec4899, #7c3aed)",
                opacity: isBroadcasting ? 0.65 : 1,
                cursor: isBroadcasting ? "not-allowed" : "pointer",
              }}
            >
              {isBroadcasting ? "Sending..." : "Send Alert"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
