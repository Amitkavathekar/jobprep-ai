import { Types } from "mongoose";
import { NotificationSettingModel } from "./notification-setting.model";
import { ensureDefaultNotificationSettings } from "./notification-setting.service";
import { MailService } from "../../../services/mail.service";
import { UserModel } from "../../user/users/user.model";
import { SubscriptionModel } from "../../user/subscriptions/subscription.model";
import { NotificationDeliveryLogModel } from "../../user/notifications/user-notification.model";
import {
  createWebsiteNotificationService,
  parseCouponExpiryEnd,
  removeCouponWebsiteNotification,
  upsertCouponWebsiteNotification,
} from "../../user/notifications/user-notification.service";
import { logAdminActivity } from "../activity-log/activity-log.service";

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
let renewalIntervalHandle: NodeJS.Timeout | null = null;

async function getNotificationRule(idOrNotificationId: string) {
  await ensureDefaultNotificationSettings();
  const orConditions: any[] = [{ notificationId: idOrNotificationId }];
  if (/^[0-9a-fA-F]{24}$/.test(idOrNotificationId)) {
    orConditions.push({ _id: idOrNotificationId });
  }
  return NotificationSettingModel.findOne({ $or: orConditions }).lean();
}

export async function dispatchAdminTicketResponseAlert(params: {
  ticketId: string;
  subject: string;
  status: string;
  responseMessage: string;
  userId?: any;
  userName?: string;
  userEmail?: string;
}): Promise<void> {
  const rule = await getNotificationRule("notif-sup-1");
  if (!rule || !rule.enabled) {
    return;
  }

  let resolvedEmail = params.userEmail ? String(params.userEmail).trim() : "";
  let resolvedName = params.userName ? String(params.userName).trim() : "Candidate";
  let resolvedUserId =
    params.userId && Types.ObjectId.isValid(String(params.userId))
      ? String(params.userId)
      : "";

  if ((!resolvedEmail || !resolvedUserId) && resolvedUserId) {
    const user = await UserModel.findById(resolvedUserId).select("email fullName").lean();
    if (user) {
      if (!resolvedEmail && user.email) resolvedEmail = user.email;
      if (user.fullName) resolvedName = user.fullName;
    }
  } else if (!resolvedUserId && resolvedEmail) {
    const user = await UserModel.findOne({
      email: resolvedEmail.toLowerCase(),
    })
      .select("_id fullName")
      .lean();
    if (user) {
      resolvedUserId = String(user._id);
      if (user.fullName) resolvedName = user.fullName;
    }
  }

  if (rule.channel === "email") {
    if (!resolvedEmail || !resolvedEmail.includes("@")) {
      return;
    }

    await MailService.sendTicketResponseEmail({
      to: resolvedEmail,
      candidateName: resolvedName,
      ticketId: params.ticketId,
      subject: params.subject,
      status: params.status,
      adminResponse: params.responseMessage,
    });
    return;
  }

  if (rule.channel === "website" && resolvedUserId) {
    await createWebsiteNotificationService({
      ruleId: rule.notificationId,
      type: "support",
      title: `Support Reply: ${params.ticketId}`,
      message: `${params.subject} (${params.status}) — ${params.responseMessage}`,
      audience: "user",
      targetUserId: resolvedUserId,
      metadata: {
        ticketId: params.ticketId,
        status: params.status,
      },
    });
  }
}

export async function dispatchCouponAnnouncementAlert(coupon: any): Promise<void> {
  if (!coupon) return;
  const rule = await getNotificationRule("notif-mon-3");

  if (!rule || !rule.enabled) {
    await removeCouponWebsiteNotification(coupon);
    return;
  }

  const expiresAt = parseCouponExpiryEnd(coupon.expiryDate);
  const isActiveAndValid =
    coupon.status === "Active" && (!expiresAt || expiresAt > new Date());

  if (!isActiveAndValid) {
    await removeCouponWebsiteNotification(coupon);
    return;
  }

  if (rule.channel === "website") {
    await upsertCouponWebsiteNotification(coupon);
    return;
  }

  // If admin switched channel to email, remove website notification and email active users once per coupon
  await removeCouponWebsiteNotification(coupon);

  const referenceKey = `coupon-${String(coupon._id || coupon.code)}`;
  const discountLabel =
    coupon.discountType === "Percentage"
      ? `${coupon.discountValue}% OFF`
      : `₹${coupon.discountValue} OFF`;
  const plansLabel =
    Array.isArray(coupon.applicablePlans) && coupon.applicablePlans.length > 0
      ? coupon.applicablePlans.join(", ")
      : "All Plans";

  const users = await UserModel.find({
    status: { $nin: ["Suspended", "Deactivated", "Deleted"] },
    isDeleted: { $ne: true },
    email: { $exists: true, $ne: "" },
  })
    .select("_id email fullName")
    .lean();

  for (const user of users) {
    if (!user.email || !user.email.includes("@")) continue;

    const alreadySent = await NotificationDeliveryLogModel.findOne({
      ruleId: rule.notificationId,
      userId: String(user._id),
      referenceKey,
    }).lean();

    if (alreadySent) continue;

    try {
      await MailService.sendNotificationEmail({
        to: user.email,
        candidateName: user.fullName || "Candidate",
        title: `Exclusive Coupon: ${coupon.code} (${discountLabel})`,
        message: `Use promo code ${coupon.code} to get ${discountLabel} on ${plansLabel}.`,
        categoryLabel: "Exclusive Plan Coupon Announcement",
        metadataText: coupon.expiryDate ? `Valid until: ${coupon.expiryDate}` : undefined,
      });

      await NotificationDeliveryLogModel.create({
        ruleId: rule.notificationId,
        userId: String(user._id),
        referenceKey,
        channel: "email",
      });
    } catch (err) {
      console.error(`[NotificationDispatcher] Failed coupon email to ${user.email}:`, err);
    }
  }
}

export async function dispatchBroadcastRuleAlert(
  idOrNotificationId: string,
  payload: {
    title?: string;
    message: string;
    windowText?: string;
    expiresAt?: string | null;
  }
): Promise<{
  notFound?: boolean;
  disabled?: boolean;
  channel?: "email" | "website";
  deliveredCount?: number;
  message?: string;
}> {
  const rule = await getNotificationRule(idOrNotificationId);
  if (!rule) {
    return { notFound: true };
  }

  if (!rule.enabled) {
    return {
      disabled: true,
      message: `Notification rule "${rule.title}" is currently disabled.`,
    };
  }

  const finalTitle = (payload.title || rule.title).trim();
  const finalMessage = payload.message.trim();
  const windowText = payload.windowText?.trim() || "";
  const parsedExpiry =
    payload.expiresAt && !Number.isNaN(new Date(payload.expiresAt).getTime())
      ? new Date(payload.expiresAt)
      : null;

  const fullMessage = windowText ? `${finalMessage} (${windowText})` : finalMessage;

  if (rule.channel === "website") {
    const notifType = rule.notificationId === "notif-sys-1" ? "maintenance" : "system";
    await createWebsiteNotificationService({
      ruleId: rule.notificationId,
      type: notifType,
      title: finalTitle,
      message: fullMessage,
      audience: "all",
      metadata: {
        windowText,
      },
      expiresAt: parsedExpiry,
    });

    await logAdminActivity(
      `Broadcasted website notification "${finalTitle}" to User Module`,
      `Notification: ${rule.title}`,
      "Settings"
    );

    return {
      channel: "website",
      deliveredCount: 1,
      message: "Website User Module notification published successfully",
    };
  }

  const users = await UserModel.find({
    status: { $nin: ["Suspended", "Deactivated", "Deleted"] },
    isDeleted: { $ne: true },
    email: { $exists: true, $ne: "" },
  })
    .select("email fullName")
    .lean();

  let sentCount = 0;
  for (const user of users) {
    if (!user.email || !user.email.includes("@")) continue;
    try {
      await MailService.sendNotificationEmail({
        to: user.email,
        candidateName: user.fullName || "Candidate",
        title: finalTitle,
        message: finalMessage,
        categoryLabel: rule.title,
        metadataText: windowText || undefined,
      });
      sentCount += 1;
    } catch (err) {
      console.error(`[NotificationDispatcher] Failed broadcast email to ${user.email}:`, err);
    }
  }

  await logAdminActivity(
    `Sent email notification "${finalTitle}" via Nodemailer to ${sentCount} candidate(s)`,
    `Notification: ${rule.title}`,
    "Settings"
  );

  return {
    channel: "email",
    deliveredCount: sentCount,
    message: `Email alert sent via Nodemailer to ${sentCount} candidate(s)`,
  };
}

export async function processSubscriptionRenewalAlerts(): Promise<{
  checked: number;
  sent: number;
}> {
  const rule = await getNotificationRule("notif-mon-1");
  if (!rule || !rule.enabled) {
    return { checked: 0, sent: 0 };
  }

  const now = new Date();
  const windowEnd = new Date(now.getTime() + THREE_DAYS_MS);

  const candidates = new Map<
    string,
    { userId: string; email: string; fullName: string; planName: string; expiryDate: Date }
  >();

  // 1. Check active Subscription documents expiring within 3 days
  const expiringSubs = await SubscriptionModel.find({
    expiryDate: { $gt: now, $lte: windowEnd },
  })
    .populate("userId", "email fullName status plan")
    .populate("membershipPlanId", "name")
    .lean();

  for (const sub of expiringSubs) {
    const userDoc = sub.userId as any;
    if (
      !userDoc ||
      !userDoc._id ||
      ["Suspended", "Deactivated", "Deleted"].includes(userDoc.status) ||
      userDoc.isDeleted ||
      !userDoc.email
    ) {
      continue;
    }
    const planDoc = sub.membershipPlanId as any;
    const planName = planDoc?.name || userDoc.plan || "Membership";
    if (planName.toLowerCase() === "none" || planName.toLowerCase() === "free") {
      continue;
    }

    const userIdStr = String(userDoc._id);
    candidates.set(userIdStr, {
      userId: userIdStr,
      email: String(userDoc.email).trim(),
      fullName: userDoc.fullName || "Candidate",
      planName,
      expiryDate: new Date(sub.expiryDate),
    });
  }

  // 2. Also check User documents whose planExpiry is within 3 days
  const expiringUsers = await UserModel.find({
    status: { $nin: ["Suspended", "Deactivated", "Deleted"] },
    isDeleted: { $ne: true },
    plan: { $nin: ["None", "Free", "free", "none", ""] },
    planExpiry: { $gt: now, $lte: windowEnd },
    email: { $exists: true, $ne: "" },
  })
    .select("_id email fullName plan planExpiry")
    .lean();

  for (const userDoc of expiringUsers) {
    const userIdStr = String(userDoc._id);
    if (!candidates.has(userIdStr) && userDoc.planExpiry) {
      candidates.set(userIdStr, {
        userId: userIdStr,
        email: String(userDoc.email).trim(),
        fullName: userDoc.fullName || "Candidate",
        planName: userDoc.plan || "Membership",
        expiryDate: new Date(userDoc.planExpiry),
      });
    }
  }

  let sent = 0;

  for (const candidate of candidates.values()) {
    if (!candidate.email.includes("@")) continue;

    const referenceKey = candidate.expiryDate.toISOString().slice(0, 10);
    const alreadySent = await NotificationDeliveryLogModel.findOne({
      ruleId: rule.notificationId,
      userId: candidate.userId,
      referenceKey,
    }).lean();

    if (alreadySent) continue;

    const daysRemaining = Math.max(
      1,
      Math.ceil((candidate.expiryDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
    );

    try {
      if (rule.channel === "email") {
        await MailService.sendSubscriptionRenewalEmail({
          to: candidate.email,
          candidateName: candidate.fullName,
          planName: candidate.planName,
          expiryDate: candidate.expiryDate,
          daysRemaining,
        });
      } else {
        const formattedDate = candidate.expiryDate.toLocaleDateString("en-IN", {
          year: "numeric",
          month: "short",
          day: "numeric",
        });
        await createWebsiteNotificationService({
          ruleId: rule.notificationId,
          type: "renewal",
          title: `Subscription Renewal Alert: ${candidate.planName}`,
          message: `Your ${candidate.planName} plan expires on ${formattedDate} (in ${daysRemaining} day${
            daysRemaining === 1 ? "" : "s"
          }). Renew now to avoid interruption.`,
          audience: "user",
          targetUserId: candidate.userId,
          expiresAt: candidate.expiryDate,
          metadata: {
            planName: candidate.planName,
            expiryDate: candidate.expiryDate.toISOString(),
            daysRemaining,
          },
        });
      }

      await NotificationDeliveryLogModel.create({
        ruleId: rule.notificationId,
        userId: candidate.userId,
        referenceKey,
        channel: rule.channel,
      });
      sent += 1;
    } catch (err) {
      console.error(
        `[NotificationDispatcher] Failed subscription renewal alert for ${candidate.email}:`,
        err
      );
    }
  }

  return { checked: candidates.size, sent };
}

export function startSubscriptionRenewalScheduler(): void {
  if (renewalIntervalHandle) {
    return;
  }

  const initialTimer = setTimeout(() => {
    processSubscriptionRenewalAlerts().catch((err) => {
      console.error("[NotificationDispatcher] Initial renewal alert check failed:", err);
    });
  }, 5000);
  initialTimer.unref();

  renewalIntervalHandle = setInterval(() => {
    processSubscriptionRenewalAlerts().catch((err) => {
      console.error("[NotificationDispatcher] Scheduled renewal alert check failed:", err);
    });
  }, SIX_HOURS_MS);
  renewalIntervalHandle.unref();
}
