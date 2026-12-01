import crypto from "crypto";
import { razorpayInstance } from "../../../config/razorpay";
import { ENV } from "../../../config/env";
import { TransactionModel } from "./transaction.model";
import { PaymentModel } from "./payment.model";
import { StatusModel } from "./payment-status.model";
import { MembershipPlanModel } from "../subscriptions/membership-plan.model";
import { SubscriptionModel } from "../subscriptions/subscription.model";
import { SubscriptionUsageModel } from "../subscriptions/subscription-usage.model";
import { UserModel } from "../users/user.model";
import { CouponModel } from "../../admin/coupon/coupon.model";
import { logAdminActivity } from "../../admin/activity-log/activity-log.service";

async function getOrCreateStatus(statusName: "Pending" | "Success" | "Failed" | "Refunded") {
  let statusDoc = await StatusModel.findOne({ status: statusName });
  if (!statusDoc) {
    statusDoc = await StatusModel.create({
      statusId: `STATUS_${statusName.toUpperCase()}`,
      status: statusName,
    });
  }
  return statusDoc;
}

export interface CreateOrderParams {
  userId: string;
  planId: string;
  couponCode?: string;
}

export interface VerifyPaymentParams {
  userId: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  planId: string;
  couponCode?: string;
}

export async function createRazorpayOrderService({
  userId,
  planId,
  couponCode,
}: CreateOrderParams) {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw new Error("User not found");
  }

  // Find membership plan by id or membershipPlanId
  const plan = await MembershipPlanModel.findOne({
    $or: [
      { _id: planId.match(/^[0-9a-fA-F]{24}$/) ? planId : null },
      { membershipPlanId: planId },
    ],
  });

  if (!plan) {
    throw new Error("Membership plan not found");
  }

  let finalPrice = plan.sellingPrice;

  // Validate coupon if provided
  if (couponCode && couponCode.trim()) {
    const cleanCode = couponCode.trim().toUpperCase();
    const coupon = await CouponModel.findOne({ code: cleanCode });

    if (coupon && coupon.status === "Active") {
      const isApplicable =
        coupon.applicablePlans.includes("All Plans") ||
        coupon.applicablePlans.includes(plan.name);

      if (isApplicable) {
        if (coupon.discountType === "Percentage") {
          finalPrice = Math.max(0, finalPrice - (finalPrice * coupon.discountValue) / 100);
        } else {
          finalPrice = Math.max(0, finalPrice - coupon.discountValue);
        }
      }
    }
  }

  const amountInPaise = Math.max(100, Math.round(finalPrice * 100));
  const receipt = `rcpt_${Date.now().toString().slice(-8)}_${userId.slice(-4)}`;

  const order = await razorpayInstance.orders.create({
    amount: amountInPaise,
    currency: "INR",
    receipt,
    notes: {
      userId: user._id.toString(),
      planId: plan._id.toString(),
      planName: plan.name,
      couponCode: couponCode || "",
    },
  });

  const pendingStatus = await getOrCreateStatus("Pending");
  const txnId = `TXN-${Date.now()}`;

  await TransactionModel.create({
    transactionId: txnId,
    gatewayTransactionId: order.id,
    amount: finalPrice,
    planName: plan.name,
    userName: user.fullName || "Candidate",
    userEmail: user.email,
    gatewayName: "Razorpay",
    status: "Pending",
    statusId: pendingStatus._id,
    attemptNumber: 1,
  });

  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: ENV.RAZORPAY_KEY_ID,
    planName: plan.name,
    transactionId: txnId,
    finalPrice,
  };
}

export async function verifyRazorpayPaymentService({
  userId,
  razorpay_order_id,
  razorpay_payment_id,
  razorpay_signature,
  planId,
  couponCode,
}: VerifyPaymentParams) {
  const generatedSignature = crypto
    .createHmac("sha256", ENV.RAZORPAY_KEY_SECRET)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest("hex");

  const isValid = generatedSignature === razorpay_signature;

  const transaction = await TransactionModel.findOne({
    gatewayTransactionId: razorpay_order_id,
  });

  if (!isValid) {
    const failedStatus = await getOrCreateStatus("Failed");
    if (transaction) {
      transaction.status = "Failed";
      transaction.statusId = failedStatus._id;
      transaction.failureReason = "Signature verification failed";
      await transaction.save();
    }
    throw new Error("Invalid payment signature");
  }

  const plan = await MembershipPlanModel.findOne({
    $or: [
      { _id: planId.match(/^[0-9a-fA-F]{24}$/) ? planId : null },
      { membershipPlanId: planId },
    ],
  });

  if (!plan) {
    throw new Error("Plan not found");
  }

  const successStatus = await getOrCreateStatus("Success");

  // 1. Update Transaction
  if (transaction) {
    transaction.status = "Success";
    transaction.statusId = successStatus._id;
    transaction.gatewayTransactionId = razorpay_payment_id;
    transaction.completedAt = new Date();
    await transaction.save();
  }

  // Calculate Subscription Expiry
  const startDate = new Date();
  const expiryDate = new Date();
  expiryDate.setMonth(expiryDate.getMonth() + (plan.durationMonths || 1));

  // 2. Create Subscription
  const subscription = await SubscriptionModel.create({
    subscriptionId: `SUB-${Date.now()}`,
    membershipPlanId: plan._id,
    statusId: successStatus._id,
    userId,
    startDate,
    expiryDate,
  });

  // Check coupon usage
  let couponDoc = null;
  if (couponCode && couponCode.trim()) {
    couponDoc = await CouponModel.findOneAndUpdate(
      { code: couponCode.trim().toUpperCase() },
      { $inc: { timesUsed: 1 } },
      { new: true }
    );
  }

  // 3. Create Payment record
  await PaymentModel.create({
    paymentId: razorpay_payment_id,
    transactionId: transaction?._id,
    userId,
    subscriptionId: subscription._id,
    couponId: couponDoc?._id,
    gatewayName: "Razorpay",
    statusId: successStatus._id,
    paidAt: new Date(),
  });

  // 4. Update User Profile
  await UserModel.findByIdAndUpdate(userId, {
    plan: plan.name,
    planExpiry: expiryDate,
    status: "Active",
  });

  // 4b. Initialize fresh usage record for the new subscription period
  await SubscriptionUsageModel.create({
    userId,
    subscriptionId: subscription._id,
    planName: plan.name,
    mockInterviewsUsed: 0,
    atsScansUsed: 0,
    aiAnalysesUsed: 0,
    resumeOptimizationsUsed: 0,
    questionBankUsed: 0,
    periodStart: startDate,
    periodEnd: expiryDate,
  });

  // 5. Increment Plan Subscribers Count
  await MembershipPlanModel.findByIdAndUpdate(plan._id, {
    $inc: { subscribersCount: 1 },
  });

  // Log activity
  await logAdminActivity(
    `User purchased plan ${plan.name} via Razorpay (Payment ID: ${razorpay_payment_id})`,
    `Payment: ${razorpay_payment_id}`,
    "User Action"
  );

  return {
    success: true,
    message: "Payment successfully verified and subscription activated",
    planName: plan.name,
    expiryDate,
    transactionId: transaction?.transactionId,
  };
}
