export const AUTH_SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // 7 days

export interface DecodedJwtPayload {
  id?: string;
  _id?: string;
  email?: string;
  role?: string;
  exp?: number;
  iat?: number;
}

/**
 * Decodes the payload of a JWT without verifying its cryptographic signature.
 * Safe for both browser and Edge middleware runtimes.
 */
export function decodeJwtPayload(token: string | null | undefined): DecodedJwtPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;

  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as DecodedJwtPayload;
  } catch {
    return null;
  }
}

/**
 * Checks whether a JWT is structurally valid and has not expired.
 */
export function isJwtTokenValid(token: string | null | undefined, nowMs = Date.now()): boolean {
  const payload = decodeJwtPayload(token);
  if (!payload) return false;
  if (typeof payload.exp === "number") {
    return payload.exp * 1000 > nowMs;
  }
  return true;
}

/**
 * Computes remaining lifetime in seconds for cookie Max-Age, capped at 7 days.
 */
export function getRemainingTokenSeconds(token: string | null | undefined, nowMs = Date.now()): number {
  const payload = decodeJwtPayload(token);
  if (!payload || typeof payload.exp !== "number") {
    return AUTH_SESSION_MAX_AGE_SECONDS;
  }
  const remaining = Math.floor((payload.exp * 1000 - nowMs) / 1000);
  if (remaining <= 0) return 0;
  return Math.min(remaining, AUTH_SESSION_MAX_AGE_SECONDS);
}
