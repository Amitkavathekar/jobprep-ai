import { Router } from "express";
import { authenticate } from "../../../middlewares/auth.middleware";
import { authorizeRoles } from "../../../middlewares/role.middleware";
import {
  getNotificationSettings,
  updateNotificationSetting,
  createNotificationSetting,
  deleteNotificationSetting,
  broadcastNotification,
  getAdminInboxNotifications,
  markAllAdminInboxNotificationsRead,
  markAdminInboxNotificationRead,
  clearAllAdminInboxNotifications,
} from "./notification-setting.controller";

const router = Router();

// Admin live notification inbox (user queries & account deletion requests)
router.get("/inbox", authenticate, authorizeRoles("admin"), getAdminInboxNotifications);
router.patch("/inbox/read-all", authenticate, authorizeRoles("admin"), markAllAdminInboxNotificationsRead);
router.patch("/inbox/clear-all", authenticate, authorizeRoles("admin"), clearAllAdminInboxNotifications);
router.delete("/inbox/clear-all", authenticate, authorizeRoles("admin"), clearAllAdminInboxNotifications);
router.patch("/inbox/:key/read", authenticate, authorizeRoles("admin"), markAdminInboxNotificationRead);

router.get("/", getNotificationSettings);
router.put("/:id", updateNotificationSetting);
router.post("/", createNotificationSetting);
router.post("/:id/broadcast", broadcastNotification);
router.delete("/:id", deleteNotificationSetting);

export default router;
