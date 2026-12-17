import { Types } from "mongoose";
import { UserModel } from "../../user/users/user.model";
import { AccountDeletionRequestModel } from "../../user/users/account-deletion-request.model";
import { SubscriptionModel } from "../../user/subscriptions/subscription.model";
import { SubscriptionUsageModel } from "../../user/subscriptions/subscription-usage.model";
import { MembershipPlanModel } from "../../user/subscriptions/membership-plan.model";
import { StatusModel } from "../../user/payments/payment-status.model";
import { PaymentModel } from "../../user/payments/payment.model";
import { TransactionModel } from "../../user/payments/transaction.model";
import { RefundModel } from "../../user/payments/refund";
import { MockInterviewsReport } from "../../user/reports/mock-interview-report.model";
import { AtsAnalysesCombinedReport } from "../../user/reports/ats-analysis-combined-report.model";
import { logAdminActivity } from "../activity-log/activity-log.service";
import { sendResetPasswordOtp } from "../../user/auth/forgot-password.service";
import { MailService } from "../../../services/mail.service";
import { createWebsiteNotificationService } from "../../user/notifications/user-notification.service";
import { logUserActivity } from "../../user/users/user-activity.service";
import { invalidateAuthUserCache } from "../../../middlewares/auth.middleware";

export interface AdminUserResponse {
  id: string;
  name: string;
  email: string;
  plan: string;
  purchasedPlan?: string;
  planExpiry?: string;
  status: "Active" | "Suspended" | "Expired" | "Deactivated" | "Deleted";
  deletionStatus?: "None" | "Pending" | "Confirmed" | "Rejected";
  retentionUntil?: string;
  deletedAt?: string;
  joined: string;
  spent: string;
  phone?: string;
  location?: string;
  mockCount?: number;
  atsCount?: number;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const ADMIN_USER_PROJECTION =
  "fullName name email plan planExpiry planAssignedAt status isDeleted suspendedUntil suspensionReason deletionStatus retentionUntil deletedAt createdAt phoneNo phone location";

/**
 * Shared loader/mapper for admin user records (supports all users or a single userId)
 */
async function loadMappedAdminUsers(targetUserId?: string): Promise<AdminUserResponse[]> {
  const hasTarget = Boolean(targetUserId && Types.ObjectId.isValid(targetUserId));
  if (targetUserId && !hasTarget) {
    return [];
  }
  const targetObjectId = hasTarget ? new Types.ObjectId(targetUserId!) : null;
  const userQuery = targetObjectId ? { _id: targetObjectId } : {};
  const userSubQuery = targetObjectId ? { userId: targetObjectId } : {};

  const usersPromise = UserModel.find(userQuery)
    .select(ADMIN_USER_PROJECTION)
    .sort({ createdAt: -1 })
    .lean();

  const subsPromise = SubscriptionModel.find(userSubQuery)
    .select("userId subscriptionId membershipPlanId startDate expiryDate createdAt")
    .populate("membershipPlanId", "name")
    .sort({ startDate: -1, createdAt: -1 })
    .lean()
    .catch((err) => {
      console.warn("Could not query subscriptions:", err);
      return [] as any[];
    });

  const paymentsPromise = PaymentModel.find(userSubQuery)
    .select("userId subscriptionId paidAt createdAt")
    .populate({
      path: "subscriptionId",
      select: "membershipPlanId expiryDate",
      populate: { path: "membershipPlanId", select: "name" },
    })
    .sort({ paidAt: -1, createdAt: -1 })
    .lean()
    .catch((err) => {
      console.warn("Could not query payments:", err);
      return [] as any[];
    });

  // For single user detail, also match transactions by email after loading user
  const txnsPromise = targetObjectId
    ? Promise.resolve([] as any[])
    : TransactionModel.find({ status: "Success" })
        .select("userId userEmail amount planId planName completedAt createdAt")
        .populate("planId", "name")
        .sort({ completedAt: -1, createdAt: -1 })
        .lean()
        .catch((err) => {
          console.warn("Could not query transactions:", err);
          return [] as any[];
        });

  const mockAggPromise = MockInterviewsReport.aggregate([
    ...(targetObjectId ? [{ $match: { user_id: targetObjectId } }] : []),
    { $group: { _id: "$user_id", count: { $sum: 1 } } },
  ]).catch((err) => {
    console.warn("Could not aggregate mock interview reports:", err);
    return [] as any[];
  });

  const atsAggPromise = AtsAnalysesCombinedReport.aggregate([
    ...(targetObjectId ? [{ $match: { user_id: targetObjectId } }] : []),
    { $group: { _id: "$user_id", count: { $sum: 1 } } },
  ]).catch((err) => {
    console.warn("Could not aggregate ATS reports:", err);
    return [] as any[];
  });

  const [users, subscriptions, payments, initialTxns, mockAgg, atsAgg] = await Promise.all([
    usersPromise,
    subsPromise,
    paymentsPromise,
    txnsPromise,
    mockAggPromise,
    atsAggPromise,
  ]);

  let transactions = initialTxns;
  if (targetObjectId && users.length > 0) {
    const email = (users[0] as any).email?.toLowerCase()?.trim();
    transactions = await TransactionModel.find({
      status: "Success",
      ...(email
        ? { $or: [{ userId: targetObjectId }, { userEmail: new RegExp(`^${escapeRegex(email)}$`, "i") }] }
        : { userId: targetObjectId }),
    })
      .select("userId userEmail amount planId planName completedAt createdAt")
      .populate("planId", "name")
      .sort({ completedAt: -1, createdAt: -1 })
      .lean()
      .catch((err) => {
        console.warn("Could not query transactions:", err);
        return [] as any[];
      });
  }

  const subMap = new Map<string, any>();
  const purchasedSubMap = new Map<string, any>();
  for (const sub of subscriptions) {
    if (sub.userId) {
      const uid = sub.userId.toString();
      if (!subMap.has(uid)) {
        subMap.set(uid, sub);
      }
      if (
        typeof sub.subscriptionId === "string" &&
        sub.subscriptionId.startsWith("SUB-pay_") &&
        !purchasedSubMap.has(uid)
      ) {
        purchasedSubMap.set(uid, sub);
      }
    }
  }

  // Load verified payments sorted newest first to resolve the user's actual purchased plan
  const purchasedPaymentMap = new Map<
    string,
    { planName: string; paidAt?: Date; expiryDate?: Date }
  >();
  for (const pay of payments as any[]) {
    const uid = pay.userId ? pay.userId.toString() : "";
    if (!uid || purchasedPaymentMap.has(uid)) continue;
    const subDoc = pay.subscriptionId;
    const planName = subDoc?.membershipPlanId?.name;
    if (planName) {
      purchasedPaymentMap.set(uid, {
        planName,
        paidAt: pay.paidAt || pay.createdAt,
        expiryDate: subDoc?.expiryDate,
      });
    }
  }

  const spentMap = new Map<string, number>();
  const purchasedTxnByUserId = new Map<string, { planName: string; paidAt?: Date }>();
  const purchasedTxnByEmail = new Map<string, { planName: string; paidAt?: Date }>();

  for (const txn of transactions as any[]) {
    const emailKey = txn.userEmail?.toLowerCase()?.trim();
    if (emailKey) {
      spentMap.set(emailKey, (spentMap.get(emailKey) || 0) + (txn.amount || 0));
    }

    const resolvedTxnPlanName = txn.planId?.name || txn.planName;
    const isRealPlan =
      resolvedTxnPlanName &&
      resolvedTxnPlanName !== "Membership Plan" &&
      resolvedTxnPlanName !== "Candidate Refund";

    if (isRealPlan) {
      const paidAt = txn.completedAt || txn.createdAt;
      const uid = txn.userId ? txn.userId.toString() : "";
      if (uid && !purchasedTxnByUserId.has(uid)) {
        purchasedTxnByUserId.set(uid, { planName: resolvedTxnPlanName, paidAt });
      }
      if (emailKey && !purchasedTxnByEmail.has(emailKey)) {
        purchasedTxnByEmail.set(emailKey, { planName: resolvedTxnPlanName, paidAt });
      }
    }
  }

  const mockCountMap = new Map<string, number>();
  for (const item of mockAgg) {
    if (item._id) {
      mockCountMap.set(item._id.toString(), item.count);
    }
  }

  const atsCountMap = new Map<string, number>();
  for (const item of atsAgg) {
    if (item._id) {
      atsCountMap.set(item._id.toString(), item.count);
    }
  }

  return users.map((u: any) => {
    const id = u._id.toString();
    const emailKey = u.email?.toLowerCase()?.trim();
    const sub = subMap.get(id);
    const purchasedSub = purchasedSubMap.get(id);

    const purchasedRecord =
      purchasedPaymentMap.get(id) ||
      purchasedTxnByUserId.get(id) ||
      (emailKey ? purchasedTxnByEmail.get(emailKey) : undefined) ||
      (purchasedSub?.membershipPlanId?.name
        ? {
            planName: purchasedSub.membershipPlanId.name,
            paidAt: purchasedSub.startDate || purchasedSub.createdAt,
            expiryDate: purchasedSub.expiryDate,
          }
        : undefined);

    const purchasedPlan = purchasedRecord?.planName || undefined;
    const purchasedAt = purchasedRecord?.paidAt
      ? new Date(purchasedRecord.paidAt).getTime()
      : 0;
    const adminAssignedAt = u.planAssignedAt
      ? new Date(u.planAssignedAt).getTime()
      : 0;

    // Prefer the user's actual purchased plan unless an admin explicitly updated it after purchase
    let plan = "None";
    if (purchasedPlan && (!adminAssignedAt || purchasedAt >= adminAssignedAt)) {
      plan = purchasedPlan;
    } else if (u.plan && u.plan !== "None" && u.plan !== "Free") {
      plan = u.plan;
    } else if (sub?.membershipPlanId?.name) {
      plan = sub.membershipPlanId.name;
    }

    // Determine plan expiry
    let planExpiryDate =
      purchasedPlan && plan === purchasedPlan && "expiryDate" in (purchasedRecord || {})
        ? (purchasedRecord as any).expiryDate || u.planExpiry || sub?.expiryDate
        : u.planExpiry || sub?.expiryDate;
    if (plan === "None") {
      planExpiryDate = undefined;
    }
    let planExpiry: string | undefined = undefined;
    if (planExpiryDate) {
      try {
        planExpiry = new Date(planExpiryDate).toISOString().split("T")[0];
      } catch {}
    }

    // Determine status (and auto-unlock expired 24-hour suspensions)
    let status: "Active" | "Suspended" | "Expired" | "Deactivated" | "Deleted" = "Active";
    if (u.isDeleted || u.status === "Deleted") {
      status = "Deleted";
    } else if (u.status === "Suspended") {
      const suspendedUntilTime = u.suspendedUntil ? new Date(u.suspendedUntil).getTime() : NaN;
      if (Number.isFinite(suspendedUntilTime) && Date.now() >= suspendedUntilTime) {
        status = "Active";
        UserModel.updateOne(
          { _id: u._id },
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
        ).catch(() => {});
        invalidateAuthUserCache(id);
      } else {
        status = "Suspended";
      }
    } else if (u.status === "Deactivated") {
      status = "Deactivated";
    } else if (u.status === "Expired") {
      status = "Expired";
    } else if (planExpiryDate && new Date(planExpiryDate) < new Date() && plan !== "None") {
      status = "Expired";
    }

    // Joined date
    const joined = u.createdAt
      ? new Date(u.createdAt).toISOString().split("T")[0]
      : "N/A";

    // Total spent
    const totalSpent = emailKey ? spentMap.get(emailKey) || 0 : 0;
    const spent = `₹${totalSpent.toLocaleString("en-IN")}`;

    const phone = u.phoneNo || u.phone || undefined;
    const location = u.location || undefined;
    const mockCount = mockCountMap.get(id) || 0;
    const atsCount = atsCountMap.get(id) || 0;

    return {
      id,
      name: u.fullName || u.name || "Candidate",
      email: u.email,
      plan,
      purchasedPlan,
      planExpiry,
      status,
      deletionStatus: u.deletionStatus || "None",
      retentionUntil: u.retentionUntil
        ? new Date(u.retentionUntil).toISOString().split("T")[0]
        : undefined,
      deletedAt: u.deletedAt
        ? new Date(u.deletedAt).toISOString().split("T")[0]
        : undefined,
      joined,
      spent,
      phone,
      location,
      mockCount,
      atsCount,
    };
  });
}

const ADMIN_USERS_CACHE_TTL_MS = 10_000;
let cachedAdminUsers: AdminUserResponse[] | null = null;
let cachedAdminUsersExpiresAt = 0;
let inflightAdminUsersPromise: Promise<AdminUserResponse[]> | null = null;

export function invalidateAdminUsersCache(): void {
  cachedAdminUsers = null;
  cachedAdminUsersExpiresAt = 0;
  inflightAdminUsersPromise = null;
}

/**
 * Fetch all registered candidates directly from MongoDB, mapped to AdminUser
 */
export async function getAdminUsersService(): Promise<AdminUserResponse[]> {
  const now = Date.now();
  if (cachedAdminUsers && cachedAdminUsersExpiresAt > now) {
    return cachedAdminUsers;
  }
  if (inflightAdminUsersPromise) {
    return inflightAdminUsersPromise;
  }

  inflightAdminUsersPromise = loadMappedAdminUsers()
    .then((users) => {
      cachedAdminUsers = users;
      cachedAdminUsersExpiresAt = Date.now() + ADMIN_USERS_CACHE_TTL_MS;
      return users;
    })
    .finally(() => {
      inflightAdminUsersPromise = null;
    });

  return inflightAdminUsersPromise;
}

/**
 * Fetch a single candidate's details by ID
 */
export async function getAdminUserDetailService(id: string): Promise<AdminUserResponse | null> {
  const users = await loadMappedAdminUsers(id);
  return users[0] || null;
}

/**
 * Suspend or reactivate candidate account
 */
export async function suspendAdminUserService(id: string): Promise<AdminUserResponse | null> {
  const user = await UserModel.findById(id);
  if (!user) {
    return null;
  }

  const currentStatus = (user as any).status || "Active";
  if ((user as any).isDeleted || currentStatus === "Deleted") {
    throw new Error("Cannot toggle status for a deleted account.");
  }
  const newStatus = currentStatus === "Suspended" ? "Active" : "Suspended";

  await UserModel.findByIdAndUpdate(
    id,
    {
      $set:
        newStatus === "Active"
          ? {
              status: "Active",
              failedLoginAttempts: 0,
              failedOtpAttempts: 0,
              suspendedUntil: null,
              suspensionReason: "",
              autoSuspendedAt: null,
            }
          : {
              status: newStatus,
              suspensionReason: "Suspended by administrator",
              autoSuspendedAt: null,
            },
    },
    { new: true }
  );
  invalidateAuthUserCache(id);
  invalidateAdminUsersCache();

  await logAdminActivity(
    `${newStatus === "Suspended" ? "Suspended" : "Reactivated"} candidate account ${user.email}`,
    `User: ${user.email}`,
    "User Action"
  );

  return getAdminUserDetailService(id);
}

/**
 * Change a candidate's membership subscription plan
 */
export async function changeAdminUserPlanService(
  id: string,
  newPlan: string
): Promise<AdminUserResponse | null> {
  const user = await UserModel.findById(id);
  if (!user) {
    return null;
  }

  let durationMonths = 0;
  let planDoc: any = null;
  const trimmedPlan = newPlan.trim();
  const isNonePlan = trimmedPlan.toLowerCase() === "none";

  if (!isNonePlan) {
    try {
      planDoc = await MembershipPlanModel.findOne({
        name: new RegExp(`^${escapeRegex(trimmedPlan)}$`, "i"),
      });
      if (planDoc && planDoc.durationMonths) {
        durationMonths = planDoc.durationMonths;
      }
    } catch {}

    if (durationMonths === 0) {
      if (trimmedPlan.toLowerCase().includes("basic")) durationMonths = 1;
      else if (trimmedPlan.toLowerCase().includes("plus")) durationMonths = 3;
      else if (trimmedPlan.toLowerCase().includes("pro")) durationMonths = 6;
      else if (trimmedPlan.toLowerCase().includes("elite")) durationMonths = 12;
      else durationMonths = 1;
    }
  }

  const now = new Date();
  let expiryDate: Date | null = null;
  if (!isNonePlan && durationMonths > 0) {
    expiryDate = new Date(now);
    expiryDate.setMonth(expiryDate.getMonth() + durationMonths);
  }

  const resolvedPlanName = isNonePlan ? "None" : planDoc?.name || trimmedPlan;

  await UserModel.findByIdAndUpdate(
    id,
    {
      $set: {
        plan: resolvedPlanName,
        planExpiry: expiryDate,
        planAssignedAt: now,
        status: (user as any).status === "Suspended" ? "Suspended" : "Active",
      },
    },
    { new: true }
  );
  invalidateAuthUserCache(id);
  invalidateAdminUsersCache();

  if (isNonePlan) {
    try {
      await SubscriptionModel.updateMany(
        { userId: user._id, expiryDate: { $gt: now } },
        { $set: { expiryDate: now } }
      );
    } catch (subErr) {
      console.warn("Could not deactivate existing subscriptions:", subErr);
    }
  } else if (expiryDate) {
    try {
      let statusDoc = await StatusModel.findOne({ status: "Success" });
      if (!statusDoc) {
        statusDoc = await StatusModel.create({
          statusId: `STATUS-SUCCESS`,
          status: "Success",
        });
      }

      if (planDoc) {
        const subDoc = await SubscriptionModel.create({
          subscriptionId: `SUB-${Date.now()}`,
          membershipPlanId: planDoc._id,
          statusId: statusDoc._id,
          userId: user._id,
          startDate: now,
          expiryDate,
        });

        await SubscriptionUsageModel.create({
          userId: user._id,
          subscriptionId: subDoc._id,
          planName: planDoc.name,
          mockInterviewsUsed: 0,
          atsScansUsed: 0,
          aiAnalysesUsed: 0,
          resumeOptimizationsUsed: 0,
          questionBankUsed: 0,
          periodStart: now,
          periodEnd: expiryDate,
        });
      }
    } catch (subErr) {
      console.warn("Could not create subscription document:", subErr);
    }
  }

  await logAdminActivity(
    `Changed plan of ${user.fullName || user.email} to ${resolvedPlanName}`,
    `User: ${user.email}`,
    "User Action"
  );

  return getAdminUserDetailService(id);
}

/**
 * Issue refund for a candidate
 */
export async function issueAdminUserRefundService(
  id: string,
  amount: string
): Promise<{ success: boolean; message: string }> {
  const user = await UserModel.findById(id);
  if (!user) {
    throw new Error("Candidate user not found");
  }

  const numericAmount = Math.max(0, parseInt(amount.replace(/[^0-9]/g, ""), 10) || 0);

  // Check for existing transaction to mark refunded
  try {
    const txn = await TransactionModel.findOne({
      $or: [{ userEmail: user.email }, { userName: user.fullName }],
      status: "Success",
    }).sort({ createdAt: -1 });

    if (txn) {
      txn.status = "Refunded";
      txn.reason = `Admin issued refund of ₹${numericAmount || txn.amount}`;
      await txn.save();
    } else {
      // Record a new refunded transaction entry
      let statusDoc = await StatusModel.findOne({ status: "Refunded" });
      if (!statusDoc) {
        statusDoc = await StatusModel.create({
          statusId: `STATUS-REFUNDED`,
          status: "Refunded",
        });
      }

      await TransactionModel.create({
        transactionId: `TXN-REF-${Date.now()}`,
        statusId: statusDoc._id,
        status: "Refunded",
        planName: (user as any).plan || "Candidate Refund",
        userName: user.fullName || "Candidate",
        userEmail: user.email,
        amount: numericAmount,
        reason: "Admin manual refund",
        completedAt: new Date(),
      });
    }

    // Also record in RefundModel
    await RefundModel.create({
      refundId: `REF-${Date.now()}`,
      paymentId: new Types.ObjectId(),
      userId: user._id,
      statusId: new Types.ObjectId(),
      refundAmount: numericAmount,
      reason: "Admin initiated refund",
      refundTransactionId: `TXN-REF-${Date.now()}`,
    });
  } catch (err) {
    console.warn("Could not save refund record:", err);
  }

  await logAdminActivity(
    `Issued refund of ${amount} to ${user.fullName || user.email}`,
    `User: ${user.email}`,
    "User Action"
  );
  invalidateAdminUsersCache();

  return {
    success: true,
    message: `Refund of ${amount} issued successfully to ${user.fullName || user.email}`,
  };
}

/**
 * Reset password workflow for candidate
 */
export async function resetAdminUserPasswordService(
  id: string
): Promise<{ success: boolean; message: string }> {
  const user = await UserModel.findById(id);
  if (!user) {
    throw new Error("Candidate user not found");
  }

  await sendResetPasswordOtp({ email: user.email });

  await logAdminActivity(
    `Reset password for candidate ${user.fullName || user.email}`,
    `User: ${user.email}`,
    "User Action"
  );

  return {
    success: true,
    message: `Password reset link / OTP emailed to ${user.email}`,
  };
}

/**
 * List all account deletion requests (Pending, Confirmed, Rejected)
 */
export async function getAdminDeletionRequestsService() {
  const requests = await AccountDeletionRequestModel.find()
    .select("-history")
    .sort({ requestedAt: -1, createdAt: -1 })
    .lean();

  const pendingCount = requests.filter((r: any) => r.status === "Pending").length;
  return {
    requests: requests.map((r: any) => ({
      ...r,
      id: String(r._id),
      userId: String(r.userId),
    })),
    pendingCount,
  };
}

function buildDeletionRequestLookup(requestId: string) {
  return Types.ObjectId.isValid(requestId)
    ? { $or: [{ requestId }, { _id: new Types.ObjectId(requestId) }] }
    : { requestId };
}

/**
 * Confirm account deletion (soft deletion + 5-year retention policy + confirmation email)
 */
export async function confirmDeletionRequestService(
  requestId: string,
  adminNote = "",
  adminEmail = "System Admin"
) {
  const request = await AccountDeletionRequestModel.findOne(
    buildDeletionRequestLookup(requestId)
  );
  if (!request) {
    throw new Error("Deletion request not found");
  }
  if (request.status !== "Pending") {
    throw new Error(`Deletion request has already been ${request.status.toLowerCase()}.`);
  }

  const now = new Date();
  const retentionUntil = new Date(now);
  retentionUntil.setFullYear(retentionUntil.getFullYear() + 5);
  const cleanNote = typeof adminNote === "string" ? adminNote.trim().slice(0, 500) : "";

  const user = await UserModel.findByIdAndUpdate(
    request.userId,
    {
      $set: {
        status: "Deleted",
        isDeleted: true,
        deletedAt: now,
        retentionUntil,
        deletionStatus: "Confirmed",
      },
    },
    { new: true }
  );
  invalidateAuthUserCache(String(request.userId));
  invalidateAdminUsersCache();

  // Expire active subscriptions cleanly while retaining all records for 5 years
  await SubscriptionModel.updateMany(
    { userId: request.userId, status: { $ne: "Expired" } },
    { $set: { status: "Expired" } }
  ).catch((err) => console.warn("[DeletionConfirm] Subscription expire failed:", err));

  const recipientEmail = (user?.email || request.userEmail || "").trim();
  let confirmationEmailSent = false;
  if (recipientEmail) {
    try {
      const mailResult = await MailService.sendAccountDeletionConfirmedEmail({
        to: recipientEmail,
        candidateName: user?.fullName || request.userName || "Candidate",
        requestId: request.requestId,
        deletedAt: now,
        retentionUntil,
        adminNote: cleanNote,
      });
      confirmationEmailSent = Boolean(
        mailResult?.success && mailResult?.messageId !== "mock-message-id"
      );
    } catch (err) {
      console.warn("[DeletionConfirm] Failed confirmation email:", err);
    }
  }

  request.status = "Confirmed";
  request.reviewedAt = now;
  request.reviewedBy = adminEmail;
  request.adminNote = cleanNote;
  request.retentionExpiresAt = retentionUntil;
  request.confirmationEmailSent = confirmationEmailSent;
  if (confirmationEmailSent) {
    request.confirmationEmailSentAt = now;
  }
  request.history.push({
    status: "Confirmed",
    action: "Account deletion confirmed by admin (5-year data retention activated)",
    actor: "admin",
    actorLabel: adminEmail,
    note:
      cleanNote ||
      `Soft deleted on ${now.toISOString().split("T")[0]}; retained until ${retentionUntil.toISOString().split("T")[0]}`,
    timestamp: now,
  });

  await request.save();

  await Promise.all([
    logUserActivity(
      String(request.userId),
      "security",
      "Account deletion confirmed",
      `Request ${request.requestId} confirmed by admin. Data retained until ${retentionUntil.toISOString().split("T")[0]}.`
    ),
    logAdminActivity(
      `Confirmed soft deletion (${request.requestId}) for ${request.userEmail} with 5-year retention until ${retentionUntil.toISOString().split("T")[0]}`,
      `User: ${request.userEmail}`,
      "User Action"
    ),
  ]);

  return {
    request: {
      ...request.toObject(),
      id: String(request._id),
      userId: String(request.userId),
    },
    confirmationEmailSent,
    message: confirmationEmailSent
      ? `Account deleted for ${recipientEmail}. Confirmation email sent to the user and data retained for 5 years until ${retentionUntil.toISOString().split("T")[0]}.`
      : `Account deleted for ${recipientEmail}, but the confirmation email could not be delivered. Data retained for 5 years until ${retentionUntil.toISOString().split("T")[0]}.`,
  };
}

/**
 * Reject account deletion request (keep account active + notify user)
 */
export async function rejectDeletionRequestService(
  requestId: string,
  adminNote = "",
  adminEmail = "System Admin"
) {
  const request = await AccountDeletionRequestModel.findOne(
    buildDeletionRequestLookup(requestId)
  );
  if (!request) {
    throw new Error("Deletion request not found");
  }
  if (request.status !== "Pending") {
    throw new Error(`Deletion request has already been ${request.status.toLowerCase()}.`);
  }

  const now = new Date();
  const cleanNote = typeof adminNote === "string" ? adminNote.trim().slice(0, 500) : "";

  const user = await UserModel.findByIdAndUpdate(
    request.userId,
    {
      $set: {
        status: "Active",
        isDeleted: false,
        deletionStatus: "Rejected",
      },
    },
    { new: true }
  );
  invalidateAuthUserCache(String(request.userId));
  invalidateAdminUsersCache();

  request.status = "Rejected";
  request.reviewedAt = now;
  request.reviewedBy = adminEmail;
  request.adminNote = cleanNote;
  request.history.push({
    status: "Rejected",
    action: "Account deletion request rejected by admin (account kept active)",
    actor: "admin",
    actorLabel: adminEmail,
    note: cleanNote || "Account remains active",
    timestamp: now,
  });

  await request.save();

  await Promise.all([
    createWebsiteNotificationService({
      ruleId: "notif-sys-account-deletion",
      type: "system",
      title: "Account Deletion Request Rejected",
      message: `Your account deletion request (${request.requestId}) was reviewed and rejected by the administrator. Your account remains active.${
        cleanNote ? ` Note: ${cleanNote}` : ""
      }`,
      audience: "user",
      targetUserId: String(request.userId),
      metadata: {
        requestId: request.requestId,
        status: "Rejected",
      },
    }).catch((err) => console.warn("[DeletionReject] Website notification failed:", err)),
    MailService.sendAccountDeletionRejectedEmail({
      to: request.userEmail,
      candidateName: user?.fullName || request.userName || "Candidate",
      requestId: request.requestId,
      adminNote: cleanNote,
    }).catch((err) => console.warn("[DeletionReject] Email notification failed:", err)),
    logUserActivity(
      String(request.userId),
      "security",
      "Account deletion request rejected",
      `Request ${request.requestId} was rejected by admin; account remains active.`
    ),
    logAdminActivity(
      `Rejected account deletion request (${request.requestId}) for ${request.userEmail}; account kept active`,
      `User: ${request.userEmail}`,
      "User Action"
    ),
  ]);

  return {
    request: {
      ...request.toObject(),
      id: String(request._id),
      userId: String(request.userId),
    },
    message: `Deletion request ${request.requestId} rejected. ${request.userEmail}'s account remains active and the user has been notified.`,
  };
}
