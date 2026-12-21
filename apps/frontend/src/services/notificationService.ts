import api from "@/lib/axios";

export interface NotificationSettingItem {
  id: string;
  _id?: string;
  notificationId?: string;
  category: "monetization" | "support" | "system" | "interview";
  title: string;
  description: string;
  enabled: boolean;
  channel: "email" | "website";
}

export async function fetchNotificationSettingsApi(): Promise<NotificationSettingItem[]> {
  const res = await api.get("/admin/notifications");
  return res.data?.data || [];
}

export async function updateNotificationSettingApi(
  id: string,
  data: Partial<NotificationSettingItem>
): Promise<NotificationSettingItem> {
  const res = await api.put(`/admin/notifications/${id}`, data);
  return res.data?.data;
}

export async function createNotificationSettingApi(
  data: Partial<NotificationSettingItem>
): Promise<NotificationSettingItem> {
  const res = await api.post("/admin/notifications", data);
  return res.data?.data;
}

export async function deleteNotificationSettingApi(id: string): Promise<boolean> {
  await api.delete(`/admin/notifications/${id}`);
  return true;
}

export async function broadcastNotificationApi(
  id: string,
  data: {
    title?: string;
    message: string;
    windowText?: string;
    expiresAt?: string | null;
  }
): Promise<{ message: string; channel?: string; deliveredCount?: number }> {
  const res = await api.post(`/admin/notifications/${id}/broadcast`, data);
  return {
    message: res.data?.message || "Notification sent successfully",
    channel: res.data?.data?.channel,
    deliveredCount: res.data?.data?.deliveredCount,
  };
}

export interface MaintenanceAlertStatus {
  active: boolean;
  ruleEnabled: boolean;
  activeCount: number;
  alert: {
    id: string;
    title: string;
    message: string;
    windowText: string;
    expiresAt: string | null;
    createdAt: string | null;
  } | null;
}

export async function fetchMaintenanceStatusApi(): Promise<MaintenanceAlertStatus> {
  const res = await api.get("/admin/notifications/maintenance");
  return (
    res.data?.data || {
      active: false,
      ruleEnabled: true,
      activeCount: 0,
      alert: null,
    }
  );
}

export async function clearMaintenanceAlertApi(): Promise<{
  clearedCount: number;
  active: boolean;
  message: string;
}> {
  const res = await api.delete("/admin/notifications/maintenance");
  return {
    clearedCount: res.data?.data?.clearedCount ?? 0,
    active: Boolean(res.data?.data?.active),
    message: res.data?.message || "Maintenance alert cleared. Users can now log in.",
  };
}

export interface UserNotificationItem {
  id: string;
  notificationId: string;
  ruleId: string;
  type: "coupon" | "maintenance" | "renewal" | "support" | "system";
  title: string;
  message: string;
  metadata?: {
    couponCode?: string;
    discountType?: string;
    discountValue?: number;
    applicablePlans?: string[];
    expiryDate?: string;
    windowText?: string;
    ticketId?: string;
    status?: string;
    [key: string]: unknown;
  };
  isRead: boolean;
  createdAt: string;
  expiresAt?: string | null;
}

export async function fetchUserNotificationsApi(): Promise<{
  notifications: UserNotificationItem[];
  unreadCount: number;
}> {
  const res = await api.get("/notifications");
  return {
    notifications: res.data?.data?.notifications || [],
    unreadCount: res.data?.data?.unreadCount || 0,
  };
}

export async function markUserNotificationReadApi(id: string): Promise<boolean> {
  await api.patch(`/notifications/${encodeURIComponent(id)}/read`);
  return true;
}

export async function markAllUserNotificationsReadApi(): Promise<boolean> {
  await api.patch("/notifications/read-all");
  return true;
}

export async function dismissUserNotificationApi(id: string): Promise<boolean> {
  await api.patch(`/notifications/${encodeURIComponent(id)}/dismiss`);
  return true;
}

export async function clearAllUserNotificationsApi(): Promise<boolean> {
  await api.delete("/notifications/clear-all");
  return true;
}

export interface AdminInboxNotificationItem {
  id: string;
  type: "account_deletion" | "support_ticket" | "account_suspended";
  referenceId: string;
  title: string;
  message: string;
  userName: string;
  userEmail: string;
  status: string;
  priority?: string;
  category?: string;
  reason?: string;
  href: string;
  isActionRequired: boolean;
  isRead: boolean;
  createdAt: string;
}

export async function fetchAdminInboxNotificationsApi(): Promise<{
  notifications: AdminInboxNotificationItem[];
  unreadCount: number;
  pendingDeletionCount: number;
  openTicketCount: number;
}> {
  const res = await api.get("/admin/notifications/inbox");
  return {
    notifications: res.data?.data?.notifications || [],
    unreadCount: res.data?.data?.unreadCount || 0,
    pendingDeletionCount: res.data?.data?.pendingDeletionCount || 0,
    openTicketCount: res.data?.data?.openTicketCount || 0,
  };
}

export async function markAdminInboxNotificationReadApi(id: string): Promise<boolean> {
  await api.patch(`/admin/notifications/inbox/${encodeURIComponent(id)}/read`);
  return true;
}

export async function markAllAdminInboxNotificationsReadApi(): Promise<boolean> {
  await api.patch("/admin/notifications/inbox/read-all");
  return true;
}

export async function clearAllAdminInboxNotificationsApi(): Promise<boolean> {
  await api.delete("/admin/notifications/inbox/clear-all");
  return true;
}
