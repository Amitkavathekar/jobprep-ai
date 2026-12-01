import { Router } from "express";
import {
  getNotificationSettings,
  updateNotificationSetting,
  createNotificationSetting,
  deleteNotificationSetting,
  broadcastNotification,
} from "./notification-setting.controller";

const router = Router();

router.get("/", getNotificationSettings);
router.put("/:id", updateNotificationSetting);
router.post("/", createNotificationSetting);
router.post("/:id/broadcast", broadcastNotification);
router.delete("/:id", deleteNotificationSetting);

export default router;
