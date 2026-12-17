import { UserModel } from "../users/user.model";
import { logUserActivity } from "../users/user-activity.service";
import { logAdminActivity } from "../../admin/activity-log/activity-log.service";
import { invalidateAuthUserCache } from "../../../middlewares/auth.middleware";
import { invalidateAdminUsersCache } from "../../admin/user/user.service";

export const MAX_FAILED_AUTH_ATTEMPTS = 5;
export const AUTO_SUSPENSION_DURATION_MS = 24 * 60 * 60 * 1000; // 1 day (24 hours)

export function formatRemainingLockTime(suspendedUntil: Date): string {
  const diffMs = Math.max(0, suspendedUntil.getTime() - Date.now());
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  return `${minutes}m`;
}

export function buildSuspensionMessage(
  suspendedUntil?: Date | string | null,
  reason?: string | null
): string {
  if (suspendedUntil) {
    const unlockDate = new Date(suspendedUntil);
    if (!Number.isNaN(unlockDate.getTime()) && unlockDate.getTime() > Date.now()) {
      const remaining = formatRemainingLockTime(unlockDate);
      const reasonText = reason ? ` due to ${reason}` : "";
      return `Your account is temporarily suspended for 1 day (24 hours)${reasonText}. It will automatically unlock in ${remaining} (at ${unlockDate.toLocaleString()}).`;
    }
  }
  return "Your account has been suspended. Please contact support.";
}

export async function resolveAndAutoUnlockSuspension(user: any): Promise<{
  isSuspended: boolean;
  autoUnlocked?: boolean;
  suspendedUntil?: Date | null;
  reason?: string;
}> {
  if (!user || user.status !== "Suspended") {
    return { isSuspended: false };
  }

  const suspendedUntil = user.suspendedUntil ? new Date(user.suspendedUntil) : null;
  if (suspendedUntil && !Number.isNaN(suspendedUntil.getTime()) && Date.now() >= suspendedUntil.getTime()) {
    await UserModel.updateOne(
      { _id: user._id },
      {
        $set: {
          status: "Active",
          failedLoginAttempts: 0,
          failedOtpAttempts: 0,
          suspendedUntil: null,
          suspensionReason: "",
          autoSuspendedAt: null,
        },
      }
    );

    user.status = "Active";
    user.failedLoginAttempts = 0;
    user.failedOtpAttempts = 0;
    user.suspendedUntil = null;
    user.suspensionReason = "";
    user.autoSuspendedAt = null;

    invalidateAuthUserCache(String(user._id));
    invalidateAdminUsersCache();

    await logUserActivity(
      String(user._id),
      "security",
      "Account automatically unlocked",
      "Temporary 1-day security suspension expired and account was unlocked"
    ).catch(() => {});

    return { isSuspended: false, autoUnlocked: true };
  }

  return {
    isSuspended: true,
    suspendedUntil,
    reason: user.suspensionReason || "",
  };
}

export async function recordFailedAuthAttempt(
  user: any,
  kind: "password" | "otp"
): Promise<{
  suspended: boolean;
  attempts: number;
  remainingAttempts: number;
  suspendedUntil?: Date;
  message?: string;
}> {
  const field = kind === "password" ? "failedLoginAttempts" : "failedOtpAttempts";
  const nextAttempts = (Number(user[field]) || 0) + 1;
  user[field] = nextAttempts;

  if (nextAttempts >= MAX_FAILED_AUTH_ATTEMPTS) {
    const suspendedUntil = new Date(Date.now() + AUTO_SUSPENSION_DURATION_MS);
    const now = new Date();
    const reason =
      kind === "password"
        ? "5 consecutive wrong password attempts"
        : "5 consecutive wrong OTP attempts";

    await UserModel.updateOne(
      { _id: user._id },
      {
        $set: {
          [field]: nextAttempts,
          status: "Suspended",
          suspendedUntil,
          suspensionReason: reason,
          autoSuspendedAt: now,
        },
      }
    );

    user.status = "Suspended";
    user.suspendedUntil = suspendedUntil;
    user.suspensionReason = reason;
    user.autoSuspendedAt = now;

    invalidateAuthUserCache(String(user._id));
    invalidateAdminUsersCache();

    await Promise.all([
      logUserActivity(
        String(user._id),
        "security",
        "Account temporarily suspended (1 day)",
        `Suspended until ${suspendedUntil.toISOString()} due to ${reason}`
      ).catch(() => {}),
      logAdminActivity(
        `Auto-suspended ${user.email} for 1 day (${reason})`,
        `User: ${user.email}`,
        "Security"
      ).catch(() => {}),
    ]);

    return {
      suspended: true,
      attempts: nextAttempts,
      remainingAttempts: 0,
      suspendedUntil,
      message: `Too many wrong ${kind === "password" ? "password" : "OTP"} attempts (${MAX_FAILED_AUTH_ATTEMPTS}/${MAX_FAILED_AUTH_ATTEMPTS}). Your account has been suspended for 1 day (24 hours) and will automatically unlock after 24 hours.`,
    };
  }

  await UserModel.updateOne(
    { _id: user._id },
    { $set: { [field]: nextAttempts } }
  );

  return {
    suspended: false,
    attempts: nextAttempts,
    remainingAttempts: MAX_FAILED_AUTH_ATTEMPTS - nextAttempts,
  };
}

export async function resetFailedAuthAttempts(
  user: any,
  kinds: Array<"password" | "otp"> = ["password", "otp"]
): Promise<void> {
  if (!user?._id) return;
  const updates: Record<string, number> = {};

  if (kinds.includes("password") && Number(user.failedLoginAttempts) > 0) {
    updates.failedLoginAttempts = 0;
    user.failedLoginAttempts = 0;
  }
  if (kinds.includes("otp") && Number(user.failedOtpAttempts) > 0) {
    updates.failedOtpAttempts = 0;
    user.failedOtpAttempts = 0;
  }

  if (Object.keys(updates).length > 0) {
    await UserModel.updateOne({ _id: user._id }, { $set: updates });
  }
}
