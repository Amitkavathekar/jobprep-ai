import { Router } from "express";
import { authenticate } from "../../../middlewares/auth.middleware";
import { authorizeRoles } from "../../../middlewares/role.middleware";
import {
  getUserNotifications,
  markUserNotificationRead,
  markAllUserNotificationsRead,
  dismissUserNotification,
  clearAllUserNotifications,
} from "./user-notification.controller";

const router = Router();

router.get("/", authenticate, getUserNotifications);
router.patch("/read-all", authenticate, authorizeRoles("user"), markAllUserNotificationsRead);
router.patch("/clear-all", authenticate, authorizeRoles("user"), clearAllUserNotifications);
router.delete("/clear-all", authenticate, authorizeRoles("user"), clearAllUserNotifications);
router.patch("/:id/read", authenticate, authorizeRoles("user"), markUserNotificationRead);
router.patch("/:id/dismiss", authenticate, authorizeRoles("user"), dismissUserNotification);

export default router;
