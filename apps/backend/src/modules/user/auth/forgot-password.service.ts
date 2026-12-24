import { randomInt } from "crypto";
import { UserModel } from "../users/user.model";
import { OtpModel } from "./otp.model";
import { MailService } from "../../../services/mail.service";
import { BadRequestError } from "../../../errors/BadRequestError";
import { ForbiddenError } from "../../../errors/ForbiddenError";
import { NotFoundError } from "../../../errors/NotFoundError";
import { hashPassword } from "../../../shared/utils/password.util";
import { ResetPasswordInput, SendOtpInput, VerifyOtpInput } from "./forgot-password.types";
import {
  buildSuspensionMessage,
  recordFailedAuthAttempt,
  resetFailedAuthAttempts,
  resolveAndAutoUnlockSuspension,
} from "./account-lock.util";
import {
  buildDeletionPendingMessage,
  isDeletionPendingUser,
  isPermanentlyDeletedUser,
} from "../users/account-lifecycle.service";

const OTP_REGEX = /^\d{6}$/;
const MAX_OTP_RECORD_ATTEMPTS = 5;

const PASSWORD_RESET_PURPOSE_FILTER = {
  $or: [{ purpose: "password_reset" }, { purpose: { $exists: false } }],
};

export const sendResetPasswordOtp = async (data: SendOtpInput) => {
  const email = data.email?.toLowerCase().trim();

  if (!email || !email.includes("@")) {
    throw new BadRequestError("Please provide a valid email address");
  }

  const user = await UserModel.findOne({ email });
  if (!user) {
    throw new NotFoundError("No account found with this email address");
  }
  if (isPermanentlyDeletedUser(user)) {
    throw new BadRequestError("This account has been permanently deleted and can no longer be accessed.");
  }
  if (isDeletionPendingUser(user)) {
    throw new ForbiddenError(
      buildDeletionPendingMessage((user as any).scheduledDeletionAt)
    );
  }

  const suspensionState = await resolveAndAutoUnlockSuspension(user);
  if (suspensionState.isSuspended) {
    throw new ForbiddenError(
      buildSuspensionMessage(suspensionState.suspendedUntil, suspensionState.reason)
    );
  }

  // Generate cryptographically secure 6-digit numeric OTP
  const otp = randomInt(100000, 1000000).toString();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes expiry

  // Remove existing password reset OTPs for this email to avoid duplicates
  await OtpModel.deleteMany({ email, ...PASSWORD_RESET_PURPOSE_FILTER });

  // Store new OTP
  await OtpModel.create({
    email,
    otp,
    purpose: "password_reset",
    attempts: 0,
    expiresAt,
  });

  // Send email via Nodemailer (throws if email service isn't configured or delivery fails)
  try {
    await MailService.sendPasswordResetOtp(email, otp);
  } catch (err) {
    await OtpModel.deleteMany({ email, ...PASSWORD_RESET_PURPOSE_FILTER });
    throw err;
  }

  return {
    email,
    message: "Verification code sent to your email",
  };
};

export const verifyResetOtp = async (data: VerifyOtpInput) => {
  const email = data.email?.toLowerCase().trim();
  const otp = data.otp?.trim();

  if (!email || !OTP_REGEX.test(otp)) {
    throw new BadRequestError("Email and a valid 6-digit numeric verification code are required");
  }

  const user = await UserModel.findOne({ email });
  if (user) {
    if ((user as any).isDeleted || user.status === "Deleted") {
      throw new BadRequestError("This account has been deleted and can no longer be accessed.");
    }
    const suspensionState = await resolveAndAutoUnlockSuspension(user);
    if (suspensionState.isSuspended) {
      throw new ForbiddenError(
        buildSuspensionMessage(suspensionState.suspendedUntil, suspensionState.reason)
      );
    }
  }

  const existingOtp = await OtpModel.findOne({
    email,
    otp,
    ...PASSWORD_RESET_PURPOSE_FILTER,
    expiresAt: { $gt: new Date() },
  });

  if (!existingOtp) {
    const activeOtpRecord = await OtpModel.findOne({
      email,
      ...PASSWORD_RESET_PURPOSE_FILTER,
      expiresAt: { $gt: new Date() },
    });
    if (activeOtpRecord) {
      activeOtpRecord.attempts = (Number(activeOtpRecord.attempts) || 0) + 1;
      if (activeOtpRecord.attempts >= MAX_OTP_RECORD_ATTEMPTS) {
        await OtpModel.deleteMany({ email, ...PASSWORD_RESET_PURPOSE_FILTER });
      } else {
        await activeOtpRecord.save();
      }
    }
    if (user) {
      const attemptResult = await recordFailedAuthAttempt(user, "otp");
      if (attemptResult.suspended && attemptResult.message) {
        await OtpModel.deleteMany({ email });
        throw new ForbiddenError(attemptResult.message);
      }
      throw new BadRequestError(
        `Invalid or expired verification code. ${attemptResult.remainingAttempts} attempt${attemptResult.remainingAttempts === 1 ? "" : "s"} remaining before 1-day account suspension.`
      );
    }
    throw new BadRequestError("Invalid or expired verification code");
  }

  if (user) {
    await resetFailedAuthAttempts(user, ["otp"]);
  }

  return {
    valid: true,
    message: "Verification code verified successfully",
  };
};

export const resetPassword = async (data: ResetPasswordInput) => {
  const email = data.email?.toLowerCase().trim();
  const otp = data.otp?.trim();
  const newPassword = data.newPassword;
  const confirmPassword = data.confirmPassword;

  if (!email || !OTP_REGEX.test(otp) || !newPassword) {
    throw new BadRequestError("Email, a valid 6-digit verification code, and new password are required");
  }

  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    throw new BadRequestError("Passwords do not match");
  }

  if (
    newPassword.length < 8 ||
    !/[A-Z]/.test(newPassword) ||
    !/[0-9]/.test(newPassword)
  ) {
    throw new BadRequestError(
      "Password must be at least 8 characters and include at least one uppercase letter and one number"
    );
  }

  // Find user
  const user = await UserModel.findOne({ email });
  if (!user) {
    throw new NotFoundError("User account not found");
  }
  if (isPermanentlyDeletedUser(user)) {
    throw new BadRequestError("This account has been permanently deleted and can no longer be accessed.");
  }
  if (isDeletionPendingUser(user)) {
    throw new ForbiddenError(
      buildDeletionPendingMessage((user as any).scheduledDeletionAt)
    );
  }

  const suspensionState = await resolveAndAutoUnlockSuspension(user);
  if (suspensionState.isSuspended) {
    throw new ForbiddenError(
      buildSuspensionMessage(suspensionState.suspendedUntil, suspensionState.reason)
    );
  }

  // Verify OTP
  const existingOtp = await OtpModel.findOne({
    email,
    otp,
    ...PASSWORD_RESET_PURPOSE_FILTER,
    expiresAt: { $gt: new Date() },
  });

  if (!existingOtp) {
    const activeOtpRecord = await OtpModel.findOne({
      email,
      ...PASSWORD_RESET_PURPOSE_FILTER,
      expiresAt: { $gt: new Date() },
    });
    if (activeOtpRecord) {
      activeOtpRecord.attempts = (Number(activeOtpRecord.attempts) || 0) + 1;
      if (activeOtpRecord.attempts >= MAX_OTP_RECORD_ATTEMPTS) {
        await OtpModel.deleteMany({ email, ...PASSWORD_RESET_PURPOSE_FILTER });
      } else {
        await activeOtpRecord.save();
      }
    }
    const attemptResult = await recordFailedAuthAttempt(user, "otp");
    if (attemptResult.suspended && attemptResult.message) {
      await OtpModel.deleteMany({ email });
      throw new ForbiddenError(attemptResult.message);
    }
    throw new BadRequestError(
      `Invalid or expired verification code. ${attemptResult.remainingAttempts} attempt${attemptResult.remainingAttempts === 1 ? "" : "s"} remaining before 1-day account suspension.`
    );
  }

  // Hash new password, reset failed attempt counters, and update user
  const passwordHash = await hashPassword(newPassword);
  user.passwordHash = passwordHash;
  (user as any).failedLoginAttempts = 0;
  (user as any).failedOtpAttempts = 0;
  await user.save();

  // Delete used OTP
  await OtpModel.deleteMany({ email, ...PASSWORD_RESET_PURPOSE_FILTER });

  return {
    success: true,
    message: "Password has been successfully reset",
  };
};

