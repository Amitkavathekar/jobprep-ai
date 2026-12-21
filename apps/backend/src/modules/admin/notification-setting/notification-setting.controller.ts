import type { Request, Response, NextFunction } from "express";
import {
  getNotificationSettingsService,
  updateNotificationSettingService,
  createNotificationSettingService,
  deleteNotificationSettingService,
} from "./notification-setting.service";
import {
  dispatchBroadcastRuleAlert,
  processSubscriptionRenewalAlerts,
  getActiveMaintenanceAlertStatus,
  clearActiveMaintenanceAlerts,
} from "./notification-dispatcher.service";
import {
  getAdminInboxNotificationsService,
  markAllAdminInboxNotificationsReadService,
  markAdminInboxNotificationReadService,
  clearAllAdminInboxNotificationsService,
} from "./admin-inbox.service";
import { HTTP_STATUS } from "../../../constants/http-status";

// GET /api/admin/notifications
export const getNotificationSettings = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const settings = await getNotificationSettingsService();

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Notification settings fetched successfully from database",
      data: settings,
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/admin/notifications/:id
export const updateNotificationSetting = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    const setting = await updateNotificationSettingService(id, req.body);

    if (!setting) {
      res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Notification setting not found",
      });
      return;
    }

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Notification setting updated in database",
      data: setting,
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/admin/notifications
export const createNotificationSetting = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { category, title, description, enabled = true, channel = "website" } = req.body;

    if (!title) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Title is required",
      });
      return;
    }

    const newSetting = await createNotificationSettingService({
      category,
      title,
      description,
      enabled,
      channel,
    });

    res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: "Notification rule created in database",
      data: newSetting,
    });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/admin/notifications/:id
export const deleteNotificationSetting = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    const deleted = await deleteNotificationSettingService(id);

    if (!deleted) {
      res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Notification setting not found",
      });
      return;
    }

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Notification setting deleted from database",
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/admin/notifications/:id/broadcast
export const broadcastNotification = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    const { title, message, windowText, expiresAt } = req.body || {};

    if (id === "notif-mon-1") {
      const renewalResult = await processSubscriptionRenewalAlerts();
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: `Processed ${renewalResult.checked} expiring subscription(s), sent ${renewalResult.sent} alert(s).`,
        data: renewalResult,
      });
      return;
    }

    if (!message || !String(message).trim()) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Notification message is required",
      });
      return;
    }

    const result = await dispatchBroadcastRuleAlert(id, {
      title,
      message: String(message),
      windowText,
      expiresAt,
    });

    if (result.notFound) {
      res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Notification setting not found",
      });
      return;
    }

    if (result.disabled) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: result.message,
      });
      return;
    }

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/admin/notifications/inbox
export const getAdminInboxNotifications = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const inbox = await getAdminInboxNotificationsService();
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Admin inbox notifications fetched successfully",
      data: inbox,
    });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/admin/notifications/inbox/read-all
export const markAllAdminInboxNotificationsRead = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await markAllAdminInboxNotificationsReadService();
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "All admin notifications marked as read",
    });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/admin/notifications/inbox/:key/read
export const markAdminInboxNotificationRead = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const key = decodeURIComponent(String(req.params.key || ""));
    await markAdminInboxNotificationReadService(key);
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Admin notification marked as read",
    });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/admin/notifications/inbox/clear-all
export const clearAllAdminInboxNotifications = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await clearAllAdminInboxNotificationsService();
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "All admin notifications cleared",
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/admin/notifications/maintenance
export const getMaintenanceStatus = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const status = await getActiveMaintenanceAlertStatus();
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Maintenance status fetched successfully",
      data: status,
    });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/admin/notifications/maintenance
export const clearMaintenanceAlert = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const result = await clearActiveMaintenanceAlerts();
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};
