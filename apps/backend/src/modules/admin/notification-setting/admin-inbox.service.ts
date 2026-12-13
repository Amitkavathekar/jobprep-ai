import { AccountDeletionRequestModel } from "../../user/users/account-deletion-request.model";
import { SupportTicketModel } from "../support-ticket/support-ticket.model";
import { AdminNotificationReadModel } from "./admin-inbox.model";

export interface AdminInboxNotificationItem {
  id: string;
  type: "account_deletion" | "support_ticket";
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
  const [deletionRequests, supportTickets, readRecords] = await Promise.all([
    AccountDeletionRequestModel.find()
      .sort({ requestedAt: -1, createdAt: -1 })
      .limit(50)
      .lean(),
    SupportTicketModel.find()
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
    AdminNotificationReadModel.find().select("notificationKey").lean(),
  ]);

  const readKeySet = new Set(readRecords.map((r: any) => String(r.notificationKey)));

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

  const notifications = [...deletionItems, ...ticketItems].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const pendingDeletionCount = deletionItems.filter((n) => n.isActionRequired).length;
  const openTicketCount = ticketItems.filter((n) => n.isActionRequired).length;

  return {
    notifications,
    unreadCount,
    pendingDeletionCount,
    openTicketCount,
  };
}

export async function markAdminInboxNotificationReadService(notificationKey: string) {
  if (!notificationKey) return;
  await AdminNotificationReadModel.updateOne(
    { notificationKey },
    { $set: { readAt: new Date() }, $setOnInsert: { notificationKey } },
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
        update: { $set: { readAt: now }, $setOnInsert: { notificationKey: key } },
        upsert: true,
      },
    }))
  );
}
