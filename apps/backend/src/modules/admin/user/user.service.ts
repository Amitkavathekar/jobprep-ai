import { Types } from "mongoose";
import { UserModel } from "../../user/users/user.model";
import { SubscriptionModel } from "../../user/subscriptions/subscription.model";
import { SubscriptionUsageModel } from "../../user/subscriptions/subscription-usage.model";
import { MembershipPlanModel } from "../../user/subscriptions/membership-plan.model";
import { StatusModel } from "../../user/payments/payment-status.model";
import { TransactionModel } from "../../user/payments/transaction.model";
import { RefundModel } from "../../user/payments/refund";
import { MockInterviewsReport } from "../../user/reports/mock-interview-report.model";
import { AtsAnalysesCombinedReport } from "../../user/reports/ats-analysis-combined-report.model";
import { logAdminActivity } from "../activity-log/activity-log.service";
import { sendResetPasswordOtp } from "../../user/auth/forgot-password.service";

export interface AdminUserResponse {
  id: string;
  name: string;
  email: string;
  plan: string;
  planExpiry?: string;
  status: "Active" | "Suspended" | "Expired";
  joined: string;
  spent: string;
  phone?: string;
  location?: string;
  mockCount?: number;
  atsCount?: number;
}

/**
 * Fetch all registered candidates directly from MongoDB, mapped to AdminUser
 */
export async function getAdminUsersService(): Promise<AdminUserResponse[]> {
  const users = await UserModel.find().sort({ createdAt: -1 }).lean();

  // Load subscriptions to attach active plans
  let subscriptions: any[] = [];
  try {
    subscriptions = await SubscriptionModel.find().populate("membershipPlanId").lean();
  } catch (err) {
    console.warn("Could not query subscriptions:", err);
  }

  const subMap = new Map<string, any>();
  for (const sub of subscriptions) {
    if (sub.userId) {
      subMap.set(sub.userId.toString(), sub);
    }
  }

  // Load transactions to calculate actual total spent per user
  let transactions: any[] = [];
  try {
    transactions = await TransactionModel.find({ status: "Success" }).lean();
  } catch (err) {
    console.warn("Could not query transactions:", err);
  }

  const spentMap = new Map<string, number>();
  for (const txn of transactions) {
    const emailKey = txn.userEmail?.toLowerCase()?.trim();
    if (emailKey) {
      spentMap.set(emailKey, (spentMap.get(emailKey) || 0) + (txn.amount || 0));
    }
  }

  // Aggregate mock interview counts per candidate
  const mockCountMap = new Map<string, number>();
  try {
    const mockAgg = await MockInterviewsReport.aggregate([
      { $group: { _id: "$user_id", count: { $sum: 1 } } },
    ]);
    for (const item of mockAgg) {
      if (item._id) {
        mockCountMap.set(item._id.toString(), item.count);
      }
    }
  } catch (err) {
    console.warn("Could not aggregate mock interview reports:", err);
  }

  // Aggregate ATS analysis reports per candidate
  const atsCountMap = new Map<string, number>();
  try {
    const atsAgg = await AtsAnalysesCombinedReport.aggregate([
      { $group: { _id: "$user_id", count: { $sum: 1 } } },
    ]);
    for (const item of atsAgg) {
      if (item._id) {
        atsCountMap.set(item._id.toString(), item.count);
      }
    }
  } catch (err) {
    console.warn("Could not aggregate ATS reports:", err);
  }

  return users.map((u: any) => {
    const id = u._id.toString();
    const sub = subMap.get(id);

    // Determine plan
    let plan = u.plan || "None";
    if (plan === "None" && sub?.membershipPlanId) {
      plan = sub.membershipPlanId.name || "None";
    }

    // Determine plan expiry
    let planExpiryDate = u.planExpiry || sub?.expiryDate;
    let planExpiry: string | undefined = undefined;
    if (planExpiryDate) {
      try {
        planExpiry = new Date(planExpiryDate).toISOString().split("T")[0];
      } catch {}
    }

    // Determine status
    let status: "Active" | "Suspended" | "Expired" = "Active";
    if (u.status === "Suspended") {
      status = "Suspended";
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
    const emailKey = u.email?.toLowerCase()?.trim();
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
      planExpiry,
      status,
      joined,
      spent,
      phone,
      location,
      mockCount,
      atsCount,
    };
  });
}

/**
 * Fetch a single candidate's details by ID
 */
export async function getAdminUserDetailService(id: string): Promise<AdminUserResponse | null> {
  const users = await getAdminUsersService();
  return users.find((u) => u.id === id) || null;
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
  const newStatus = currentStatus === "Suspended" ? "Active" : "Suspended";

  await UserModel.findByIdAndUpdate(
    id,
    { $set: { status: newStatus } },
    { new: true }
  );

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
  try {
    const foundPlan = await MembershipPlanModel.findOne({
      name: new RegExp(`^${newPlan}$`, "i"),
    });
    if (foundPlan && foundPlan.durationMonths) {
      durationMonths = foundPlan.durationMonths;
    }
  } catch {}

  if (durationMonths === 0) {
    if (newPlan.toLowerCase().includes("basic") || newPlan === "Basic") durationMonths = 1;
    else if (newPlan.toLowerCase().includes("plus") || newPlan === "Plus") durationMonths = 3;
    else if (newPlan.toLowerCase().includes("pro") || newPlan === "Pro") durationMonths = 6;
    else if (newPlan.toLowerCase().includes("elite") || newPlan === "Elite") durationMonths = 12;
  }

  let expiryDate: Date | null = null;
  if (durationMonths > 0) {
    expiryDate = new Date();
    expiryDate.setMonth(expiryDate.getMonth() + durationMonths);
  }

  await UserModel.findByIdAndUpdate(
    id,
    {
      $set: {
        plan: newPlan,
        planExpiry: expiryDate,
        status: "Active",
      },
    },
    { new: true }
  );

  // Update or create subscription document if plan is not "None"
  if (newPlan !== "None" && expiryDate) {
    try {
      const planDoc = await MembershipPlanModel.findOne({
        name: new RegExp(`^${newPlan}$`, "i"),
      });

      let statusDoc = await StatusModel.findOne({ status: "Success" });
      if (!statusDoc) {
        statusDoc = await StatusModel.create({
          statusId: `STATUS-SUCCESS`,
          status: "Success",
        });
      }

      if (planDoc) {
        const now = new Date();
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
    `Changed plan of ${user.fullName || user.email} to ${newPlan}`,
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
