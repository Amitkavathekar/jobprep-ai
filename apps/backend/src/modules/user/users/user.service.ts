import { Types } from "mongoose";
import { UserModel } from "./user.model";
import { AccountDeletionRequestModel } from "./account-deletion-request.model";
import { logUserActivity } from "./user-activity.service";
import { logAdminActivity } from "../../admin/activity-log/activity-log.service";
import { comparePassword, hashPassword } from "../../../shared/utils/password.util";
import { BadRequestError } from "../../../errors/BadRequestError";
import { ForbiddenError } from "../../../errors/ForbiddenError";
import { NotFoundError } from "../../../errors/NotFoundError";
import { JobResume } from "../resume/resume.model";
import { AtsAnalysesCombinedReport } from "../reports/ats-analysis-combined-report.model";
import { MockInterviewsReport } from "../reports/mock-interview-report.model";
import { MailService } from "../../../services/mail.service";
import { ENV } from "../../../config/env";
import { invalidateAuthUserCache } from "../../../middlewares/auth.middleware";
import { invalidateAdminUsersCache } from "../../admin/user/user.service";

export const getAllUsers = async () => {
  const users = await UserModel.find().select("-passwordHash").lean();

  return users;
};

export interface ChangePasswordPayload {
  currentPassword?: string;
  newPassword: string;
  confirmPassword?: string;
}

export const changeUserPassword = async (
  userId: string,
  payload: ChangePasswordPayload
) => {
  if (userId === "admin") {
    throw new ForbiddenError("System admin password cannot be changed here");
  }

  const { currentPassword, newPassword, confirmPassword } = payload;

  if (!newPassword || typeof newPassword !== "string") {
    throw new BadRequestError("New password is required");
  }

  if (newPassword.length < 8) {
    throw new BadRequestError("New password must be at least 8 characters long");
  }

  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    throw new BadRequestError("New password and confirmation do not match");
  }

  const user = await UserModel.findById(userId);
  if (!user) {
    throw new NotFoundError("User not found");
  }

  if (user.passwordHash) {
    if (!currentPassword || typeof currentPassword !== "string") {
      throw new BadRequestError("Current password is required");
    }

    const isCurrentMatch = await comparePassword(currentPassword, user.passwordHash);
    if (!isCurrentMatch) {
      throw new BadRequestError("Current password is incorrect");
    }

    const isSamePassword = await comparePassword(newPassword, user.passwordHash);
    if (isSamePassword) {
      throw new BadRequestError(
        "New password must be different from your current password"
      );
    }
  }

  user.passwordHash = await hashPassword(newPassword);
  await user.save();

  await logUserActivity(
    userId,
    "security",
    "Password updated",
    "Account password was changed from Profile Settings"
  );

  return {
    message: "Password updated successfully",
  };
};

export const toggleUserAccountStatus = async (
  userId: string,
  action?: "deactivate" | "reactivate"
) => {
  if (userId === "admin") {
    throw new ForbiddenError("System admin account status cannot be toggled here");
  }
  if (!Types.ObjectId.isValid(userId)) {
    throw new BadRequestError("Invalid user identifier");
  }

  const user = await UserModel.findById(userId);
  if (!user) {
    throw new NotFoundError("User not found");
  }

  if ((user as any).isDeleted || user.status === "Deleted") {
    throw new ForbiddenError("Deleted accounts cannot be reactivated or modified.");
  }

  if (user.status === "Suspended") {
    throw new ForbiddenError("Suspended accounts cannot be modified. Contact an administrator.");
  }

  const currentStatus = user.status || "Active";
  const nextStatus =
    action === "deactivate"
      ? "Deactivated"
      : action === "reactivate"
        ? "Active"
        : currentStatus === "Deactivated"
          ? "Active"
          : "Deactivated";

  if (nextStatus === "Deactivated") {
    user.status = "Deactivated";
    (user as any).deactivatedAt = new Date();
  } else {
    user.status = "Active";
    (user as any).reactivatedAt = new Date();
  }

  await user.save();
  invalidateAuthUserCache(userId);
  invalidateAdminUsersCache();

  await logUserActivity(
    userId,
    "security",
    nextStatus === "Deactivated" ? "Account deactivated" : "Account reactivated",
    nextStatus === "Deactivated"
      ? "User deactivated their account from Danger Zone"
      : "User reactivated their account from Danger Zone"
  );

  return {
    status: user.status,
    deactivatedAt: (user as any).deactivatedAt,
    reactivatedAt: (user as any).reactivatedAt,
    message:
      nextStatus === "Deactivated"
        ? "Your account has been deactivated. Protected features are disabled until you reactivate."
        : "Your account has been reactivated. All features are now accessible.",
  };
};

export const requestAccountDeletion = async (userId: string, reason = "") => {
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

  if ((user as any).isDeleted || user.status === "Deleted") {
    throw new BadRequestError("This account has already been deleted.");
  }

  const existingPending = await AccountDeletionRequestModel.findOne({
    userId: user._id,
    status: "Pending",
  });

  if (existingPending) {
    throw new BadRequestError(
      `An account deletion request (${existingPending.requestId}) is already pending admin review.`
    );
  }

  const now = new Date();
  const cleanReason = typeof reason === "string" ? reason.trim().slice(0, 500) : "";
  const requestId = `DEL-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

  const [resumeCount, atsCount, mockCount] = await Promise.all([
    JobResume.countDocuments({ user_id: user._id }),
    AtsAnalysesCombinedReport.countDocuments({ user_id: user._id }),
    MockInterviewsReport.countDocuments({ user_id: user._id }),
  ]);

  const createdRequest = await AccountDeletionRequestModel.create({
    requestId,
    userId: user._id,
    userName: user.fullName || "Candidate",
    userEmail: user.email,
    reason: cleanReason,
    status: "Pending",
    requestedAt: now,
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
        action: "Account deletion request submitted",
        actor: "user",
        actorLabel: user.email,
        note: cleanReason || "Requested by account owner",
        timestamp: now,
      },
    ],
  });

  (user as any).deletionStatus = "Pending";
  (user as any).deletionRequestedAt = now;
  await user.save();
  invalidateAuthUserCache(userId);
  invalidateAdminUsersCache();

  await Promise.all([
    logUserActivity(
      userId,
      "security",
      "Account deletion requested",
      `Submitted deletion request ${requestId} for admin review`
    ),
    logAdminActivity(
      `New account deletion request (${requestId}) from ${user.fullName || user.email}`,
      `User: ${user.email}`,
      "User Action"
    ),
  ]);

  const adminNotifyEmail = process.env.ADMIN_EMAIL || ENV.SMTP_USER;
  if (adminNotifyEmail) {
    MailService.sendAdminDeletionRequestEmail({
      to: adminNotifyEmail,
      requestId,
      userName: user.fullName || "Candidate",
      userEmail: user.email,
      reason: cleanReason,
      requestedAt: now,
    }).catch((err) => {
      console.warn("[AccountDeletion] Failed to send admin notification email:", err);
    });
  }

  return {
    deletionRequested: true,
    request: createdRequest.toObject(),
    message:
      "Your account deletion request has been submitted to the Admin for approval. Your data remains safe until reviewed.",
  };
};

export const getUserDeletionStatus = async (userId: string) => {
  if (!Types.ObjectId.isValid(userId)) {
    throw new BadRequestError("Invalid user identifier");
  }

  const [user, requests] = await Promise.all([
    UserModel.findById(userId)
      .select("status deletionStatus deletionRequestedAt isDeleted deletedAt retentionUntil")
      .lean(),
    AccountDeletionRequestModel.find({ userId: new Types.ObjectId(userId) })
      .sort({ requestedAt: -1, createdAt: -1 })
      .lean(),
  ]);

  if (!user) {
    throw new NotFoundError("User not found");
  }

  return {
    accountStatus: user.status || "Active",
    deletionStatus: (user as any).deletionStatus || "None",
    deletionRequestedAt: (user as any).deletionRequestedAt || null,
    isDeleted: Boolean((user as any).isDeleted),
    deletedAt: (user as any).deletedAt || null,
    retentionUntil: (user as any).retentionUntil || null,
    latestRequest: requests[0] || null,
    requests,
  };
};

export const deleteUserAccount = async (userId: string, reason = "") => {
  return requestAccountDeletion(userId, reason);
};
