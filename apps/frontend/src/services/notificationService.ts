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
