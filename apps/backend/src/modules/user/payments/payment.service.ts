import crypto from "crypto";
import { getRazorpayInstance } from "../../../config/razorpay";
import { ENV } from "../../../config/env";
import { ApiError } from "../../../errors/ApiError";
import { TransactionModel } from "./transaction.model";
import { PaymentModel } from "./payment.model";
import { StatusModel } from "./payment-status.model";
import { MembershipPlanModel } from "../subscriptions/membership-plan.model";
import { SubscriptionModel } from "../subscriptions/subscription.model";
import { SubscriptionUsageModel } from "../subscriptions/subscription-usage.model";
import { UserModel } from "../users/user.model";
import { logUserActivity } from "../users/user-activity.service";
import { CouponModel } from "../../admin/coupon/coupon.model";
import { logAdminActivity } from "../../admin/activity-log/activity-log.service";
import { invalidateAdminUsersCache } from "../../admin/user/user.service";
import { invalidatePlansCache } from "../../admin/plan/plan.service";
import { invalidateAuthUserCache } from "../../../middlewares/auth.middleware";
import { InvoiceModel } from "./invoice.model";
import {
  createOrGetInvoiceForPayment,
  sendPaymentConfirmationEmailOnce,
} from "./invoice.service";

async function getOrCreateStatus(
  statusName: "Pending" | "Success" | "Failed" | "Refunded"
) {
  let statusDoc = await StatusModel.findOne({ status: statusName });
  if (!statusDoc) {
    try {
      statusDoc = await StatusModel.create({
        statusId: `STATUS_${statusName.toUpperCase()}`,
        status: statusName,
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        statusDoc = await StatusModel.findOne({ status: statusName });
      } else {
        throw err;
      }
    }
  }
  return statusDoc!;
}

function verifyHmacSignature(
  payload: string | Buffer,
  secret: string,
  providedSignature: string
): boolean {
  if (!secret || !providedSignature) return false;
  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const providedBuf = Buffer.from(String(providedSignature).trim(), "utf8");
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

async function findPlanByIdOrSlug(planId: string) {
  if (!planId) return null;
  return MembershipPlanModel.findOne({
    $or: [
      { _id: planId.match(/^[0-9a-fA-F]{24}$/) ? planId : null },
      { membershipPlanId: planId },
    ],
  });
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

  const plan = await findPlanByIdOrSlug(planId);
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
          finalPrice = Math.max(
            0,
            finalPrice - (finalPrice * coupon.discountValue) / 100
          );
        } else {
          finalPrice = Math.max(0, finalPrice - coupon.discountValue);
        }
      }
    }
  }

  const amountInPaise = Math.max(100, Math.round(finalPrice * 100));
  const receipt = `rcpt_${Date.now().toString().slice(-8)}_${userId.slice(-4)}`;

  let order: any;
  try {
    order = await getRazorpayInstance().orders.create({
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
  } catch (rzpErr: any) {
    if (rzpErr instanceof ApiError) {
      throw rzpErr;
    }
    const rzpStatus = rzpErr?.statusCode;
    const detail =
      rzpErr?.error?.description ||
      rzpErr?.error?.reason ||
      rzpErr?.message ||
      "Unable to reach payment gateway";
    console.error("[PaymentService] Razorpay orders.create failed:", {
      statusCode: rzpStatus,
      error: rzpErr?.error,
      message: rzpErr?.message,
    });
    if (rzpStatus === 401 || rzpStatus === 403) {
      throw new ApiError(
        500,
        `Payment gateway configuration error: ${detail}`
      );
    }
    throw new ApiError(
      502,
      `Payment gateway error: ${detail}`
    );
  }

  const pendingStatus = await getOrCreateStatus("Pending");
  const txnId = `TXN-${Date.now()}`;

  await TransactionModel.create({
    transactionId: txnId,
    userId: user._id,
    planId: plan._id,
    couponCode: couponCode ? couponCode.trim().toUpperCase() : undefined,
    currency: order.currency || "INR",
    gatewayTransactionId: order.id,
    razorpayOrderId: order.id,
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

interface FinalizePaymentInput {
  userId?: string;
  planId?: string;
  couponCode?: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  amountPaidINR?: number;
  currency?: string;
  paymentMethod?: string;
  paidAt?: Date;
  webhookEventId?: string;
  source: "verify" | "webhook";
}

async function finalizeRazorpayPayment(input: FinalizePaymentInput) {
  const {
    razorpayOrderId,
    razorpayPaymentId,
    couponCode,
    paymentMethod,
    webhookEventId,
    source,
  } = input;

  // Locate existing transaction by order ID or payment ID
  let transaction = await TransactionModel.findOne({
    $or: [
      { razorpayOrderId },
      { gatewayTransactionId: razorpayOrderId },
      { razorpayPaymentId },
      { gatewayTransactionId: razorpayPaymentId },
    ],
  });

  // Resolve userId, planId, and couponCode from input, transaction, or fallback lookup
  let resolvedUserId =
    input.userId ||
    (transaction?.userId ? String(transaction.userId) : undefined);
  let resolvedPlanId =
    input.planId ||
    (transaction?.planId ? String(transaction.planId) : undefined);
  const resolvedCouponCode = couponCode || transaction?.couponCode || "";

  let user = resolvedUserId ? await UserModel.findById(resolvedUserId) : null;
  if (!user && transaction?.userEmail) {
    user = await UserModel.findOne({
      email: transaction.userEmail.toLowerCase(),
    });
    if (user) {
      resolvedUserId = String(user._id);
    }
  }

  let plan = resolvedPlanId ? await findPlanByIdOrSlug(resolvedPlanId) : null;
  if (!plan && transaction?.planName) {
    plan = await MembershipPlanModel.findOne({ name: transaction.planName });
    if (plan) {
      resolvedPlanId = String(plan._id);
    }
  }

  if (!user) {
    throw new Error("User not found for payment confirmation");
  }
  if (!plan) {
    throw new Error("Plan not found for payment confirmation");
  }

  const paidAt = input.paidAt || new Date();
  const currency = (
    input.currency ||
    transaction?.currency ||
    "INR"
  ).toUpperCase();
  const finalAmount =
    transaction?.amount !== undefined && transaction.amount !== null
      ? Number(transaction.amount)
      : Number(input.amountPaidINR ?? plan.sellingPrice);

  const successStatus = await getOrCreateStatus("Success");

  // Idempotency check: check if Payment record already exists for this Razorpay Payment ID
  let existingPayment = await PaymentModel.findOne({
    paymentId: razorpayPaymentId,
  });
  let subscriptionDoc: any = null;
  let newlyConfirmed = false;

  if (!existingPayment) {
    const startDate = paidAt;
    const expiryDate = new Date(startDate);
    expiryDate.setMonth(expiryDate.getMonth() + (plan.durationMonths || 1));

    const deterministicSubId = `SUB-${razorpayPaymentId}`;

    // Create Subscription (catch concurrent duplicate if verify & webhook race)
    try {
      subscriptionDoc = await SubscriptionModel.create({
        subscriptionId: deterministicSubId,
        membershipPlanId: plan._id,
        statusId: successStatus._id,
        userId: user._id,
        startDate,
        expiryDate,
      });
    } catch (subErr: any) {
      if (subErr?.code === 11000) {
        subscriptionDoc = await SubscriptionModel.findOne({
          subscriptionId: deterministicSubId,
        });
      } else {
        throw subErr;
      }
    }

    // Create or update Transaction record
    if (transaction) {
      transaction.status = "Success";
      transaction.statusId = successStatus._id;
      transaction.gatewayTransactionId = razorpayPaymentId;
      transaction.razorpayOrderId = razorpayOrderId;
      transaction.razorpayPaymentId = razorpayPaymentId;
      transaction.userId = user._id;
      transaction.planId = plan._id;
      transaction.completedAt = paidAt;
      await transaction.save();
    } else {
      try {
        transaction = await TransactionModel.create({
          transactionId: `TXN-${Date.now()}`,
          userId: user._id,
          planId: plan._id,
          couponCode: resolvedCouponCode
            ? resolvedCouponCode.trim().toUpperCase()
            : undefined,
          currency,
          gatewayTransactionId: razorpayPaymentId,
          razorpayOrderId,
          razorpayPaymentId,
          amount: finalAmount,
          planName: plan.name,
          userName: user.fullName || "Candidate",
          userEmail: user.email,
          gatewayName: "Razorpay",
          status: "Success",
          statusId: successStatus._id,
          attemptNumber: 1,
          completedAt: paidAt,
        });
      } catch (txnErr: any) {
        if (txnErr?.code === 11000) {
          transaction = await TransactionModel.findOne({
            $or: [{ razorpayPaymentId }, { razorpayOrderId }],
          });
        }
      }
    }

    // Create Payment record atomically
    let couponDoc = null;
    try {
      existingPayment = await PaymentModel.create({
        paymentId: razorpayPaymentId,
        transactionId: transaction?._id,
        userId: user._id,
        subscriptionId: subscriptionDoc._id,
        gatewayName: "Razorpay",
        orderId: razorpayOrderId,
        amount: finalAmount,
        currency,
        paymentMethod: paymentMethod || "",
        statusId: successStatus._id,
        paidAt,
      });
      newlyConfirmed = true;
    } catch (payErr: any) {
      if (payErr?.code === 11000) {
        // Another concurrent process (/verify or webhook) already finalized this payment
        existingPayment = await PaymentModel.findOne({
          paymentId: razorpayPaymentId,
        });
        if (existingPayment?.subscriptionId) {
          subscriptionDoc = await SubscriptionModel.findById(
            existingPayment.subscriptionId
          );
        }
      } else {
        throw payErr;
      }
    }

    if (newlyConfirmed) {
      if (resolvedCouponCode && resolvedCouponCode.trim()) {
        couponDoc = await CouponModel.findOneAndUpdate(
          { code: resolvedCouponCode.trim().toUpperCase() },
          { $inc: { timesUsed: 1 } },
          { new: true }
        );
        if (couponDoc && existingPayment) {
          await PaymentModel.updateOne(
            { _id: existingPayment._id },
            { $set: { couponId: couponDoc._id } }
          );
        }
      }

      // Update User Profile
      await UserModel.findByIdAndUpdate(user._id, {
        $set: {
          plan: plan.name,
          planExpiry: expiryDate,
          status: "Active",
        },
        $unset: {
          planAssignedAt: 1,
        },
      });

      // Initialize fresh usage record for the new subscription period
      await SubscriptionUsageModel.create({
        userId: user._id,
        subscriptionId: subscriptionDoc._id,
        planName: plan.name,
        mockInterviewsUsed: 0,
        atsScansUsed: 0,
        aiAnalysesUsed: 0,
        resumeOptimizationsUsed: 0,
        questionBankUsed: 0,
        periodStart: startDate,
        periodEnd: expiryDate,
      });

      // Increment Plan Subscribers Count
      await MembershipPlanModel.findByIdAndUpdate(plan._id, {
        $inc: { subscribersCount: 1 },
      });

      invalidateAuthUserCache(String(user._id));
      invalidateAdminUsersCache();
      invalidatePlansCache();

      // Log admin & user activities
      await Promise.all([
        logAdminActivity(
          `User purchased plan ${plan.name} via Razorpay (${source}, Payment ID: ${razorpayPaymentId})`,
          `Payment: ${razorpayPaymentId}`,
          "User Action"
        ),
        logUserActivity(
          user._id,
          "payment_success",
          `Upgraded to ${plan.name} Plan`,
          `Payment ${razorpayPaymentId} confirmed for ₹${finalAmount}`,
          {
            paymentId: razorpayPaymentId,
            orderId: razorpayOrderId,
            planName: plan.name,
            amount: finalAmount,
          }
        ),
      ]);
    }
  } else {
    // Payment already existed; ensure subscriptionDoc and transaction are populated
    if (existingPayment.subscriptionId) {
      subscriptionDoc = await SubscriptionModel.findById(
        existingPayment.subscriptionId
      );
    }
    if (transaction && transaction.status !== "Success") {
      transaction.status = "Success";
      transaction.statusId = successStatus._id;
      transaction.gatewayTransactionId = razorpayPaymentId;
      transaction.razorpayOrderId = razorpayOrderId;
      transaction.razorpayPaymentId = razorpayPaymentId;
      transaction.completedAt = existingPayment.paidAt || paidAt;
      await transaction.save();
    }
  }

  // Generate or retrieve persistent PDF invoice in MongoDB (idempotent via unique razorpayPaymentId)
  const subtotalAmount = plan.sellingPrice ?? finalAmount;
  const discountAmount = Math.max(
    0,
    Number((subtotalAmount - finalAmount).toFixed(2))
  );

  const invoice = await createOrGetInvoiceForPayment({
    userId: user._id,
    paymentDocId: existingPayment?._id,
    transactionDocId: transaction?._id,
    subscriptionDocId: subscriptionDoc?._id,
    razorpayPaymentId,
    razorpayOrderId,
    customerName: user.fullName || transaction?.userName || "Candidate",
    customerEmail: user.email || transaction?.userEmail || "",
    planId: plan._id,
    planName: plan.name,
    planDuration: plan.duration || `${plan.durationMonths || 1} Month(s)`,
    currency,
    amount: finalAmount,
    subtotalAmount,
    discountAmount,
    couponCode: resolvedCouponCode || undefined,
    paymentMethod,
    paymentDate: existingPayment?.paidAt || paidAt,
    transactionStatus: "Success",
    webhookEventId,
  });

  // Dispatch confirmation email with PDF attachment asynchronously so verify/webhook responds immediately
  void sendPaymentConfirmationEmailOnce(invoice._id).catch((err) => {
    console.warn("[Payment] Background confirmation email error:", err);
  });

  return {
    success: true,
    alreadyProcessed: !newlyConfirmed,
    message: newlyConfirmed
      ? "Payment successfully verified and subscription activated"
      : "Payment already verified and subscription active",
    planName: plan.name,
    expiryDate: subscriptionDoc?.expiryDate || user.planExpiry,
    transactionId: transaction?.transactionId,
    invoiceId: String(invoice._id),
    invoiceNumber: invoice.invoiceNumber,
    emailSent: Boolean(invoice.emailSentAt),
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
  const isValid = verifyHmacSignature(
    `${razorpay_order_id}|${razorpay_payment_id}`,
    ENV.RAZORPAY_KEY_SECRET,
    razorpay_signature
  );

  if (!isValid) {
    const failedStatus = await getOrCreateStatus("Failed");
    const transaction = await TransactionModel.findOne({
      $or: [
        { razorpayOrderId: razorpay_order_id },
        { gatewayTransactionId: razorpay_order_id },
      ],
    });
    if (transaction && transaction.status !== "Success") {
      transaction.status = "Failed";
      transaction.statusId = failedStatus._id;
      transaction.failureReason = "Signature verification failed";
      await transaction.save();
    }
    throw new Error("Invalid payment signature");
  }

  return finalizeRazorpayPayment({
    userId,
    planId,
    couponCode,
    razorpayOrderId: razorpay_order_id,
    razorpayPaymentId: razorpay_payment_id,
    source: "verify",
  });
}

export async function handleRazorpayWebhookService(params: {
  rawBody: Buffer;
  signature: string;
  eventId?: string;
  parsedBody?: any;
}): Promise<{
  received: boolean;
  event: string;
  deduplicated?: boolean;
  message: string;
  invoiceNumber?: string;
}> {
  if (!ENV.RAZORPAY_WEBHOOK_SECRET) {
    throw new Error("RAZORPAY_WEBHOOK_SECRET is not configured on the server");
  }

  const isValid = verifyHmacSignature(
    params.rawBody,
    ENV.RAZORPAY_WEBHOOK_SECRET,
    params.signature
  );

  if (!isValid) {
    const err: any = new Error("Invalid Razorpay webhook signature");
    err.statusCode = 401;
    throw err;
  }

  const eventPayload =
    params.parsedBody && typeof params.parsedBody === "object"
      ? params.parsedBody
      : JSON.parse(params.rawBody.toString("utf8"));

  const eventName = String(eventPayload?.event || "");
  const eventId = params.eventId ? String(params.eventId) : undefined;

  if (eventId) {
    const alreadyHandled = await InvoiceModel.findOne({
      webhookEventIds: eventId,
    })
      .select("_id invoiceNumber")
      .lean();
    if (alreadyHandled) {
      console.info(
        `[RazorpayWebhook] Duplicate event ${eventId} (${eventName}) skipped for invoice ${alreadyHandled.invoiceNumber}`
      );
      return {
        received: true,
        event: eventName,
        deduplicated: true,
        message: "Webhook event already processed",
        invoiceNumber: alreadyHandled.invoiceNumber,
      };
    }
  }

  if (eventName === "payment.captured" || eventName === "order.paid") {
    const paymentEntity = eventPayload?.payload?.payment?.entity;
    const orderEntity = eventPayload?.payload?.order?.entity;

    const razorpayPaymentId = paymentEntity?.id;
    const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id;

    if (!razorpayPaymentId || !razorpayOrderId) {
      console.warn(
        `[RazorpayWebhook] Missing payment or order ID in ${eventName} payload`
      );
      return {
        received: true,
        event: eventName,
        message: "Ignored webhook missing payment or order identifiers",
      };
    }

    let notes: Record<string, any> = {
      ...(orderEntity?.notes || {}),
      ...(paymentEntity?.notes || {}),
    };

    // Fallback: fetch order notes from Razorpay if not included in webhook payload
    if (!notes.userId || !notes.planId) {
      const existingTxn = await TransactionModel.findOne({
        $or: [
          { razorpayOrderId },
          { gatewayTransactionId: razorpayOrderId },
        ],
      }).lean();

      if (!existingTxn?.userId || !existingTxn?.planId) {
        try {
          const fetchedOrder = await getRazorpayInstance().orders.fetch(razorpayOrderId);
          if (fetchedOrder?.notes) {
            notes = { ...fetchedOrder.notes, ...notes };
          }
        } catch (fetchErr) {
          console.warn(
            `[RazorpayWebhook] Could not fetch Razorpay order ${razorpayOrderId}:`,
            fetchErr
          );
        }
      }
    }

    const paidAt = paymentEntity?.created_at
      ? new Date(Number(paymentEntity.created_at) * 1000)
      : new Date();
    const amountPaidINR = paymentEntity?.amount
      ? Number(paymentEntity.amount) / 100
      : undefined;

    const result = await finalizeRazorpayPayment({
      userId: notes.userId ? String(notes.userId) : undefined,
      planId: notes.planId ? String(notes.planId) : undefined,
      couponCode: notes.couponCode ? String(notes.couponCode) : undefined,
      razorpayOrderId,
      razorpayPaymentId,
      amountPaidINR,
      currency: paymentEntity?.currency || orderEntity?.currency || "INR",
      paymentMethod: paymentEntity?.method || undefined,
      paidAt,
      webhookEventId: eventId,
      source: "webhook",
    });

    console.info(
      `[RazorpayWebhook] Processed ${eventName} for payment ${razorpayPaymentId} -> Invoice ${result.invoiceNumber} (alreadyProcessed=${result.alreadyProcessed}, emailSent=${result.emailSent})`
    );

    return {
      received: true,
      event: eventName,
      deduplicated: result.alreadyProcessed,
      message: result.message,
      invoiceNumber: result.invoiceNumber,
    };
  }

  if (eventName === "payment.failed") {
    const paymentEntity = eventPayload?.payload?.payment?.entity;
    const razorpayOrderId = paymentEntity?.order_id;
    const razorpayPaymentId = paymentEntity?.id;
    const failureReason =
      paymentEntity?.error_description ||
      paymentEntity?.error_reason ||
      "Payment failed on Razorpay";

    if (razorpayOrderId) {
      const failedStatus = await getOrCreateStatus("Failed");
      const txn = await TransactionModel.findOne({
        $or: [
          { razorpayOrderId },
          { gatewayTransactionId: razorpayOrderId },
        ],
      });
      if (txn && txn.status === "Pending") {
        txn.status = "Failed";
        txn.statusId = failedStatus._id;
        txn.razorpayPaymentId = razorpayPaymentId || txn.razorpayPaymentId;
        txn.failureReason = failureReason;
        await txn.save();
      }
    }

    return {
      received: true,
      event: eventName,
      message: "Recorded payment failure status",
    };
  }

  return {
    received: true,
    event: eventName,
    message: `Unhandled Razorpay event ${eventName} acknowledged`,
  };
}
