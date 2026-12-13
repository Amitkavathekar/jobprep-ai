import type { Request, Response, NextFunction } from "express";
import {
  getExistingInterviewPrep,
  generateInterviewPrep,
} from "./interview-prep.service";
import { HTTP_STATUS } from "../../../constants/http-status";
import {
  checkFeatureLimit,
  incrementFeatureUsage,
  getUserSubscriptionAndUsage,
} from "../subscriptions/subscription-limit.service";


export async function getInterviewPrepController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required to view interview preparation.",
      });
      return;
    }

    let details = await getUserSubscriptionAndUsage(userId);
    if (
      details.isExpired ||
      !details.featurePermissions?.technicalQuestionBank ||
      details.usage?.questionBank?.isDisabled
    ) {
      res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        limitReached: true,
        isExpired: details.isExpired,
        feature: "question_bank",
        message: details.isExpired
          ? "Your subscription has expired. Upgrade your plan to continue."
          : "Interview Prep is not enabled on your current plan. Upgrade your plan to unlock access.",
        data: details,
      });
      return;
    }

    const jobDescription =
      typeof req.query.jobDescription === "string" ? req.query.jobDescription.trim() : undefined;
    const jobResumeId =
      typeof req.query.jobResumeId === "string" ? req.query.jobResumeId.trim() : undefined;

    let data = await getExistingInterviewPrep(
      userId,
      jobDescription,
      jobResumeId,
      details.hasActiveSubscription
    );

    if (!data) {
      if (details.usage?.questionBank?.limitReached) {
        res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          limitReached: true,
          isExpired: details.isExpired,
          feature: "question_bank",
          message: `Your Interview Prep limit (${details.usage.questionBank.limit}) has been reached. Upgrade your plan to continue.`,
          data: details,
        });
        return;
      }

      data = await generateInterviewPrep(userId, {
        jobDescription,
        jobResumeId,
        knownHasActiveSubscription: details.hasActiveSubscription,
      });
      if (data) {
        try {
          details = await incrementFeatureUsage(userId, "question_bank", {
            role: data.jobTitle,
            totalQuestions: data.totalQuestions,
          });
        } catch (usageErr) {
          console.warn("Could not increment Interview Prep feature usage:", usageErr);
        }
      }
    }

    if (!data) {
      res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        notGenerated: true,
        message:
          "No Job Description found yet. Please paste a Job Description in Job & Resume to generate tailored interview questions and answers.",
      });
      return;
    }

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Interview preparation question bank retrieved successfully.",
      data: {
        ...data,
        hasActiveSubscription: details.hasActiveSubscription,
        subscription: details,
        usage: details.usage,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function regenerateInterviewPrepController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required to regenerate interview preparation.",
      });
      return;
    }

    const jobDescription =
      typeof (req.body?.jobDescription || req.body?.job_description) === "string"
        ? (req.body.jobDescription || req.body.job_description).trim()
        : undefined;
    const jobResumeId =
      typeof req.body?.jobResumeId === "string" ? req.body.jobResumeId.trim() : undefined;
    const force = Boolean(req.body?.force);

    if (!force && jobDescription) {
      const existing = await getExistingInterviewPrep(userId, jobDescription, jobResumeId);
      if (existing) {
        const currentDetails = await getUserSubscriptionAndUsage(userId);
        res.status(HTTP_STATUS.OK).json({
          success: true,
          message: "Interview preparation questions already match the job description.",
          data: {
            ...existing,
            hasActiveSubscription: currentDetails.hasActiveSubscription,
            subscription: currentDetails,
            usage: currentDetails.usage,
            remaining: currentDetails.usage?.questionBank?.remaining,
          },
        });
        return;
      }
    }

    const limitCheck = await checkFeatureLimit(userId, "question_bank");
    if (!limitCheck.allowed) {
      res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        limitReached: true,
        isExpired: limitCheck.isExpired,
        feature: "question_bank",
        message:
          limitCheck.message ||
          "Your Interview Prep limit has been reached. Upgrade your plan to continue.",
        data: limitCheck.details,
      });
      return;
    }

    const data = await generateInterviewPrep(userId, {
      jobDescription,
      jobResumeId,
      knownHasActiveSubscription: limitCheck.details?.hasActiveSubscription,
    });

    if (!data) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Failed to generate interview preparation questions. Ensure a valid JD is provided.",
      });
      return;
    }

    let updatedDetails = limitCheck.details;
    try {
      updatedDetails = await incrementFeatureUsage(userId, "question_bank", {
        role: data.jobTitle,
        totalQuestions: data.totalQuestions,
      });
    } catch (usageErr) {
      console.warn("Could not increment Interview Prep feature usage:", usageErr);
    }

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Interview preparation questions regenerated and saved successfully.",
      data: {
        ...data,
        hasActiveSubscription: Boolean(updatedDetails?.hasActiveSubscription),
        subscription: updatedDetails,
        usage: updatedDetails?.usage,
        remaining: updatedDetails?.usage?.questionBank?.remaining,
      },
    });
  } catch (error) {
    next(error);
  }
}

