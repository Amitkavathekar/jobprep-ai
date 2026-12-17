import { AccountDeletionRequestModel } from "../../user/users/account-deletion-request.model";
import { UserModel } from "../../user/users/user.model";
import { SupportTicketModel } from "../support-ticket/support-ticket.model";
import { AdminNotificationReadModel } from "./admin-inbox.model";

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

export async function getAdminInboxNotificationsService() {
  const [deletionRequests, supportTickets, suspendedUsers, readRecords] = await Promise.all([
    AccountDeletionRequestModel.find()
      .sort({ requestedAt: -1, createdAt: -1 })
      .limit(50)
      .lean(),
    SupportTicketModel.find()
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
    UserModel.find({ status: "Suspended", isDeleted: { $ne: true } })
      .select("fullName name email suspensionReason suspendedUntil autoSuspendedAt updatedAt")
      .sort({ autoSuspendedAt: -1, updatedAt: -1 })
      .limit(50)
      .lean(),
    AdminNotificationReadModel.find().select("notificationKey dismissed").lean(),
  ]);

  const readKeySet = new Set(readRecords.map((r: any) => String(r.notificationKey)));
  const dismissedKeySet = new Set(
    readRecords
      .filter((r: any) => Boolean(r.dismissed))
      .map((r: any) => String(r.notificationKey))
  );

  const deletionItems: AdminInboxNotificationItem[] = deletionRequests.map((req: any) => {
    const id = `del:${req.requestId}`;
    const isPending = req.status === "Pending";
    const isRead = !isPending || readKeySet.has(id);
    const createdAt = req.requestedAt || req.createdAt || new Date();

    return {
      id,
      type: "account_deletion",
      referenceId: req.requestId,
      title: isPending
        ? `Account Deletion Request (${req.requestId})`
        : `Account Deletion ${req.status} (${req.requestId})`,
      message: req.reason
        ? `${req.userName || "Candidate"} (${req.userEmail}) requested account deletion: "${req.reason}"`
        : `${req.userName || "Candidate"} (${req.userEmail}) requested account deletion.`,
      userName: req.userName || "Candidate",
      userEmail: req.userEmail || "",
      status: req.status || "Pending",
      reason: req.reason || "",
      href: "/users?tab=deletion-requests",
      isActionRequired: isPending,
      isRead,
      createdAt: new Date(createdAt).toISOString(),
    };
  });

  const ticketItems: AdminInboxNotificationItem[] = supportTickets.map((t: any) => {
    const refId = t.supportTicketId || (t._id ? String(t._id) : "");
    const id = `tkt:${refId}`;
    const isOpen = t.status === "Open" || t.status === "In Progress";
    const isRead = !isOpen || readKeySet.has(id);
    const createdAt = t.createdAt || new Date();

    return {
      id,
      type: "support_ticket",
      referenceId: refId,
      title: `User Query: ${t.subject || "Support Request"} (${refId})`,
      message: t.description
        ? `${t.userName || "Candidate"} (${t.userEmail || "No email"}) raised a ${t.category || "support"} query: ${t.description}`
        : `${t.userName || "Candidate"} raised a ${t.category || "support"} query.`,
      userName: t.userName || "Candidate",
      userEmail: t.userEmail || "",
      status: t.status || "Open",
      priority: t.priority || "Medium",
      category: t.category || "Technical Issue",
      href: "/support-tickets",
      isActionRequired: isOpen,
      isRead,
      createdAt: new Date(createdAt).toISOString(),
    };
  });

  const suspendedItems: AdminInboxNotificationItem[] = suspendedUsers.map((u: any) => {
    const suspendedAt = u.autoSuspendedAt || u.updatedAt || new Date();
    const ts = new Date(suspendedAt).getTime() || 0;
    const userIdStr = String(u._id);
    const id = `susp:${userIdStr}:${ts}`;
    const isRead = readKeySet.has(id);
    const userName = u.fullName || u.name || "Candidate";
    const userEmail = u.email || "";
    const reasonText = String(u.suspensionReason || "").trim();
    const unlockText = u.suspendedUntil
      ? ` Unlocks at ${new Date(u.suspendedUntil).toLocaleString()}.`
      : "";
    const isAuto = Boolean(u.autoSuspendedAt);

    return {
      id,
      type: "account_suspended",
      referenceId: userIdStr,
      title: isAuto
        ? `Account Auto-Suspended: ${userName}`
        : `Account Suspended: ${userName}`,
      message: reasonText
        ? `${userName} (${userEmail}) was suspended due to ${reasonText}.${unlockText}`
        : `${userName} (${userEmail}) account has been suspended.${unlockText}`,
      userName,
      userEmail,
      status: "Suspended",
      priority: "High",
      reason: reasonText,
      href: "/users?status=Suspended",
      isActionRequired: true,
      isRead,
      createdAt: new Date(suspendedAt).toISOString(),
    };
  });

  const notifications = [...deletionItems, ...ticketItems, ...suspendedItems]
    .filter((item) => !dismissedKeySet.has(item.id))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const pendingDeletionCount = notifications.filter(
    (n) => n.type === "account_deletion" && n.isActionRequired
  ).length;
  const openTicketCount = notifications.filter(
    (n) => n.type === "support_ticket" && n.isActionRequired
  ).length;
  const suspendedCount = notifications.filter(
    (n) => n.type === "account_suspended"
  ).length;

  return {
    notifications,
    unreadCount,
    pendingDeletionCount,
    openTicketCount,
    suspendedCount,
  };
}

export async function markAdminInboxNotificationReadService(notificationKey: string) {
  if (!notificationKey) return;
  await AdminNotificationReadModel.updateOne(
    { notificationKey },
    { $set: { readAt: new Date() }, $setOnInsert: { notificationKey, dismissed: false } },
    { upsert: true }
  );
}

export async function markAllAdminInboxNotificationsReadService() {
  const { notifications } = await getAdminInboxNotificationsService();
  const unreadKeys = notifications.filter((n) => !n.isRead).map((n) => n.id);
  if (unreadKeys.length === 0) return;

  const now = new Date();
  await AdminNotificationReadModel.bulkWrite(
    unreadKeys.map((key) => ({
      updateOne: {
        filter: { notificationKey: key },
        update: {
          $set: { readAt: now },
          $setOnInsert: { notificationKey: key, dismissed: false },
        },
        upsert: true,
      },
    }))
  );
}

export async function clearAllAdminInboxNotificationsService() {
  const { notifications } = await getAdminInboxNotificationsService();
  const keys = notifications.map((n) => n.id);
  if (keys.length === 0) return;

  const now = new Date();
  await AdminNotificationReadModel.bulkWrite(
    keys.map((key) => ({
      updateOne: {
        filter: { notificationKey: key },
        update: {
          $set: { readAt: now, dismissed: true, dismissedAt: now },
          $setOnInsert: { notificationKey: key },
        },
        upsert: true,
      },
    }))
  );
}
