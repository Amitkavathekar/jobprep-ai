import { Types } from "mongoose";
import { UserNotificationModel } from "./user-notification.model";
import { NotificationSettingModel } from "../../admin/notification-setting/notification-setting.model";
import {
  ensureDefaultNotificationSettings,
  getNotificationSettingsService,
} from "../../admin/notification-setting/notification-setting.service";
import { CouponModel } from "../../admin/coupon/coupon.model";

const COUPON_SYNC_TTL_MS = 60_000;
let lastCouponSyncAt = 0;
let inflightCouponSync: Promise<void> | null = null;

export function invalidateCouponNotificationSync(): void {
  lastCouponSyncAt = 0;
}

export function parseCouponExpiryEnd(expiryDate?: string): Date | null {
  if (!expiryDate || typeof expiryDate !== "string") return null;
  const trimmed = expiryDate.trim();
  if (!trimmed) return null;

  const isoDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T23:59:59.999Z`
    : trimmed;
  const parsed = new Date(isoDateOnly);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function buildCouponNotificationId(coupon: any): string {
  const key = coupon?._id ? String(coupon._id) : String(coupon?.code || "").toUpperCase();
  return `notif-coupon-${key}`;
}

export async function upsertCouponWebsiteNotification(coupon: any): Promise<void> {
  if (!coupon) return;
  const notificationId = buildCouponNotificationId(coupon);
  const expiresAt = parseCouponExpiryEnd(coupon.expiryDate);
  const isExpired = Boolean(expiresAt && expiresAt <= new Date());

  if (coupon.status !== "Active" || isExpired) {
    await UserNotificationModel.deleteOne({ notificationId });
    invalidateCouponNotificationSync();
    return;
  }

  const discountLabel =
    coupon.discountType === "Percentage"
      ? `${coupon.discountValue}% OFF`
      : `₹${coupon.discountValue} OFF`;
  const plansLabel =
    Array.isArray(coupon.applicablePlans) && coupon.applicablePlans.length > 0
      ? coupon.applicablePlans.join(", ")
      : "All Plans";

  const title = `Exclusive Coupon: ${coupon.code} (${discountLabel})`;
  const message = `Use promo code ${coupon.code} to get ${discountLabel} on ${plansLabel}${
    coupon.expiryDate ? `. Valid until ${coupon.expiryDate}` : ""
  }.`;

  await UserNotificationModel.findOneAndUpdate(
    { notificationId },
    {
      $set: {
        ruleId: "notif-mon-3",
        type: "coupon",
        title,
        message,
        audience: "all",
        targetUserId: null,
        metadata: {
          couponCode: coupon.code,
          discountType: coupon.discountType,
          discountValue: coupon.discountValue,
          applicablePlans: coupon.applicablePlans || ["All Plans"],
          expiryDate: coupon.expiryDate || "",
        },
        expiresAt,
      },
      $setOnInsert: {
        notificationId,
        readBy: [],
        dismissedBy: [],
      },
    },
    { upsert: true, new: true }
  );
  invalidateCouponNotificationSync();
}

export async function removeCouponWebsiteNotification(couponOrId: any): Promise<void> {
  const notificationId =
    typeof couponOrId === "string"
      ? couponOrId.startsWith("notif-coupon-")
        ? couponOrId
        : `notif-coupon-${couponOrId}`
      : buildCouponNotificationId(couponOrId);

  await UserNotificationModel.deleteOne({ notificationId });
  invalidateCouponNotificationSync();
}

export async function syncActiveCouponWebsiteNotifications(settingsList?: any[]): Promise<void> {
  if (Date.now() - lastCouponSyncAt < COUPON_SYNC_TTL_MS) {
    return;
  }
  if (inflightCouponSync) {
    return inflightCouponSync;
  }

  inflightCouponSync = (async () => {
    const couponRule = settingsList
      ? settingsList.find((s) => s.notificationId === "notif-mon-3")
      : await NotificationSettingModel.findOne({
          notificationId: "notif-mon-3",
        }).lean();

    if (!couponRule || !couponRule.enabled || couponRule.channel !== "website") {
      lastCouponSyncAt = Date.now();
      return;
    }

    const now = new Date();
    const [coupons, existingCouponNotifs] = await Promise.all([
      CouponModel.find({ status: "Active" }).lean(),
      UserNotificationModel.find({
        ruleId: "notif-mon-3",
        type: "coupon",
      })
        .select("notificationId")
        .lean(),
    ]);

    const activeNotifIds = new Set<string>();
    const bulkOps: any[] = [];

    for (const coupon of coupons) {
      const expiresAt = parseCouponExpiryEnd(coupon.expiryDate);
      if (!expiresAt || expiresAt > now) {
        const notificationId = buildCouponNotificationId(coupon);
        activeNotifIds.add(notificationId);
        const discountLabel =
          coupon.discountType === "Percentage"
            ? `${coupon.discountValue}% OFF`
            : `₹${coupon.discountValue} OFF`;
        const plansLabel =
          Array.isArray(coupon.applicablePlans) && coupon.applicablePlans.length > 0
            ? coupon.applicablePlans.join(", ")
            : "All Plans";
        const title = `Exclusive Coupon: ${coupon.code} (${discountLabel})`;
        const message = `Use promo code ${coupon.code} to get ${discountLabel} on ${plansLabel}${
          coupon.expiryDate ? `. Valid until ${coupon.expiryDate}` : ""
        }.`;

        bulkOps.push({
          updateOne: {
            filter: { notificationId },
            update: {
              $set: {
                ruleId: "notif-mon-3",
                type: "coupon",
                title,
                message,
                audience: "all",
                targetUserId: null,
                metadata: {
                  couponCode: coupon.code,
                  discountType: coupon.discountType,
                  discountValue: coupon.discountValue,
                  applicablePlans: coupon.applicablePlans || ["All Plans"],
                  expiryDate: coupon.expiryDate || "",
                },
                expiresAt,
              },
              $setOnInsert: {
                notificationId,
                readBy: [],
                dismissedBy: [],
              },
            },
            upsert: true,
          },
        });
      }
    }

    const staleIds = existingCouponNotifs
      .map((item) => item.notificationId)
      .filter((id) => !activeNotifIds.has(id));

    await Promise.all([
      bulkOps.length > 0 ? UserNotificationModel.bulkWrite(bulkOps) : Promise.resolve(),
      staleIds.length > 0
        ? UserNotificationModel.deleteMany({ notificationId: { $in: staleIds } })
        : Promise.resolve(),
    ]);

    lastCouponSyncAt = Date.now();
  })().finally(() => {
    inflightCouponSync = null;
  });

  return inflightCouponSync;
}

export async function createWebsiteNotificationService(params: {
  notificationId?: string;
  ruleId: string;
  type: "coupon" | "maintenance" | "renewal" | "support" | "system";
  title: string;
  message: string;
  audience?: "all" | "user";
  targetUserId?: string | Types.ObjectId | null;
  metadata?: Record<string, any>;
  expiresAt?: Date | null;
}) {
  const notificationId =
    params.notificationId || `notif-usr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  const targetObjectId =
    params.targetUserId && Types.ObjectId.isValid(String(params.targetUserId))
      ? new Types.ObjectId(String(params.targetUserId))
      : null;

  return UserNotificationModel.create({
    notificationId,
    ruleId: params.ruleId,
    type: params.type,
    title: params.title,
    message: params.message,
    audience: params.audience || (targetObjectId ? "user" : "all"),
    targetUserId: targetObjectId,
    metadata: params.metadata || {},
    readBy: [],
    dismissedBy: [],
    expiresAt: params.expiresAt || null,
  });
}

function buildNotificationLookupFilter(id: string) {
  const orConditions: any[] = [{ notificationId: id }];
  if (/^[0-9a-fA-F]{24}$/.test(id)) {
    orConditions.push({ _id: id });
  }
  return { $or: orConditions };
}

function buildUserAudienceFilter(userId: string) {
  const audienceConditions: any[] = [{ audience: "all" }];
  if (Types.ObjectId.isValid(userId)) {
    audienceConditions.push({ targetUserId: new Types.ObjectId(userId) });
  }
  return audienceConditions;
}

const DUAL_CHANNEL_RULE_IDS = new Set(["notif-mon-1", "notif-sup-1"]);

export async function getActiveMaintenanceAlertService() {
  const rule = await NotificationSettingModel.findOne({
    notificationId: "notif-sys-1",
  })
    .select("enabled")
    .lean();

  if (rule && !rule.enabled) {
    return null;
  }

  const now = new Date();
  const alert = await UserNotificationModel.findOne({
    ruleId: "notif-sys-1",
    type: "maintenance",
    audience: "all",
    createdAt: { $lte: now },
    $or: [
      { expiresAt: null },
      { expiresAt: { $exists: false } },
      { expiresAt: { $gt: now } },
    ],
  })
    .sort({ createdAt: -1 })
    .select("message expiresAt")
    .lean();

  if (!alert) {
    return null;
  }

  let message = alert.message;
  if (alert.expiresAt) {
    const expiryDate = new Date(alert.expiresAt);
    if (!Number.isNaN(expiryDate.getTime())) {
      const formattedExpiry = expiryDate.toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
      message = `${message} (Expected until: ${formattedExpiry} IST)`;
    }
  }

  return {
    ...alert,
    message,
  };
}

export async function getUserNotificationsService(userId: string) {
  await ensureDefaultNotificationSettings();
  const settings = await getNotificationSettingsService();
  await syncActiveCouponWebsiteNotifications(settings);

  const settingsMap = new Map<string, { enabled: boolean; channel: string }>();
  for (const s of settings) {
    settingsMap.set(s.notificationId, { enabled: s.enabled, channel: s.channel });
  }

  const now = new Date();
  const docs = await UserNotificationModel.find({
    $and: [
      { $or: buildUserAudienceFilter(userId) },
      { dismissedBy: { $ne: String(userId) } },
      {
        $or: [
          { expiresAt: null },
          { expiresAt: { $exists: false } },
          { expiresAt: { $gt: now } },
        ],
      },
    ],
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  const notifications = docs
    .filter((doc) => {
      const rule = settingsMap.get(doc.ruleId);
      if (!rule) return true;
      if (!rule.enabled) return false;
      if (DUAL_CHANNEL_RULE_IDS.has(doc.ruleId)) return true;
      return rule.channel === "website";
    })
    .map((doc) => ({
      id: doc.notificationId || String(doc._id),
      notificationId: doc.notificationId,
      ruleId: doc.ruleId,
      type: doc.type,
      title: doc.title,
      message: doc.message,
      metadata: doc.metadata || {},
      isRead: Array.isArray(doc.readBy) && doc.readBy.includes(String(userId)),
      createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
      expiresAt: doc.expiresAt ? new Date(doc.expiresAt).toISOString() : null,
    }));

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return {
    notifications,
    unreadCount,
  };
}

export async function markUserNotificationReadService(userId: string, id: string) {
  const updated = await UserNotificationModel.findOneAndUpdate(
    {
      $and: [buildNotificationLookupFilter(id), { $or: buildUserAudienceFilter(userId) }],
    },
    { $addToSet: { readBy: String(userId) } },
    { new: true }
  ).lean();

  return updated;
}

export async function markAllUserNotificationsReadService(userId: string) {
  const now = new Date();
  await UserNotificationModel.updateMany(
    {
      $and: [
        { $or: buildUserAudienceFilter(userId) },
        { dismissedBy: { $ne: String(userId) } },
        {
          $or: [
            { expiresAt: null },
            { expiresAt: { $exists: false } },
            { expiresAt: { $gt: now } },
          ],
        },
      ],
    },
    { $addToSet: { readBy: String(userId) } }
  );

  return true;
}

export async function dismissUserNotificationService(userId: string, id: string) {
  const updated = await UserNotificationModel.findOneAndUpdate(
    {
      $and: [buildNotificationLookupFilter(id), { $or: buildUserAudienceFilter(userId) }],
    },
    {
      $addToSet: {
        dismissedBy: String(userId),
        readBy: String(userId),
      },
    },
    { new: true }
  ).lean();

  return updated;
}

export async function clearAllUserNotificationsService(userId: string) {
  const now = new Date();
  await UserNotificationModel.updateMany(
    {
      $and: [
        { $or: buildUserAudienceFilter(userId) },
        { dismissedBy: { $ne: String(userId) } },
        {
          $or: [
            { expiresAt: null },
            { expiresAt: { $exists: false } },
            { expiresAt: { $gt: now } },
          ],
        },
      ],
    },
    {
      $addToSet: {
        dismissedBy: String(userId),
        readBy: String(userId),
      },
    }
  );

  return true;
}
