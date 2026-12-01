import type { Request, Response, NextFunction } from "express";
import {
  getUserSubscriptionAndUsage,
  checkFeatureLimit,
  incrementFeatureUsage,
  MeteredFeatureKey,
} from "./subscription-limit.service";
import { HTTP_STATUS } from "../../../constants/http-status";

const VALID_METERED_FEATURES = new Set<MeteredFeatureKey>([
  "mock_interview",
  "ats_scan",
  "ai_analysis",
  "resume_optimization",
  "question_bank",
]);

export async function getMySubscriptionHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required to view subscription details",
      });
      return;
    }

    const data = await getUserSubscriptionAndUsage(userId);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Subscription details and feature usage retrieved successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
}

export async function checkFeatureLimitHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const feature = (req.body?.feature || req.query?.feature) as MeteredFeatureKey;
    if (!feature || !VALID_METERED_FEATURES.has(feature)) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message:
          "Valid feature type ('mock_interview' | 'ats_scan' | 'ai_analysis' | 'resume_optimization' | 'question_bank') is required",
      });
      return;
    }

    const check = await checkFeatureLimit(userId, feature);

    if (!check.allowed) {
      res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        limitReached: true,
        isExpired: check.isExpired,
        feature,
        message: check.message,
        data: check.details,
      });
      return;
    }

    res.status(HTTP_STATUS.OK).json({
      success: true,
      allowed: true,
      data: check.details,
    });
  } catch (error) {
    next(error);
  }
}

export async function consumeFeatureLimitHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const feature = req.body?.feature as MeteredFeatureKey;
    if (!feature || !VALID_METERED_FEATURES.has(feature)) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message:
          "Valid feature type ('mock_interview' | 'ats_scan' | 'ai_analysis' | 'resume_optimization' | 'question_bank') is required",
      });
      return;
    }

    const check = await checkFeatureLimit(userId, feature);
    if (!check.allowed) {
      res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        limitReached: true,
        isExpired: check.isExpired,
        feature,
        message: check.message,
        data: check.details,
      });
      return;
    }

    await incrementFeatureUsage(
      userId,
      feature,
      typeof req.body?.metadata === "object" && req.body.metadata !== null
        ? req.body.metadata
        : undefined
    );

    const updatedDetails = await getUserSubscriptionAndUsage(userId);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      allowed: true,
      data: updatedDetails,
    });
  } catch (error) {
    next(error);
  }
}
