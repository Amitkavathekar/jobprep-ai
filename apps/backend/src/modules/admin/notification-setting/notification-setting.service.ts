import { NotificationSettingModel } from "./notification-setting.model";
import { logAdminActivity } from "../activity-log/activity-log.service";

export const DEFAULT_NOTIFICATIONS = [
  {
    notificationId: "notif-mon-1",
    category: "monetization",
    title: "Subscription Renewal Alert",
    description: "Send automated expiry notice 3 days prior to membership plan expiration.",
    enabled: true,
    channel: "email",
  },
  {
    notificationId: "notif-mon-3",
    category: "monetization",
    title: "Exclusive Plan Coupon Announcement",
    description: "Notify eligible candidates when special discount coupons (e.g. FESTIVE25, STUDENT50) are active.",
    enabled: true,
    channel: "website",
  },
  {
    notificationId: "notif-sup-1",
    category: "support",
    title: "Admin Ticket Response Alert",
    description: "Notify candidate immediately when support team posts a reply to their query.",
    enabled: true,
    channel: "email",
  },
  {
    notificationId: "notif-sys-1",
    category: "system",
    title: "System Maintenance Window Alert",
    description: "Broadcast planned system upgrade window to active candidates 24h prior.",
    enabled: true,
    channel: "website",
  },
];

const DEFAULT_CHANNEL_BY_ID = new Map<string, "email" | "website">(
  DEFAULT_NOTIFICATIONS.map((item) => [item.notificationId, item.channel as "email" | "website"])
);

let defaultsEnsured = false;
let ensureDefaultsPromise: Promise<void> | null = null;
const SETTINGS_CACHE_TTL_MS = 30_000;
let cachedSettings: any[] | null = null;
let cachedSettingsExpiresAt = 0;

export function invalidateNotificationSettingsCache(): void {
  cachedSettings = null;
  cachedSettingsExpiresAt = 0;
}

export async function ensureDefaultNotificationSettings() {
  if (defaultsEnsured) return;
  if (ensureDefaultsPromise) return ensureDefaultsPromise;

  ensureDefaultsPromise = (async () => {
    const existing = await NotificationSettingModel.find({
      notificationId: { $in: DEFAULT_NOTIFICATIONS.map((item) => item.notificationId) },
    })
      .select("notificationId channel")
      .lean();

    const existingById = new Map(existing.map((item) => [item.notificationId, item]));
    const missingDefaults = DEFAULT_NOTIFICATIONS.filter(
      (item) => !existingById.has(item.notificationId)
    );

    if (missingDefaults.length > 0) {
      await NotificationSettingModel.insertMany(missingDefaults, { ordered: false }).catch(
        () => {}
      );
      invalidateNotificationSettingsCache();
    }

    // Ensure the 4 built-in default rules always use their assigned default channel
    const channelUpdates = DEFAULT_NOTIFICATIONS.filter((def) => {
      const current = existingById.get(def.notificationId);
      return current && current.channel !== def.channel;
    });
    if (channelUpdates.length > 0) {
      await NotificationSettingModel.bulkWrite(
        channelUpdates.map((def) => ({
          updateOne: {
            filter: { notificationId: def.notificationId },
            update: { $set: { channel: def.channel as "email" | "website" } },
          },
        }))
      );
      invalidateNotificationSettingsCache();
    }

    defaultsEnsured = true;
  })().finally(() => {
    ensureDefaultsPromise = null;
  });

  return ensureDefaultsPromise;
}

export async function getNotificationSettingsService() {
  const now = Date.now();
  if (cachedSettings && cachedSettingsExpiresAt > now) {
    return cachedSettings;
  }
  await ensureDefaultNotificationSettings();
  const settings = await NotificationSettingModel.find().sort({ createdAt: 1 }).lean();
  cachedSettings = settings;
  cachedSettingsExpiresAt = Date.now() + SETTINGS_CACHE_TTL_MS;
  return settings;
}

export async function updateNotificationSettingService(
  id: string,
  data: {
    enabled?: boolean;
    channel?: "email" | "website";
    title?: string;
    description?: string;
    category?: string;
  }
) {
  const setting = await NotificationSettingModel.findOne({
    $or: [{ _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }, { notificationId: id }],
  });

  if (!setting) {
    return null;
  }

  const lockedDefaultChannel = DEFAULT_CHANNEL_BY_ID.get(setting.notificationId);
  if (data.enabled !== undefined) setting.enabled = Boolean(data.enabled);
  if (lockedDefaultChannel) {
    setting.channel = lockedDefaultChannel;
  } else if (data.channel !== undefined) {
    setting.channel = data.channel;
  }
  if (data.title !== undefined) setting.title = data.title;
  if (data.description !== undefined) setting.description = data.description;
  if (data.category !== undefined) setting.category = data.category;

  await setting.save();
  invalidateNotificationSettingsCache();

  await logAdminActivity(
    `Updated notification setting "${setting.title}" (${
      setting.enabled ? "Enabled" : "Disabled"
    }, Channel: ${setting.channel})`,
    `Notification: ${setting.title}`,
    "Settings"
  );

  return setting;
}

export async function createNotificationSettingService(data: {
  category?: string;
  title: string;
  description?: string;
  enabled?: boolean;
  channel?: "email" | "website";
}) {
  const notificationId = `notif-${data.category || "sys"}-${Date.now().toString(36)}`;

  const newSetting = await NotificationSettingModel.create({
    notificationId,
    category: data.category || "system",
    title: data.title,
    description: data.description || "",
    enabled: Boolean(data.enabled ?? true),
    channel: data.channel || "website",
  });
  invalidateNotificationSettingsCache();

  await logAdminActivity(
    `Created new notification rule "${data.title}"`,
    `Notification: ${data.title}`,
    "Settings"
  );

  return newSetting;
}

export async function deleteNotificationSettingService(id: string) {
  const deleted = await NotificationSettingModel.findOneAndDelete({
    $or: [{ _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }, { notificationId: id }],
  });
  invalidateNotificationSettingsCache();

  return deleted;
}
