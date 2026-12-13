import { Router } from "express";
import {
  getNotificationSettings,
  updateNotificationSetting,
  createNotificationSetting,
  deleteNotificationSetting,
  broadcastNotification,
  getAdminInboxNotifications,
  markAllAdminInboxNotificationsRead,
  markAdminInboxNotificationRead,
} from "./notification-setting.controller";

const router = Router();

// Admin live notification inbox (user queries & account deletion requests)
router.get("/inbox", getAdminInboxNotifications);
router.patch("/inbox/read-all", markAllAdminInboxNotificationsRead);
router.patch("/inbox/:key/read", markAdminInboxNotificationRead);

router.get("/", getNotificationSettings);
router.put("/:id", updateNotificationSetting);
router.post("/", createNotificationSetting);
router.post("/:id/broadcast", broadcastNotification);
router.delete("/:id", deleteNotificationSetting);

export default router;
