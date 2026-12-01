import { Router } from "express";
import { authenticate } from "../../../middlewares/auth.middleware";
import {
  getUserNotifications,
  markUserNotificationRead,
  markAllUserNotificationsRead,
  dismissUserNotification,
} from "./user-notification.controller";

const router = Router();

router.get("/", authenticate, getUserNotifications);
router.patch("/read-all", authenticate, markAllUserNotificationsRead);
router.patch("/:id/read", authenticate, markUserNotificationRead);
router.patch("/:id/dismiss", authenticate, dismissUserNotification);

export default router;
