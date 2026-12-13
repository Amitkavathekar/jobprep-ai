import { SupportTicketModel } from "./support-ticket.model";
import { logAdminActivity } from "../activity-log/activity-log.service";
import { dispatchAdminTicketResponseAlert } from "../notification-setting/notification-dispatcher.service";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildTicketLookupFilter(id: string) {
  const orConditions: any[] = [{ supportTicketId: id }];
  if (/^[0-9a-fA-F]{24}$/.test(id)) {
    orConditions.push({ _id: id });
  }
  return { $or: orConditions };
}

function formatSupportTicket(t: any) {
  const responses = Array.isArray(t.responses) ? t.responses : [];
  const latestResponse =
    responses.length > 0 ? responses[responses.length - 1]?.message || "" : "";

  return {
    id: t.supportTicketId || (t._id ? t._id.toString() : ""),
    _id: t._id,
    supportTicketId: t.supportTicketId,
    category: t.category || "Technical Issue",
    subject: t.subject || "Support Query",
    description: t.description || "",
    priority: t.priority,
    status: t.status,
    createdAt: t.createdAt ? new Date(t.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: t.updatedAt ? new Date(t.updatedAt).toISOString() : undefined,
    user: {
      id: t.userId ? String(t.userId) : "usr-anon",
      name: t.userName || "Candidate",
      email: t.userEmail || "",
    },
    userName: t.userName || "Candidate",
    userEmail: t.userEmail || "",
    adminResponse: latestResponse,
    responses,
  };
}

let legacyTicketsCleaned = false;

export async function getSupportTicketsService() {
  // Clean up any old dummy test tickets once per server lifecycle
  if (!legacyTicketsCleaned) {
    legacyTicketsCleaned = true;
    await SupportTicketModel.deleteMany({
      supportTicketId: { $in: ["TKT-1082", "TKT-1049", "TKT-1011", "TKT-1005", "TKT-1002"] },
    }).catch(() => {});
  }

  const tickets = await SupportTicketModel.find().sort({ createdAt: -1 }).lean();

  return tickets.map(formatSupportTicket);
}

export async function getUserSupportTicketsService(userId?: any, userEmail?: any) {
  const orConditions: any[] = [];
  if (userId && String(userId).trim() && String(userId).trim() !== "usr-anon") {
    orConditions.push({ userId: String(userId).trim() });
  }
  if (userEmail && String(userEmail).trim()) {
    orConditions.push({
      userEmail: new RegExp(`^${escapeRegex(String(userEmail).trim())}$`, "i"),
    });
  }

  if (orConditions.length === 0) {
    return [];
  }

  const tickets = await SupportTicketModel.find({ $or: orConditions })
    .sort({ createdAt: -1 })
    .lean();
  return tickets.map(formatSupportTicket);
}

export async function createSupportTicketService(data: {
  category?: string;
  subject: string;
  description: string;
  priority?: "Low" | "Medium" | "High" | "Urgent" | "Critical";
  user?: any;
}) {
  let ticketId = `TKT-${Math.floor(1000 + Math.random() * 9000)}`;
  const existing = await SupportTicketModel.findOne({ supportTicketId: ticketId }).lean();
  if (existing) {
    ticketId = `TKT-${Date.now().toString().slice(-6)}`;
  }

  const newTicket = await SupportTicketModel.create({
    supportTicketId: ticketId,
    userId: data.user?.id || data.user?._id || null,
    userName: data.user?.name || data.user?.fullName || "Candidate",
    userEmail: data.user?.email ? String(data.user.email).trim() : "",
    category: data.category || "Technical Issue",
    subject: data.subject.trim(),
    description: data.description.trim(),
    priority: data.priority || "Medium",
    status: "Open",
  });

  await logAdminActivity(
    `Created support ticket ${ticketId}: "${data.subject}"`,
    `Ticket: ${ticketId}`,
    "User Action"
  );

  return formatSupportTicket(newTicket);
}

export async function updateTicketStatusService(
  id: string,
  data: {
    status?: "Open" | "In Progress" | "Resolved" | "Closed";
    priority?: "Low" | "Medium" | "High" | "Urgent" | "Critical";
    responseMessage?: string;
    responder?: string;
  }
) {
  const ticket = await SupportTicketModel.findOne(buildTicketLookupFilter(id));

  if (!ticket) {
    return null;
  }

  const previousStatus = ticket.status;
  if (data.status) ticket.status = data.status;
  if (data.priority) ticket.priority = data.priority;

  const trimmedMessage =
    typeof data.responseMessage === "string" ? data.responseMessage.trim() : "";
  let hasNewResponse = false;
  if (trimmedMessage) {
    ticket.responses = ticket.responses || [];
    const lastMessage =
      ticket.responses.length > 0
        ? String(ticket.responses[ticket.responses.length - 1]?.message || "").trim()
        : "";
    if (trimmedMessage !== lastMessage) {
      ticket.responses.push({
        responder: data.responder || "Super Admin",
        message: trimmedMessage,
        createdAt: new Date(),
      });
      hasNewResponse = true;
    }
  }

  await ticket.save({ validateModifiedOnly: true });

  await logAdminActivity(
    `Updated status of ticket ${ticket.supportTicketId} to "${ticket.status}"`,
    `Ticket: ${ticket.supportTicketId}`,
    "User Action"
  );

  const statusChanged = Boolean(data.status && data.status !== previousStatus);
  if (hasNewResponse || statusChanged) {
    try {
      await dispatchAdminTicketResponseAlert({
        ticketId: ticket.supportTicketId,
        subject: ticket.subject,
        status: ticket.status,
        responseMessage:
          trimmedMessage || `Your support ticket status has been updated to ${ticket.status}.`,
        userId: ticket.userId,
        userName: ticket.userName,
        userEmail: ticket.userEmail,
      });
    } catch (notifErr) {
      console.error("[SupportTicket] Failed to dispatch ticket response alert:", notifErr);
    }
  }

  return formatSupportTicket(ticket);
}

export async function deleteSupportTicketService(id: string) {
  const deleted = await SupportTicketModel.findOneAndDelete(buildTicketLookupFilter(id));

  return deleted;
}
