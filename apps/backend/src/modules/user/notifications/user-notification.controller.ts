import type { Request, Response, NextFunction } from "express";
import {
  getUserNotificationsService,
  markUserNotificationReadService,
  markAllUserNotificationsReadService,
  dismissUserNotificationService,
  clearAllUserNotificationsService,
} from "./user-notification.service";
import { syncSubscriptionRenewalAlertForUser } from "../../admin/notification-setting/notification-dispatcher.service";
import { HTTP_STATUS } from "../../../constants/http-status";

export const getUserNotifications = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    if (userId === "admin") {
      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: { notifications: [], unreadCount: 0 },
      });
      return;
    }

    await syncSubscriptionRenewalAlertForUser(String(userId)).catch(() => {});
    const result = await getUserNotificationsService(String(userId));
    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const markUserNotificationRead = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const id = String(req.params.id || "");
    const updated = await markUserNotificationReadService(String(userId), id);
    if (!updated) {
      res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Notification not found",
      });
      return;
    }

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Notification marked as read",
    });
  } catch (error) {
    next(error);
  }
};

export const markAllUserNotificationsRead = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    await markAllUserNotificationsReadService(String(userId));
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "All notifications marked as read",
    });
  } catch (error) {
    next(error);
  }
};

export const dismissUserNotification = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const id = String(req.params.id || "");
    const updated = await dismissUserNotificationService(String(userId), id);
    if (!updated) {
      res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Notification not found",
      });
      return;
    }

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Notification dismissed",
    });
  } catch (error) {
    next(error);
  }
};

export const clearAllUserNotifications = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    if (userId === "admin") {
      res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: "Forbidden: Use admin notification endpoints",
      });
      return;
    }

    await clearAllUserNotificationsService(String(userId));
    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "All notifications cleared",
    });
  } catch (error) {
    next(error);
  }
};
