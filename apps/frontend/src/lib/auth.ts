import { getStoredToken, getStoredUserId, getStoredUser } from "@/utils/user";
import { STORAGE_KEYS } from "@/constants";
import { clearAllRequestCaches } from "@/lib/requestCache";
import {
  AUTH_SESSION_MAX_AGE_SECONDS,
  decodeJwtPayload,
  getRemainingTokenSeconds,
  isJwtTokenValid,
} from "@/lib/token";

function readCookieValue(name: string): string | null {
  if (typeof document === "undefined") return null;
  try {
    const prefix = `${name}=`;
    const parts = document.cookie.split(";");
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        return decodeURIComponent(trimmed.slice(prefix.length));
      }
    }
    return null;
  } catch {
    return null;
  }
}

function buildCookieAttributes(maxAgeSeconds: number): string {
  const safeMaxAge = Math.max(0, Math.floor(maxAgeSeconds));
  const expires = new Date(Date.now() + safeMaxAge * 1000).toUTCString();
  const secure =
    typeof window !== "undefined" && window.location.protocol === "https:"
      ? "; Secure"
      : "";
  return `path=/; Max-Age=${safeMaxAge}; Expires=${expires}; SameSite=Lax${secure}`;
}

/**
 * Reads a valid (non-expired) auth token from localStorage or the token cookie.
 * Side-effect free so it is safe inside useSyncExternalStore snapshots.
 */
export function getValidStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  const localToken = getStoredToken();
  if (localToken && isJwtTokenValid(localToken)) {
    return localToken;
  }
  const cookieToken = readCookieValue("token");
  if (cookieToken && isJwtTokenValid(cookieToken)) {
    return cookieToken;
  }
  return null;
}

/**
 * Checks if a user currently has a valid, non-expired session on the client.
 */
export function isAuthenticated(): boolean {
  return Boolean(getValidStoredToken());
}

/**
 * Validates that a redirect query parameter points to a safe internal non-auth path.
 */
export function getSafeRedirectPath(redirectPath: string | null | undefined): string | null {
  if (!redirectPath || typeof redirectPath !== "string") return null;
  const trimmed = redirectPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  if (
    trimmed === "/login" ||
    trimmed.startsWith("/login?") ||
    trimmed === "/register" ||
    trimmed.startsWith("/register?")
  ) {
    return null;
  }
  return trimmed;
}

/**
 * Persists the user_role cookie for up to 7 days (matching active token lifetime).
 */
export function syncRoleCookie(role: string | null | undefined, token?: string | null): void {
  if (typeof document === "undefined") return;
  try {
    const activeToken = token ?? getValidStoredToken();
    const maxAge = activeToken
      ? getRemainingTokenSeconds(activeToken)
      : AUTH_SESSION_MAX_AGE_SECONDS;
    if (maxAge <= 0) return;
    const normalizedRole = role === "admin" ? "admin" : "user";
    document.cookie = `user_role=${encodeURIComponent(normalizedRole)}; ${buildCookieAttributes(maxAge)}`;
  } catch (error) {
    console.warn("Unable to sync role cookie:", error);
  }
}

/**
 * Persists auth token, optional user stub, and 7-day cookies across browser restarts.
 */
export function persistAuthSession(options: {
  token: string;
  role?: string | null;
  userStub?: Record<string, unknown> | null;
}): void {
  if (typeof window === "undefined") return;
  const { token, role, userStub } = options;
  if (!token) return;

  try {
    localStorage.setItem(STORAGE_KEYS.TOKEN, token);
    if (userStub) {
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(userStub));
    }
  } catch (error) {
    console.warn("Unable to persist auth storage:", error);
  }

  try {
    const maxAge = getRemainingTokenSeconds(token);
    if (maxAge > 0) {
      const attrs = buildCookieAttributes(maxAge);
      const payload = decodeJwtPayload(token);
      const effectiveRole = role || payload?.role || "user";
      document.cookie = `token=${encodeURIComponent(token)}; ${attrs}`;
      document.cookie = `user_role=${encodeURIComponent(effectiveRole === "admin" ? "admin" : "user")}; ${attrs}`;
    }
    window.dispatchEvent(new Event("auth-state-changed"));
  } catch (error) {
    console.warn("Unable to persist auth cookies:", error);
  }
}

/**
 * Clears expired auth state or re-hydrates missing 7-day cookies/localStorage from an active session.
 */
export function syncAuthSessionFromStorage(): boolean {
  if (typeof window === "undefined") return false;

  let rawLocalToken: string | null = null;
  try {
    rawLocalToken = localStorage.getItem(STORAGE_KEYS.TOKEN);
  } catch (error) {
    console.warn("Unable to read stored auth token:", error);
  }
  const cookieToken = readCookieValue("token");
  const validToken = getValidStoredToken();

  if (!validToken) {
    if (rawLocalToken || cookieToken) {
      clearAuthSession();
    }
    return false;
  }

  try {
    if (rawLocalToken !== validToken) {
      localStorage.setItem(STORAGE_KEYS.TOKEN, validToken);
    }

    const payload = decodeJwtPayload(validToken);
    let role: string | undefined = payload?.role;
    const userRaw = localStorage.getItem(STORAGE_KEYS.USER);
    if (userRaw) {
      try {
        const parsed = JSON.parse(userRaw);
        if (typeof parsed?.role === "string") {
          role = parsed.role;
        }
      } catch (error) {
        console.warn("Unable to parse stored user metadata:", error);
      }
    }

    const cookieRole = readCookieValue("user_role");
    const expectedRole = role === "admin" ? "admin" : "user";
    if (!cookieToken || cookieToken !== validToken || cookieRole !== expectedRole) {
      const maxAge = getRemainingTokenSeconds(validToken);
      if (maxAge > 0) {
        const attrs = buildCookieAttributes(maxAge);
        document.cookie = `token=${encodeURIComponent(validToken)}; ${attrs}`;
        document.cookie = `user_role=${encodeURIComponent(expectedRole)}; ${attrs}`;
      }
    }
  } catch (error) {
    console.warn("Unable to sync auth session:", error);
  }

  return true;
}

/**
 * Clears auth tokens, cookies, and cached session state without navigating.
 */
export function clearAuthSession(): void {
  try {
    if (typeof window !== "undefined") {
      localStorage.removeItem(STORAGE_KEYS.TOKEN);
      localStorage.removeItem(STORAGE_KEYS.USER);
      sessionStorage.clear();
      clearAllRequestCaches();
      document.cookie = "token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
      document.cookie = "user_role=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
      window.dispatchEvent(new Event("auth-state-changed"));
    }
  } catch (error) {
    console.error("Error clearing auth session:", error);
  }
}

/**
 * Clears user auth tokens and session storage, optionally redirecting.
 */
export function logoutUser(redirectPath?: string): void {
  clearAuthSession();
  try {
    if (typeof window !== "undefined" && redirectPath) {
      window.location.href = redirectPath;
    }
  } catch (error) {
    console.error("Error during user logout:", error);
  }
}

export { getStoredToken, getStoredUserId, getStoredUser };
