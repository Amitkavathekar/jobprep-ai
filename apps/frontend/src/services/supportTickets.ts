import api from "@/lib/axios";
import { SupportTicket } from "@/types";

const LEGACY_STORAGE_KEY = "jobprep_support_tickets";

// IDs of dummy mock tickets to eliminate completely
const DUMMY_IDS = new Set(["TKT-1082", "TKT-1049", "TKT-1011", "TKT-1005", "TKT-1002"]);

// In-memory cache only (NO localStorage)
let memoryTicketsCache: SupportTicket[] = [];
let isSyncing = false;

// Clean up any legacy localStorage entry so support tickets are never stored in localStorage
if (typeof window !== "undefined") {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {}
}

function normalizeTicket(t: any): SupportTicket {
  const responses = Array.isArray(t.responses) ? t.responses : [];
  const latestResponse =
    t.adminResponse ||
    (responses.length > 0 ? responses[responses.length - 1]?.message : "");

  return {
    id: t.id || t.supportTicketId || (t._id ? String(t._id) : ""),
    supportTicketId: t.supportTicketId,
    category: t.category || "Technical Issue",
    subject: t.subject || "Support Query",
    description: t.description || "",
    priority: t.priority || "Medium",
    status: t.status || "Open",
    createdAt: t.createdAt || new Date().toISOString(),
    userName: t.userName || t.user?.name || "Candidate",
    userEmail: t.userEmail || t.user?.email || "",
    adminResponse: latestResponse || "",
    user: t.user || {
      id: t.userId ? String(t.userId) : "usr-anon",
      name: t.userName || "Candidate",
      email: t.userEmail || "",
    },
    responses,
  };
}

function dispatchTicketsUpdated(updatedTicket?: SupportTicket): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<SupportTicket | undefined>("support_tickets_updated", {
        detail: updatedTicket,
      })
    );
  }
}

export async function fetchSupportTicketsApi(): Promise<SupportTicket[]> {
  const res = await api.get("/admin/support-tickets", {
    params: { _t: Date.now() },
    headers: { "Cache-Control": "no-cache" },
  });
  if (res.data?.success && Array.isArray(res.data.data)) {
    const clean = res.data.data
      .filter((t: any) => !DUMMY_IDS.has(t.id || t.supportTicketId))
      .map(normalizeTicket);
    memoryTicketsCache = clean;
    return clean;
  }
  return memoryTicketsCache;
}

export async function fetchMySupportTicketsApi(
  userEmail?: string,
  userId?: string
): Promise<SupportTicket[]> {
  const params = new URLSearchParams();
  if (userEmail && userEmail.trim()) {
    params.set("userEmail", userEmail.trim());
  }
  if (userId && userId.trim() && userId.trim() !== "usr-anon") {
    params.set("userId", userId.trim());
  }
  params.set("_t", String(Date.now()));

  const queryString = params.toString();
  const res = await api.get(`/support-tickets/my${queryString ? `?${queryString}` : ""}`, {
    headers: { "Cache-Control": "no-cache" },
  });
  if (res.data?.success && Array.isArray(res.data.data)) {
    return res.data.data.map(normalizeTicket);
  }
  return [];
}

export async function createNewTicketApi(
  user: { id?: string; name?: string; email?: string },
  data: {
    category: string;
    subject: string;
    description: string;
    priority?: string;
  }
): Promise<SupportTicket> {
  const payload = {
    user: {
      id: user.id || "usr-anon",
      name: user.name || "Candidate",
      email: user.email || "",
    },
    category: data.category,
    subject: data.subject,
    description: data.description,
    priority: data.priority || "Medium",
  };

  const res = await api.post("/support-tickets", payload);
  if (!res.data?.success || !res.data.data) {
    throw new Error(res.data?.message || "Failed to create support ticket");
  }

  const created = normalizeTicket(res.data.data);
  memoryTicketsCache = [created, ...memoryTicketsCache.filter((t) => t.id !== created.id)];
  dispatchTicketsUpdated();
  return created;
}

export async function updateTicketStatusApi(
  ticketId: string,
  newStatus: string,
  adminResponse?: string
): Promise<SupportTicket> {
  const res = await api.put(`/admin/support-tickets/${encodeURIComponent(ticketId)}`, {
    status: newStatus,
    responseMessage: adminResponse,
    responder: "Super Admin",
  });

  if (!res.data?.success || !res.data.data) {
    throw new Error(res.data?.message || "Failed to update support ticket");
  }

  const updated = normalizeTicket(res.data.data);
  memoryTicketsCache = memoryTicketsCache.map((t) =>
    t.id === ticketId || t.supportTicketId === ticketId || t.id === updated.id ? updated : t
  );

  dispatchTicketsUpdated(updated);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("admin_activity_logged"));
  }

  return updated;
}

export async function deleteSupportTicketApi(ticketId: string): Promise<boolean> {
  const res = await api.delete(`/admin/support-tickets/${encodeURIComponent(ticketId)}`);
  if (res.data?.success) {
    memoryTicketsCache = memoryTicketsCache.filter(
      (t) => t.id !== ticketId && t.supportTicketId !== ticketId
    );
    dispatchTicketsUpdated();
    return true;
  }
  return false;
}

// Deprecated synchronous helpers retained without localStorage for backward compatibility
export function getStoredTickets(): SupportTicket[] {
  return memoryTicketsCache;
}

export async function triggerDatabaseSync(): Promise<SupportTicket[]> {
  if (isSyncing) return memoryTicketsCache;
  isSyncing = true;

  try {
    const apiTickets = await fetchSupportTicketsApi();
    dispatchTicketsUpdated();
    return apiTickets;
  } catch (err) {
    console.warn("Ticket sync error:", err);
    return memoryTicketsCache;
  } finally {
    isSyncing = false;
  }
}

export function updateTicketStatus(
  ticketId: string,
  newStatus: string,
  adminResponse?: string
): void {
  updateTicketStatusApi(ticketId, newStatus, adminResponse).catch((err: any) => {
    console.error("Failed to update ticket status in database:", err);
  });
}

export function createNewTicket(
  user: { id: string; name: string; email: string },
  data: {
    category: string;
    subject: string;
    description: string;
    priority: string;
  }
): void {
  createNewTicketApi(user, data).catch((err) => {
    console.error("Failed to save ticket to database:", err);
  });
}
