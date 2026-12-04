import api from "@/lib/axios";
import type { UserProfile } from "@/types";

export type { UserProfile };

// In-memory cache for live MongoDB profile data (never persisted to localStorage)
let cachedUser: UserProfile | null = null;
let inflightFetch: Promise<UserProfile | null> | null = null;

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

export async function fetchCurrentUserApi(): Promise<UserProfile | null> {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  if (!token) return null;

  if (inflightFetch) return inflightFetch;

  inflightFetch = (async () => {
    try {
      const res = await api.get("/users/me");
      if (res.data?.success && res.data.data) {
        cachedUser = {
          ...res.data.data,
          id: res.data.data._id || res.data.data.id,
        };
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem(
              "user",
              JSON.stringify(buildSessionUserStub(cachedUser as Record<string, any>))
            );
            syncSessionCookies(cachedUser as Record<string, any>);
          } catch {}
          notifyUserProfileUpdated();
        }
        return cachedUser;
      }
    } catch (err) {
      console.warn("Could not fetch user profile from database:", err);
    } finally {
      inflightFetch = null;
    }

    return cachedUser;
  })();

  return inflightFetch;
}

export async function updateUserProfileApi(data: Record<string, any>): Promise<any> {
  try {
    const res = await api.put("/users/profile", data);
    if (res.data?.success && res.data.data) {
      const updated = {
        ...res.data.data,
        id: res.data.data._id || res.data.data.id,
      };
      cachedUser = updated;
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
  if (res.data?.success && cachedUser) {
    cachedUser = { ...cachedUser, hasPassword: true };
    notifyUserProfileUpdated();
  }
  return res.data;
}

export async function deleteUserAccountApi(): Promise<{
  success: boolean;
  message: string;
}> {
  const res = await api.delete("/users/account");
  cachedUser = null;
  return res.data;
}

export function clearCachedUser(): void {
  cachedUser = null;
}

export function getCachedUser(): UserProfile | null {
  return cachedUser;
}
