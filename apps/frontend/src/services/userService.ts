import api, { REQUEST_CACHE_KEYS } from "@/lib/axios";
import { getValidStoredToken, syncRoleCookie } from "@/lib/auth";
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
  syncRoleCookie(user.role);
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
  const token = typeof window !== "undefined" ? getValidStoredToken() : null;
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

export async function sendAccountDeletionOtpApi(): Promise<{
  success: boolean;
  message: string;
  data: { email: string; message: string };
}> {
  const res = await api.post("/users/account/deletion-otp");
  return res.data;
}

export async function deleteMyAccountApi(payload: {
  verificationMethod: "password" | "otp";
  password?: string;
  otp?: string;
  reason?: string;
}): Promise<{
  success: boolean;
  message: string;
  data: {
    accountStatus: string;
    deletionRequestedAt: string;
    scheduledDeletionAt: string;
    deletionRequestedBy: "user" | "admin";
    requestId: string;
    emailSent: boolean;
    message: string;
  };
}> {
  const res = await api.post("/users/account/delete", payload);
  clearCachedUser();
  return res.data;
}

export async function sendRecoverAccountOtpApi(email: string): Promise<{
  success: boolean;
  message: string;
  data: { email: string; scheduledDeletionAt?: string | null; message: string };
}> {
  const res = await api.post("/auth/recover-account/send-otp", { email });
  return res.data;
}

export async function verifyRecoverAccountOtpApi(
  email: string,
  otp: string
): Promise<{
  success: boolean;
  message: string;
  data: { recovered: boolean; accountStatus: string; recoveredAt: string; message: string };
}> {
  const res = await api.post("/auth/recover-account/verify", { email, otp });
  return res.data;
}

export async function requestAccountDeletionApi(reason = ""): Promise<{
  success: boolean;
  message: string;
  data: {
    deletionRequested?: boolean;
    request?: AccountDeletionRequestItem;
    message: string;
  };
}> {
  const res = await api.post("/users/account/deletion-request", { reason });
  clearCachedUser();
  return res.data;
}

export async function getAccountDeletionStatusApi(): Promise<{
  accountStatus: string;
  deletionStatus: string;
  deletionRequestedAt: string | null;
  scheduledDeletionAt: string | null;
  deletionReason?: string;
  deletionRequestedBy?: "user" | "admin" | null;
  recoveredAt?: string | null;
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
  clearCachedUser();
  return res.data;
}

export function clearCachedUser(): void {
  invalidateRequestCache(REQUEST_CACHE_KEYS.USER_ME);
}

export function getCachedUser(): UserProfile | null {
  return getCachedRequestValue<UserProfile>(REQUEST_CACHE_KEYS.USER_ME);
}
