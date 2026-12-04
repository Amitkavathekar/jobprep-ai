import { Types } from "mongoose";
import { UserModel } from "./user.model";
import { UserActivity } from "./user-activity.model";
import { logUserActivity } from "./user-activity.service";
import { comparePassword, hashPassword } from "../../../shared/utils/password.util";
import { BadRequestError } from "../../../errors/BadRequestError";
import { ForbiddenError } from "../../../errors/ForbiddenError";
import { NotFoundError } from "../../../errors/NotFoundError";
import { JobResume } from "../resume/resume.model";
import { ResumeVersion } from "../resume/resume-version.model";
import { ResumeSkill } from "../resume/resume-skill.model";
import { AiAnalysis } from "../ai-analysis/ai-analysis.model";
import { AtsAnalysesCombinedReport } from "../reports/ats-analysis-combined-report.model";
import { MockInterviewsReport } from "../reports/mock-interview-report.model";
import { MockInterviewSessionModel } from "../mock-interview/mock.model";
import { QuestionCategory } from "../interview-prep/question-category.model";
import { Question } from "../interview-prep/question.model";
import { StudyPlan } from "../interview-prep/study-plan.model";
import { SubscriptionModel } from "../subscriptions/subscription.model";
import { SubscriptionUsageModel } from "../subscriptions/subscription-usage.model";
import { PaymentModel } from "../payments/payment.model";
import { InvoiceModel } from "../payments/invoice.model";
import { TransactionModel } from "../payments/transaction.model";
import { SupportTicketModel } from "../../admin/support-ticket/support-ticket.model";
import {
  UserNotificationModel,
  NotificationDeliveryLogModel,
} from "../notifications/user-notification.model";
import { OtpModel } from "../auth/otp.model";

export const getAllUsers = async () => {
  const users = await UserModel.find();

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

export const deleteUserAccount = async (userId: string) => {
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

  const userObjectId = new Types.ObjectId(userId);
  const userEmail = user.email?.toLowerCase().trim();

  // Gather resume IDs so nested resume versions & mock sessions are also cleaned up
  const resumes = await JobResume.find({ user_id: userObjectId })
    .select("_id")
    .lean();
  const resumeIds = resumes.map((resume) => resume._id);

  await Promise.all([
    ...(resumeIds.length > 0
      ? [
          ResumeVersion.deleteMany({ job_resume_id: { $in: resumeIds } }),
          MockInterviewSessionModel.deleteMany({
            jobResumeId: { $in: resumeIds },
          }),
        ]
      : []),
    JobResume.deleteMany({ user_id: userObjectId }),
    ResumeSkill.deleteMany({ user_id: userObjectId }),
    AiAnalysis.deleteMany({ user_id: userObjectId }),
    AtsAnalysesCombinedReport.deleteMany({ user_id: userObjectId }),
    MockInterviewsReport.deleteMany({ user_id: userObjectId }),
    QuestionCategory.deleteMany({ user_id: userObjectId }),
    Question.deleteMany({ user_id: userObjectId }),
    StudyPlan.deleteMany({ user_id: userObjectId }),
    UserActivity.deleteMany({ user_id: userObjectId }),
    SubscriptionModel.deleteMany({ userId: userObjectId }),
    SubscriptionUsageModel.deleteMany({ userId: userObjectId }),
    PaymentModel.deleteMany({ userId: userObjectId }),
    InvoiceModel.deleteMany({ userId: userObjectId }),
    TransactionModel.deleteMany(
      userEmail
        ? { $or: [{ userId: userObjectId }, { userEmail }] }
        : { userId: userObjectId }
    ),
    SupportTicketModel.deleteMany(
      userEmail
        ? {
            $or: [
              { userId: userObjectId },
              { userId: userId.toString() },
              { userEmail },
            ],
          }
        : { $or: [{ userId: userObjectId }, { userId: userId.toString() }] }
    ),
    UserNotificationModel.deleteMany({ targetUserId: userObjectId }),
    NotificationDeliveryLogModel.deleteMany({ userId: userId.toString() }),
    ...(userEmail ? [OtpModel.deleteMany({ email: userEmail })] : []),
  ]);

  await UserModel.findByIdAndDelete(userObjectId);

  return {
    message: "Your account and all associated data have been permanently deleted.",
  };
};
