import api from "@/lib/axios";
import { AccountDeletionRequestItem, AdminUser } from "@/types";
import { fetchWithTokenCache, invalidateRequestCache } from "@/lib/requestCache";
import { logAdminActivity } from "./activityLogService";

const ADMIN_USERS_CACHE_KEY = "admin:users";
const ADMIN_DELETION_REQUESTS_CACHE_KEY = "admin:deletion-requests";

function notifyAdminUsersUpdated() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("admin-users-updated"));
  }
}

/**
 * Fetch all registered candidates directly from MongoDB via backend API
 */
export async function fetchAdminUsersApi(options?: { force?: boolean }): Promise<AdminUser[]> {
  try {
    const cached = await fetchWithTokenCache<AdminUser[]>(
      ADMIN_USERS_CACHE_KEY,
      async () => {
        try {
          const res = await api.get("/admin/users");
          if (res.data?.success && Array.isArray(res.data.data)) {
            return res.data.data;
          }
        } catch (err) {
          console.error("Failed to fetch candidates from /admin/users:", err);
          // Fallback attempt to /users/getUsers if route isn't caught
          const fallbackRes = await api.get("/users/getUsers");
          if (fallbackRes.data && Array.isArray(fallbackRes.data.data)) {
            return fallbackRes.data.data.map((u: any) => ({
              id: u._id || u.id,
              name: u.fullName || u.name || "Candidate",
              email: u.email,
              plan: u.plan || "None",
              planExpiry: u.planExpiry,
              status: u.status || "Active",
              joined: u.createdAt ? new Date(u.createdAt).toISOString().split("T")[0] : "N/A",
              spent: u.spent || "₹0",
              phone: u.phoneNo || u.phone,
              location: u.location,
              mockCount: u.mockCount || 0,
              atsCount: u.atsCount || 0,
            }));
          }
        }
        return [];
      },
      { force: options?.force, ttlMs: 15_000 }
    );
    return cached || [];
  } catch (fbErr) {
    console.error("Fallback user fetch failed:", fbErr);
  }
  return [];
}

/**
 * Fetch single candidate detail by ID from MongoDB
 */
export async function fetchAdminUserDetailApi(id: string): Promise<AdminUser | null> {
  try {
    const res = await api.get(`/admin/users/${id}`);
    if (res.data?.success && res.data.data) {
      return res.data.data;
    }
  } catch (err) {
    console.error(`Failed to fetch candidate details for ID ${id}:`, err);
  }
  return null;
}

/**
 * Suspend or reactivate candidate in MongoDB
 */
export async function suspendUserApi(id: string): Promise<AdminUser> {
  const res = await api.patch(`/admin/users/${id}/suspend`);
  if (res.data?.success && res.data.data) {
    invalidateRequestCache(ADMIN_USERS_CACHE_KEY);
    notifyAdminUsersUpdated();
    return res.data.data;
  }
  throw new Error(res.data?.message || "Failed to update account status");
}

/**
 * Update candidate membership subscription plan in MongoDB
 */
export async function changeUserPlanApi(id: string, newPlan: string): Promise<AdminUser> {
  const res = await api.patch(`/admin/users/${id}/plan`, { plan: newPlan });
  if (res.data?.success && res.data.data) {
    invalidateRequestCache(ADMIN_USERS_CACHE_KEY);
    notifyAdminUsersUpdated();
    return res.data.data;
  }
  throw new Error(res.data?.message || "Failed to update subscription plan");
}

/**
 * Issue refund to candidate through payment gateway / transaction record
 */
export async function issueUserRefundApi(
  id: string,
  amount: string
): Promise<{ success: boolean; message: string }> {
  const res = await api.post(`/admin/users/${id}/refund`, { amount });
  if (res.data?.success) {
    invalidateRequestCache(ADMIN_USERS_CACHE_KEY);
    notifyAdminUsersUpdated();
    return res.data;
  }
  throw new Error(res.data?.message || "Failed to issue refund");
}

/**
 * Reset password and send verification OTP / link to candidate
 */
export async function resetUserPasswordApi(
  id: string
): Promise<{ success: boolean; message: string }> {
  const res = await api.post(`/admin/users/${id}/reset-password`);
  if (res.data?.success) {
    return res.data;
  }
  throw new Error(res.data?.message || "Failed to initiate password reset");
}

/**
 * Fetch all account deletion requests for Admin approval queue
 */
export async function fetchDeletionRequestsApi(options?: { force?: boolean }): Promise<{
  requests: AccountDeletionRequestItem[];
  pendingCount: number;
}> {
  try {
    const cached = await fetchWithTokenCache<{
      requests: AccountDeletionRequestItem[];
      pendingCount: number;
    }>(
      ADMIN_DELETION_REQUESTS_CACHE_KEY,
      async () => {
        const res = await api.get("/admin/users/deletion-requests");
        if (res.data?.success && res.data.data) {
          return {
            requests: res.data.data.requests || [],
            pendingCount: res.data.data.pendingCount || 0,
          };
        }
        return { requests: [], pendingCount: 0 };
      },
      { force: options?.force, ttlMs: 15_000 }
    );
    return cached || { requests: [], pendingCount: 0 };
  } catch (err) {
    console.error("Failed to fetch account deletion requests:", err);
  }
  return { requests: [], pendingCount: 0 };
}

/**
 * Confirm soft deletion + 5-year retention + user confirmation email
 */
export async function confirmDeletionRequestApi(
  requestId: string,
  adminNote = ""
): Promise<{
  success: boolean;
  message: string;
  data?: { request: AccountDeletionRequestItem; confirmationEmailSent: boolean };
}> {
  const res = await api.patch(`/admin/users/deletion-requests/${encodeURIComponent(requestId)}/confirm`, {
    adminNote,
  });
  invalidateRequestCache(ADMIN_DELETION_REQUESTS_CACHE_KEY);
  invalidateRequestCache(ADMIN_USERS_CACHE_KEY);
  notifyAdminUsersUpdated();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("admin-deletion-requests-updated"));
  }
  return res.data;
}

/**
 * Reject account deletion request (keeps account active & notifies user)
 */
export async function rejectDeletionRequestApi(
  requestId: string,
  adminNote = ""
): Promise<{
  success: boolean;
  message: string;
  data?: { request: AccountDeletionRequestItem };
}> {
  const res = await api.patch(`/admin/users/deletion-requests/${encodeURIComponent(requestId)}/reject`, {
    adminNote,
  });
  invalidateRequestCache(ADMIN_DELETION_REQUESTS_CACHE_KEY);
  invalidateRequestCache(ADMIN_USERS_CACHE_KEY);
  notifyAdminUsersUpdated();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("admin-deletion-requests-updated"));
  }
  return res.data;
}
