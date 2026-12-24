import { randomInt } from "crypto";
import { Types } from "mongoose";
import { UserModel } from "./user.model";
import { AccountDeletionRequestModel } from "./account-deletion-request.model";
import { UserActivity } from "./user-activity.model";
import { logUserActivity } from "./user-activity.service";
import { logAdminActivity } from "../../admin/activity-log/activity-log.service";
import { OtpModel } from "../auth/otp.model";
import {
  recordFailedAuthAttempt,
  resetFailedAuthAttempts,
} from "../auth/account-lock.util";
import { comparePassword } from "../../../shared/utils/password.util";
import { BadRequestError } from "../../../errors/BadRequestError";
import { ForbiddenError } from "../../../errors/ForbiddenError";
import { NotFoundError } from "../../../errors/NotFoundError";
import { UnauthorizedError } from "../../../errors/UnauthorizedError";
import { MailService } from "../../../services/mail.service";
import { ENV } from "../../../config/env";
import { invalidateAuthUserCache } from "../../../middlewares/auth.middleware";
import { invalidateAdminUsersCache } from "../../admin/user/user.service";
import { JobResume } from "../resume/resume.model";
import { AiAnalysis } from "../ai-analysis/ai-analysis.model";
import { AtsAnalysesCombinedReport } from "../reports/ats-analysis-combined-report.model";
import { MockInterviewsReport } from "../reports/mock-interview-report.model";
import { QuestionCategory } from "../interview-prep/question-category.model";
import { Question } from "../interview-prep/question.model";
import { StudyPlan } from "../interview-prep/study-plan.model";
import {
  NotificationDeliveryLogModel,
  UserNotificationModel,
} from "../notifications/user-notification.model";
import { SubscriptionUsageModel } from "../subscriptions/subscription-usage.model";
import { SubscriptionModel } from "../subscriptions/subscription.model";
import { InvoiceModel } from "../payments/invoice.model";
import { TransactionModel } from "../payments/transaction.model";
import { SupportTicketModel } from "../../admin/support-ticket/support-ticket.model";

export const ACCOUNT_DELETION_GRACE_DAYS = 30;
export const ACCOUNT_DELETION_GRACE_MS =
  ACCOUNT_DELETION_GRACE_DAYS * 24 * 60 * 60 * 1000;
const DELETION_JOB_INTERVAL_MS = 60 * 60 * 1000; // Hourly check
const OTP_REGEX = /^\d{6}$/;
const MAX_OTP_RECORD_ATTEMPTS = 5;

let deletionSchedulerHandle: NodeJS.Timeout | null = null;
let deletionJobRunning = false;

export function isDeletionPendingUser(user: any): boolean {
  if (!user) return false;
  return (
    user.accountStatus === "DELETION_PENDING" ||
    user.status === "DELETION_PENDING"
  );
}

export function isPermanentlyDeletedUser(user: any): boolean {
  if (!user) return false;
  return (
    Boolean(user.isDeleted) ||
    user.status === "Deleted" ||
    user.accountStatus === "DELETED"
  );
}

export function buildDeletionPendingMessage(scheduledDeletionAt?: Date | string | null): string {
  if (scheduledDeletionAt) {
    const dt = new Date(scheduledDeletionAt);
    if (!Number.isNaN(dt.getTime())) {
      const formatted = dt.toLocaleDateString("en-IN", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
      return `Your account is scheduled for permanent deletion on ${formatted}. Please recover your account to restore access before then.`;
    }
  }
  return "Your account is scheduled for permanent deletion. Please recover your account within 30 days to restore access.";
}

/**
 * Sends a 6-digit verification OTP to the authenticated user's registered email
 * prior to scheduling self-service account deletion.
 */
export async function sendAccountDeletionOtp(userId: string) {
  if (!Types.ObjectId.isValid(userId)) {
    throw new BadRequestError("Invalid user identifier");
  }

  const user = await UserModel.findById(userId);
  if (!user) {
    throw new NotFoundError("User not found");
  }
  if (isPermanentlyDeletedUser(user)) {
    throw new BadRequestError("This account has already been permanently deleted.");
  }
  if (isDeletionPendingUser(user)) {
    throw new BadRequestError(buildDeletionPendingMessage((user as any).scheduledDeletionAt));
  }

  const email = user.email.trim().toLowerCase();
  const otp = randomInt(100000, 1000000).toString();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await OtpModel.deleteMany({ email, purpose: "account_deletion" });
  await OtpModel.create({
    email,
    otp,
    purpose: "account_deletion",
    attempts: 0,
    expiresAt,
  });

  try {
    await MailService.sendAccountDeletionOtpEmail(email, otp);
  } catch (err) {
    await OtpModel.deleteMany({ email, purpose: "account_deletion" });
    throw err;
  }

  return {
    email,
    message: `Verification code sent to ${email}`,
  };
}

export interface ScheduleDeletionInput {
  userId: string;
  actor: "user" | "admin";
  actorLabel?: string;
  reason?: string;
  verificationMethod?: "password" | "otp";
  password?: string;
  otp?: string;
}

/**
 * Places an account into DELETION_PENDING with a 30-day grace period,
 * invalidates all active sessions via tokenVersion increment, logs audit entries,
 * and sends confirmation/notification emails.
 */
export async function scheduleAccountDeletion(input: ScheduleDeletionInput) {
  const { userId, actor, actorLabel, reason = "", verificationMethod, password, otp } = input;

  if (userId === "admin") {
    throw new ForbiddenError("System admin account cannot be deleted");
  }
  if (!Types.ObjectId.isValid(userId)) {
    throw new BadRequestError("Invalid user identifier");
  }

  const user = await UserModel.findById(userId);
  if (!user) {
    throw new NotFoundError("User not found");
  }
  if (isPermanentlyDeletedUser(user)) {
    throw new BadRequestError("This account has already been permanently deleted.");
  }
  if (isDeletionPendingUser(user)) {
    throw new BadRequestError("This account is already scheduled for deletion.");
  }

  const cleanReason = typeof reason === "string" ? reason.trim().slice(0, 500) : "";

  if (actor === "user") {
    const method = verificationMethod || (user.passwordHash ? "password" : "otp");
    if (method === "password") {
      if (!user.passwordHash) {
        throw new BadRequestError(
          "This account uses OAuth sign-in without a password. Please verify using Email OTP."
        );
      }
      if (!password || typeof password !== "string") {
        throw new BadRequestError("Please enter your current password to confirm deletion.");
      }
      const match = await comparePassword(password, user.passwordHash);
      if (!match) {
        throw new UnauthorizedError("Incorrect password. Please try again.");
      }
    } else if (method === "otp") {
      const cleanOtp = typeof otp === "string" ? otp.trim() : "";
      if (!OTP_REGEX.test(cleanOtp)) {
        throw new BadRequestError("Please enter the valid 6-digit numeric verification code sent to your email.");
      }
      const userEmail = user.email.toLowerCase();
      const validOtp = await OtpModel.findOne({
        email: userEmail,
        otp: cleanOtp,
        purpose: "account_deletion",
        expiresAt: { $gt: new Date() },
      });
      if (!validOtp) {
        const activeOtpRecord = await OtpModel.findOne({
          email: userEmail,
          purpose: "account_deletion",
          expiresAt: { $gt: new Date() },
        });
        if (activeOtpRecord) {
          activeOtpRecord.attempts = (Number(activeOtpRecord.attempts) || 0) + 1;
          if (activeOtpRecord.attempts >= MAX_OTP_RECORD_ATTEMPTS) {
            await OtpModel.deleteMany({ email: userEmail, purpose: "account_deletion" });
          } else {
            await activeOtpRecord.save();
          }
        }
        const attemptResult = await recordFailedAuthAttempt(user, "otp");
        if (attemptResult.suspended && attemptResult.message) {
          await OtpModel.deleteMany({ email: userEmail, purpose: "account_deletion" });
          throw new ForbiddenError(attemptResult.message);
        }
        throw new BadRequestError(
          `Invalid or expired verification code. ${attemptResult.remainingAttempts} attempt${attemptResult.remainingAttempts === 1 ? "" : "s"} remaining before 1-day account suspension.`
        );
      }
      await resetFailedAuthAttempts(user, ["otp"]);
      await OtpModel.deleteMany({ email: userEmail, purpose: "account_deletion" });
    } else {
      throw new BadRequestError("Invalid identity verification method.");
    }
  } else {
    if (!cleanReason) {
      throw new BadRequestError("Please provide a deletion reason before deleting this account.");
    }
  }

  const now = new Date();
  const scheduledDeletionAt = new Date(now.getTime() + ACCOUNT_DELETION_GRACE_MS);
  const requestId = `DEL-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const resolvedActorLabel = actorLabel || (actor === "admin" ? "System Admin" : user.email);

  const [resumeCount, atsCount, mockCount] = await Promise.all([
    JobResume.countDocuments({ user_id: user._id }),
    AtsAnalysesCombinedReport.countDocuments({ user_id: user._id }),
    MockInterviewsReport.countDocuments({ user_id: user._id }),
  ]);

  await UserModel.updateOne(
    { _id: user._id },
    {
      $set: {
        status: "DELETION_PENDING",
        accountStatus: "DELETION_PENDING",
        deletionStatus: "Pending",
        deletionRequestedAt: now,
        scheduledDeletionAt,
        deletionReason: cleanReason,
        deletionRequestedBy: actor,
        recoveredAt: null,
        isDeleted: false,
      },
      $inc: { tokenVersion: 1 },
    }
  );

  // Expire any other old pending records for this user cleanly before recording current request
  await AccountDeletionRequestModel.updateMany(
    { userId: user._id, status: "Pending" },
    {
      $set: {
        status: "Confirmed",
        reviewedAt: now,
        reviewedBy: resolvedActorLabel,
      },
      $push: {
        history: {
          status: "Confirmed",
          action: "Superseded by direct deletion scheduling",
          actor,
          actorLabel: resolvedActorLabel,
          timestamp: now,
        },
      },
    }
  );

  const requestRecord = await AccountDeletionRequestModel.create({
    requestId,
    userId: user._id,
    userName: user.fullName || "Candidate",
    userEmail: user.email,
    reason: cleanReason,
    status: "Pending",
    requestedBy: actor,
    requestedAt: now,
    scheduledDeletionAt,
    retentionExpiresAt: scheduledDeletionAt,
    archivedSnapshot: {
      fullName: user.fullName,
      email: user.email,
      plan: user.plan || "None",
      statusAtRequest: user.status || "Active",
      resumeCount,
      atsCount,
      mockCount,
    },
    history: [
      {
        status: "Pending",
        action:
          actor === "admin"
            ? "Account scheduled for deletion by Admin (30-day recovery period)"
            : "Account deletion confirmed by owner (30-day recovery period)",
        actor,
        actorLabel: resolvedActorLabel,
        note: cleanReason || (actor === "admin" ? "Initiated by Admin" : "Initiated by User"),
        timestamp: now,
      },
    ],
  });

  invalidateAuthUserCache(String(user._id));
  invalidateAdminUsersCache();

  await Promise.all([
    logUserActivity(
      String(user._id),
      "security",
      "Account scheduled for deletion",
      `Scheduled for permanent deletion on ${scheduledDeletionAt.toISOString().split("T")[0]} (${actor})`
    ).catch(() => {}),
    logAdminActivity(
      actor === "admin"
        ? `Admin (${resolvedActorLabel}) scheduled account deletion for ${user.email} (permanent delete on ${scheduledDeletionAt.toISOString().split("T")[0]})`
        : `User ${user.email} confirmed account deletion (30-day grace until ${scheduledDeletionAt.toISOString().split("T")[0]})`,
      `User: ${user.email} | Reason: ${cleanReason || "None"}`,
      "Security"
    ).catch(() => {}),
  ]);

  let emailSent = false;
  try {
    const mailRes = await MailService.sendAccountDeletionScheduledEmail({
      to: user.email,
      candidateName: user.fullName || "Candidate",
      scheduledDeletionAt,
      initiatedBy: actor,
      reason: cleanReason,
      requestId,
    });
    emailSent = Boolean(mailRes?.success && mailRes?.messageId !== "mock-message-id");
    if (emailSent) {
      requestRecord.confirmationEmailSent = true;
      requestRecord.confirmationEmailSentAt = new Date();
      await requestRecord.save().catch(() => {});
    }
  } catch (err) {
    console.warn("[AccountLifecycle] Failed to send deletion scheduled email:", err);
  }

  if (actor === "user") {
    const adminNotifyEmail = process.env.ADMIN_EMAIL || ENV.SMTP_USER;
    if (adminNotifyEmail) {
      MailService.sendAdminDeletionRequestEmail({
        to: adminNotifyEmail,
        requestId,
        userName: user.fullName || "Candidate",
        userEmail: user.email,
        reason: cleanReason,
        requestedAt: now,
      }).catch(() => {});
    }
  }

  return {
    accountStatus: "DELETION_PENDING",
    deletionRequestedAt: now,
    scheduledDeletionAt,
    deletionRequestedBy: actor,
    requestId,
    emailSent,
    message:
      actor === "admin"
        ? `Account for ${user.email} set to DELETION_PENDING. Login is blocked immediately and permanent deletion is scheduled for ${scheduledDeletionAt.toLocaleDateString()}.`
        : `Your account has been scheduled for permanent deletion on ${scheduledDeletionAt.toLocaleDateString()}. You have been signed out and can recover it within 30 days.`,
  };
}

/**
 * Public recovery Step 1: sends an OTP to a registered email whose account is in DELETION_PENDING
 * within the 30-day grace window.
 */
export async function sendAccountRecoveryOtp(rawEmail: string) {
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  if (!email || !email.includes("@")) {
    throw new BadRequestError("Please enter a valid registered email address.");
  }

  const user = await UserModel.findOne({ email });
  if (!user) {
    throw new NotFoundError("No account found with this email address.");
  }
  if (isPermanentlyDeletedUser(user)) {
    throw new BadRequestError(
      "This account has already been permanently deleted and can no longer be recovered."
    );
  }
  if (!isDeletionPendingUser(user)) {
    throw new BadRequestError(
      "This account is not pending deletion. Please sign in normally."
    );
  }

  const scheduledAt = (user as any).scheduledDeletionAt
    ? new Date((user as any).scheduledDeletionAt)
    : null;
  if (scheduledAt && !Number.isNaN(scheduledAt.getTime()) && Date.now() > scheduledAt.getTime()) {
    await permanentlyDeleteSingleUser(String(user._id), "system-grace-expired");
    throw new BadRequestError(
      "The 30-day recovery window has expired and this account is no longer recoverable."
    );
  }

  const otp = randomInt(100000, 1000000).toString();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await OtpModel.deleteMany({ email, purpose: "account_recovery" });
  await OtpModel.create({
    email,
    otp,
    purpose: "account_recovery",
    attempts: 0,
    expiresAt,
  });

  try {
    await MailService.sendAccountRecoveryOtpEmail(email, otp);
  } catch (err) {
    await OtpModel.deleteMany({ email, purpose: "account_recovery" });
    throw err;
  }

  return {
    email,
    scheduledDeletionAt: scheduledAt,
    message: `Account recovery verification code sent to ${email}.`,
  };
}

/**
 * Public recovery Step 2: verifies OTP and restores DELETION_PENDING account back to ACTIVE.
 */
export async function verifyOtpAndRecoverAccount(rawEmail: string, rawOtp: string) {
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  const otp = typeof rawOtp === "string" ? rawOtp.trim() : "";

  if (!email || !OTP_REGEX.test(otp)) {
    throw new BadRequestError("Email and a valid 6-digit numeric verification code are required.");
  }

  const user = await UserModel.findOne({ email });
  if (!user) {
    throw new NotFoundError("No account found with this email address.");
  }
  if (isPermanentlyDeletedUser(user)) {
    throw new BadRequestError(
      "This account has already been permanently deleted and can no longer be recovered."
    );
  }
  if (!isDeletionPendingUser(user)) {
    throw new BadRequestError("This account is not pending deletion.");
  }

  const scheduledAt = (user as any).scheduledDeletionAt
    ? new Date((user as any).scheduledDeletionAt)
    : null;
  if (scheduledAt && !Number.isNaN(scheduledAt.getTime()) && Date.now() > scheduledAt.getTime()) {
    await permanentlyDeleteSingleUser(String(user._id), "system-grace-expired");
    throw new BadRequestError(
      "The 30-day recovery window has expired and this account can no longer be recovered."
    );
  }

  const validOtp = await OtpModel.findOne({
    email,
    otp,
    purpose: "account_recovery",
    expiresAt: { $gt: new Date() },
  });

  if (!validOtp) {
    const activeOtpRecord = await OtpModel.findOne({
      email,
      purpose: "account_recovery",
      expiresAt: { $gt: new Date() },
    });
    if (activeOtpRecord) {
      activeOtpRecord.attempts = (Number(activeOtpRecord.attempts) || 0) + 1;
      if (activeOtpRecord.attempts >= MAX_OTP_RECORD_ATTEMPTS) {
        await OtpModel.deleteMany({ email, purpose: "account_recovery" });
        throw new BadRequestError(
          "Too many invalid verification attempts. Please request a new recovery code."
        );
      }
      await activeOtpRecord.save();
    }
    throw new BadRequestError("Invalid or expired recovery verification code.");
  }

  const now = new Date();
  await UserModel.updateOne(
    { _id: user._id },
    {
      $set: {
        status: "Active",
        accountStatus: "ACTIVE",
        deletionStatus: "Recovered",
        deletionRequestedAt: null,
        scheduledDeletionAt: null,
        deletionReason: "",
        deletionRequestedBy: null,
        deletedAt: null,
        recoveredAt: now,
        isDeleted: false,
        failedLoginAttempts: 0,
        failedOtpAttempts: 0,
      },
    }
  );

  await OtpModel.deleteMany({ email, purpose: "account_recovery" });

  await AccountDeletionRequestModel.updateMany(
    { userId: user._id, status: "Pending" },
    {
      $set: {
        status: "Recovered",
        reviewedAt: now,
        reviewedBy: user.email,
      },
      $push: {
        history: {
          status: "Recovered",
          action: "Account recovered by user within 30-day grace period",
          actor: "user",
          actorLabel: user.email,
          note: "Scheduled deletion cancelled via OTP verification",
          timestamp: now,
        },
      },
    }
  );

  invalidateAuthUserCache(String(user._id));
  invalidateAdminUsersCache();

  await Promise.all([
    logUserActivity(
      String(user._id),
      "security",
      "Account recovered",
      "Account restored to Active status within 30-day recovery window"
    ).catch(() => {}),
    logAdminActivity(
      `Account recovered by user ${user.email} within 30-day grace period`,
      `User: ${user.email}`,
      "Security"
    ).catch(() => {}),
    MailService.sendAccountRecoverySuccessEmail({
      to: user.email,
      candidateName: user.fullName || "Candidate",
      recoveredAt: now,
    }).catch((err) => {
      console.warn("[AccountLifecycle] Failed to send recovery confirmation email:", err);
    }),
  ]);

  return {
    recovered: true,
    accountStatus: "ACTIVE",
    recoveredAt: now,
    message: "Your account has been restored! You can now sign in with full access to your data.",
  };
}

/**
 * Permanently deletes personal/application data for a user whose grace period elapsed
 * while preserving & anonymizing legally required financial/audit records.
 */
export async function permanentlyDeleteSingleUser(
  userId: string,
  actorLabel = "system-scheduler"
): Promise<{ processed: boolean; userId: string }> {
  if (!Types.ObjectId.isValid(userId)) {
    return { processed: false, userId };
  }

  const user = await UserModel.findById(userId);
  if (!user || isPermanentlyDeletedUser(user)) {
    return { processed: false, userId };
  }

  const now = new Date();
  const retentionUntil = new Date(now);
  retentionUntil.setFullYear(retentionUntil.getFullYear() + 5);

  const originalEmail = user.email;
  const originalName = user.fullName || "Candidate";
  const anonymizedEmail = `deleted_${String(user._id)}@anonymized.local`;

  // Send final notification before anonymizing email
  if (originalEmail && !originalEmail.endsWith("@anonymized.local")) {
    await MailService.sendPermanentDeletionCompletedEmail({
      to: originalEmail,
      candidateName: originalName,
      deletedAt: now,
    }).catch((err) => {
      console.warn("[AccountLifecycle] Failed final permanent deletion email:", err);
    });
  }

  // Delete personal & product content collections
  await Promise.all([
    JobResume.deleteMany({ user_id: user._id }),
    AiAnalysis.deleteMany({ user_id: user._id }),
    AtsAnalysesCombinedReport.deleteMany({ user_id: user._id }),
    MockInterviewsReport.deleteMany({ user_id: user._id }),
    QuestionCategory.deleteMany({ user_id: user._id }),
    Question.deleteMany({ user_id: user._id }),
    StudyPlan.deleteMany({ user_id: user._id }),
    UserNotificationModel.deleteMany({ targetUserId: user._id }),
    NotificationDeliveryLogModel.deleteMany({ userId: String(user._id) }),
    UserActivity.deleteMany({ user_id: user._id }),
    SubscriptionUsageModel.deleteMany({ userId: user._id }),
    OtpModel.deleteMany({ email: originalEmail.toLowerCase() }),
  ]);

  // Preserve financial, subscription, support & audit records while anonymizing personal contact fields
  await Promise.all([
    SubscriptionModel.updateMany(
      { userId: user._id, status: { $ne: "Expired" } },
      { $set: { status: "Expired" } }
    ),
    InvoiceModel.updateMany(
      { userId: user._id },
      {
        $set: {
          customerName: "Deleted User",
          customerEmail: anonymizedEmail,
          emailRecipient: anonymizedEmail,
        },
      }
    ),
    TransactionModel.updateMany(
      { userId: user._id },
      { $set: { userName: "Deleted User", userEmail: anonymizedEmail } }
    ),
    SupportTicketModel.updateMany(
      { userId: user._id },
      { $set: { userName: "Deleted User", userEmail: anonymizedEmail } }
    ),
    AccountDeletionRequestModel.updateMany(
      { userId: user._id },
      {
        $set: {
          status: "Confirmed",
          userName: "Deleted User",
          userEmail: anonymizedEmail,
          reviewedAt: now,
          reviewedBy: actorLabel,
          retentionExpiresAt: retentionUntil,
        },
        $push: {
          history: {
            status: "Confirmed",
            action: "Permanent deletion & PII anonymization completed automatically after 30-day grace period",
            actor: "system",
            actorLabel,
            note: `Legal financial/audit records retained until ${retentionUntil.toISOString().split("T")[0]}`,
            timestamp: now,
          },
        },
      }
    ),
  ]);

  // Anonymize user document & permanently lock account
  await UserModel.updateOne(
    { _id: user._id },
    {
      $set: {
        fullName: "Deleted User",
        email: anonymizedEmail,
        status: "Deleted",
        accountStatus: "DELETED",
        isDeleted: true,
        deletedAt: now,
        retentionUntil,
        deletionStatus: "Confirmed",
        scheduledDeletionAt: null,
      },
      $unset: {
        passwordHash: 1,
        providerId: 1,
        avatarUrl: 1,
        phoneNo: 1,
        portfolioUrl: 1,
        professionalTitle: 1,
        bio: 1,
        github: 1,
        linkedin: 1,
        location: 1,
        degree: 1,
        field_of_study: 1,
        institution: 1,
        educationList: 1,
      },
      $inc: { tokenVersion: 1 },
    }
  );

  invalidateAuthUserCache(String(user._id));
  invalidateAdminUsersCache();

  await logAdminActivity(
    `Completed automatic permanent deletion for ${originalEmail} (anonymized to ${anonymizedEmail})`,
    `User ID: ${String(user._id)} | Legal records retained until ${retentionUntil.toISOString().split("T")[0]}`,
    "Security"
  ).catch(() => {});

  return { processed: true, userId: String(user._id) };
}

/**
 * Processes all accounts whose 30-day DELETION_PENDING grace period has expired.
 */
export async function processScheduledAccountDeletions(): Promise<{
  checked: number;
  deletedCount: number;
}> {
  if (deletionJobRunning) {
    return { checked: 0, deletedCount: 0 };
  }
  deletionJobRunning = true;
  try {
    const now = new Date();
    const expiredUsers = await UserModel.find({
      isDeleted: { $ne: true },
      scheduledDeletionAt: { $ne: null, $lte: now },
      $or: [
        { accountStatus: "DELETION_PENDING" },
        { status: "DELETION_PENDING" },
      ],
    })
      .select("_id")
      .lean();

    let deletedCount = 0;
    for (const u of expiredUsers) {
      try {
        const res = await permanentlyDeleteSingleUser(String(u._id), "system-cron");
        if (res.processed) deletedCount += 1;
      } catch (err) {
        console.error(
          `[PermanentDeletionJob] Failed processing user ${String(u._id)}:`,
          err
        );
      }
    }

    if (deletedCount > 0) {
      console.log(
        `[PermanentDeletionJob] Permanently deleted/anonymized ${deletedCount} expired account(s).`
      );
    }

    return { checked: expiredUsers.length, deletedCount };
  } finally {
    deletionJobRunning = false;
  }
}

export function startPermanentDeletionScheduler(): void {
  if (deletionSchedulerHandle) return;
  processScheduledAccountDeletions().catch((err) => {
    console.warn("[PermanentDeletionJob] Startup check error:", err);
  });
  deletionSchedulerHandle = setInterval(() => {
    processScheduledAccountDeletions().catch((err) => {
      console.warn("[PermanentDeletionJob] Scheduled run error:", err);
    });
  }, DELETION_JOB_INTERVAL_MS);
  deletionSchedulerHandle.unref?.();
}
