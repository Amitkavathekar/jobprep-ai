import api, { REQUEST_CACHE_KEYS } from "@/lib/axios";
import {
  fetchWithTokenCache,
  getCachedRequestValue,
  invalidateRequestCache,
  setCachedRequestValue,
} from "@/lib/requestCache";
import type { AccountDeletionRequestItem, UserProfile } from "@/types";

export type { UserProfile };

const USER_CACHE_TTL_MS = 20_000;

/**
 * Extracts only non-profile session/auth metadata for localStorage so auth,
 * role routing, and subscription checks work without storing profile data locally.
 */
export function buildSessionUserStub(user: Record<string, any>) {
  const id = user._id || user.id;
  return {
    id,
    _id: id,
    email: user.email || "",
    role: user.role || "user",
    fullName: user.fullName || user.full_name || "",
    profile_completed: Boolean(user.profile_completed),
    hasActiveSubscription: Boolean(user.hasActiveSubscription || user.isSubscribed),
    isSubscribed: Boolean(user.isSubscribed || user.hasActiveSubscription),
    plan: user.plan || "Free",
    planId: user.planId || undefined,
    planExpiry: user.planExpiry || undefined,
    status: user.status || "Active",
    deletionStatus: user.deletionStatus || "None",
  };
}

function syncSessionCookies(user: Record<string, any>) {
  if (typeof document === "undefined") return;
  try {
    const role = user.role === "admin" ? "admin" : "user";
    document.cookie = `user_role=${encodeURIComponent(role)}; path=/; SameSite=Lax`;
  } catch {}
}

function notifyUserProfileUpdated() {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event("user-profile-updated"));
  } catch {}
}

export async function fetchCurrentUserApi(options?: {
  force?: boolean;
}): Promise<UserProfile | null> {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  if (!token) return null;

  try {
    const user = await fetchWithTokenCache<UserProfile | null>(
      REQUEST_CACHE_KEYS.USER_ME,
      async () => {
        const res = await api.get("/users/me");
        if (!res.data?.success || !res.data.data) {
          throw new Error("Invalid user response");
        }
        const liveUser: UserProfile = {
          ...res.data.data,
          id: res.data.data._id || res.data.data.id,
        };
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem(
              "user",
              JSON.stringify(buildSessionUserStub(liveUser as Record<string, any>))
            );
            syncSessionCookies(liveUser as Record<string, any>);
          } catch {}
          notifyUserProfileUpdated();
        }
        return liveUser;
      },
      { force: options?.force, ttlMs: USER_CACHE_TTL_MS }
    );
    return user;
  } catch (err) {
    console.warn("Could not fetch user profile from database:", err);
    return getCachedRequestValue<UserProfile>(REQUEST_CACHE_KEYS.USER_ME);
  }
}

export async function updateUserProfileApi(data: Record<string, any>): Promise<any> {
  try {
    const res = await api.put("/users/profile", data);
    if (res.data?.success && res.data.data) {
      const updated = {
        ...res.data.data,
        id: res.data.data._id || res.data.data.id,
      };
      setCachedRequestValue(REQUEST_CACHE_KEYS.USER_ME, updated);
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(
            "user",
            JSON.stringify(buildSessionUserStub(updated as Record<string, any>))
          );
          syncSessionCookies(updated as Record<string, any>);
        } catch {}
        notifyUserProfileUpdated();
      }
      return updated;
    }
    return res.data;
  } catch (err) {
    console.error("Error updating user profile in database:", err);
    throw err;
  }
}

export async function changeUserPasswordApi(payload: {
  currentPassword?: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ success: boolean; message: string; data?: { hasPassword?: boolean } }> {
  const res = await api.put("/users/change-password", payload);
  const cachedUser = getCachedRequestValue<UserProfile>(REQUEST_CACHE_KEYS.USER_ME);
  if (res.data?.success && cachedUser) {
    setCachedRequestValue(REQUEST_CACHE_KEYS.USER_ME, { ...cachedUser, hasPassword: true });
    notifyUserProfileUpdated();
  }
  return res.data;
}

export async function toggleAccountStatusApi(
  action?: "deactivate" | "reactivate"
): Promise<{
  success: boolean;
  message: string;
  data: {
    status: string;
    deactivatedAt?: string;
    reactivatedAt?: string;
    message: string;
  };
}> {
  const res = await api.post("/users/account/toggle-status", action ? { action } : {});
  if (res.data?.success && res.data.data) {
    const newStatus = res.data.data.status;
    const cachedUser = getCachedRequestValue<UserProfile>(REQUEST_CACHE_KEYS.USER_ME);
    if (cachedUser) {
      setCachedRequestValue(REQUEST_CACHE_KEYS.USER_ME, { ...cachedUser, status: newStatus });
    }
    if (typeof window !== "undefined") {
      try {
        const storedRaw = localStorage.getItem("user");
        if (storedRaw) {
          const parsed = JSON.parse(storedRaw);
          localStorage.setItem(
            "user",
            JSON.stringify({ ...parsed, status: newStatus })
          );
        }
      } catch {}
      notifyUserProfileUpdated();
    }
    await fetchCurrentUserApi({ force: true });
  }
  return res.data;
}

export async function requestAccountDeletionApi(reason = ""): Promise<{
  success: boolean;
  message: string;
  data: {
    deletionRequested: boolean;
    request: AccountDeletionRequestItem;
    message: string;
  };
}> {
  const res = await api.post("/users/account/deletion-request", { reason });
  if (res.data?.success) {
    await fetchCurrentUserApi({ force: true });
  }
  return res.data;
}

export async function getAccountDeletionStatusApi(): Promise<{
  accountStatus: string;
  deletionStatus: string;
  deletionRequestedAt: string | null;
  isDeleted: boolean;
  deletedAt: string | null;
  retentionUntil: string | null;
  latestRequest: AccountDeletionRequestItem | null;
  requests: AccountDeletionRequestItem[];
}> {
  const res = await api.get("/users/account/deletion-status");
  return res.data?.data;
}

export async function deleteUserAccountApi(reason = ""): Promise<{
  success: boolean;
  message: string;
}> {
  const res = await api.delete("/users/account", { data: { reason } });
  await fetchCurrentUserApi({ force: true });
  return res.data;
}

export function clearCachedUser(): void {
  invalidateRequestCache(REQUEST_CACHE_KEYS.USER_ME);
}

export function getCachedUser(): UserProfile | null {
  return getCachedRequestValue<UserProfile>(REQUEST_CACHE_KEYS.USER_ME);
}
