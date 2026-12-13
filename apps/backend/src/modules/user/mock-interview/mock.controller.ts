import type { Request, Response, NextFunction } from "express";
import { Types } from "mongoose";
import {
  getMockInterviewTargetRole,
  syncJobDescriptionForMock,
  chatWithAlex,
  evaluateAnswerWithGroq,
  generateDynamicQuestionsWithGroq,
  generateMockScorecardWithGroq,
} from "./mock.service";
import { logUserActivity } from "../users/user-activity.service";
import { MockInterviewsReport } from "../reports/mock-interview-report.model";
import { UserActivity } from "../users/user-activity.model";
import { SubscriptionUsageModel } from "../subscriptions/subscription-usage.model";
import { HTTP_STATUS } from "../../../constants/http-status";
import { verifyToken } from "../../../shared/utils/jwt.utils";
import {
  checkFeatureLimit,
  incrementFeatureUsage,
  getUserSubscriptionAndUsage,
} from "../subscriptions/subscription-limit.service";

function extractUserId(req: Request): string | undefined {
  if ((req as any).user?.id || (req as any).user?._id) {
    return (req as any).user.id || (req as any).user._id;
  }
  const token = req.headers.authorization?.split(" ")[1];
  if (token) {
    try {
      const decoded: any = verifyToken(token);
      if (decoded?.id || decoded?._id) {
        return decoded.id || decoded._id;
      }
    } catch {}
  }
  const qId = (req.query?.userId as string) || (req.query?.user_id as string);
  if (qId) return qId;
  const bId = req.body?.userId || req.body?.user_id;
  if (bId) return bId;
  return undefined;
}

export async function getTargetRoleController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = extractUserId(req);
    const localJd =
      (typeof req.body?.localJd === "string" ? req.body.localJd : undefined) ||
      (typeof req.body?.jobDescription === "string" ? req.body.jobDescription : undefined) ||
      (req.query.localJd as string);
    const resumeId =
      (typeof req.body?.resumeId === "string" ? req.body.resumeId : undefined) ||
      (req.query.resumeId as string);
    const data = await getMockInterviewTargetRole(userId, localJd, resumeId);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function syncJdController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = extractUserId(req);
    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required to sync job description.",
      });
      return;
    }

    const jobDescription =
      typeof req.body?.jobDescription === "string"
        ? req.body.jobDescription
        : typeof req.body?.localJd === "string"
        ? req.body.localJd
        : "";
    const resumeId =
      typeof req.body?.resumeId === "string" ? req.body.resumeId : undefined;

    if (jobDescription.trim().length < 10) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Job description must be at least 10 characters long.",
      });
      return;
    }

    const data = await syncJobDescriptionForMock(userId, jobDescription, resumeId);
    res.status(HTTP_STATUS.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function chatWithAlexController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = extractUserId(req);
    if (userId) {
      const limitCheck = await checkFeatureLimit(userId, "mock_interview");
      if (!limitCheck.allowed) {
        res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          limitReached: true,
          isExpired: limitCheck.isExpired,
          feature: "mock_interview",
          message:
            limitCheck.message ||
            "Your plan limit has been reached. Upgrade your plan to continue.",
          data: limitCheck.details,
        });
        return;
      }
    }

    const { message, history, targetRole, category, localJd } = req.body;
    if (!message || typeof message !== "string") {
      res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "A message string is required." });
      return;
    }

    const data = await chatWithAlex({ userId, message, history, targetRole, category, localJd });
    res.status(HTTP_STATUS.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function evaluateAnswerController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = extractUserId(req);

    // If candidate has reached limit, enforce plan upgrade
    if (userId) {
      const limitCheck = await checkFeatureLimit(userId, "mock_interview");
      if (!limitCheck.allowed) {
        res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          limitReached: true,
          isExpired: limitCheck.isExpired,
          feature: "mock_interview",
          message:
            limitCheck.message ||
            "Your plan limit has been reached. Upgrade your plan to continue.",
          data: limitCheck.details,
        });
        return;
      }
    }

    const { question, codeSnippet, category, hint, answer, difficulty, roleTitle, localJd } = req.body;
    if (!question) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Question is required." });
      return;
    }

    const data = await evaluateAnswerWithGroq({
      userId,
      question,
      codeSnippet,
      category,
      hint,
      answer: answer || "",
      difficulty,
      roleTitle,
      localJd,
    });

    res.status(HTTP_STATUS.OK).json({ success: true, data });
  } catch (error: any) {
    if (error?.isAiEvaluationError) {
      res.status(HTTP_STATUS.BAD_GATEWAY).json({
        success: false,
        message: error.message || "AI evaluation failed. Please retry your answer.",
      });
      return;
    }
    next(error);
  }
}

export async function generateQuestionsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = extractUserId(req);

    if (userId) {
      const limitCheck = await checkFeatureLimit(userId, "mock_interview");
      if (!limitCheck.allowed) {
        res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          limitReached: true,
          isExpired: limitCheck.isExpired,
          feature: "mock_interview",
          message:
            limitCheck.message ||
            "Your plan limit has been reached. Upgrade your plan to continue.",
          data: limitCheck.details,
        });
        return;
      }
    }

    const { category, count = 10, difficulty = "Medium", roleTitle, jdText, resumeId, resumeText, localJd } = req.body;

    const result = await generateDynamicQuestionsWithGroq({
      userId,
      category: category || "Theory & Core Concepts",
      count: Number(count) || 10,
      difficulty,
      roleTitle,
      jdText: jdText || localJd,
      resumeId,
      resumeText,
    });

    if (!result.success) {
      res.status(HTTP_STATUS.BAD_REQUEST).json(result);
      return;
    }

    res.status(HTTP_STATUS.OK).json(result);
  } catch (error) {
    next(error);
  }
}

export async function generateScorecardController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId =
      (req as any).user?.id ||
      (req as any).user?._id ||
      req.body?.userId ||
      req.body?.user_id ||
      extractUserId(req);

    if (userId) {
      const limitCheck = await checkFeatureLimit(userId, "mock_interview");
      if (!limitCheck.allowed) {
        res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          limitReached: true,
          isExpired: limitCheck.isExpired,
          feature: "mock_interview",
          message:
            limitCheck.message ||
            "Your plan limit has been reached. Upgrade your plan to continue.",
          data: limitCheck.details,
        });
        return;
      }
    }

    const { interviewType, difficulty, questions, answers, evaluations, roleTitle, localJd } = req.body;

    const data = await generateMockScorecardWithGroq({
      interviewType: interviewType || "Mock Interview",
      difficulty: difficulty || "Medium",
      questions: Array.isArray(questions) ? questions : [],
      answers: Array.isArray(answers) ? answers : [],
      evaluations: Array.isArray(evaluations) ? evaluations : undefined,
      roleTitle,
      localJd,
      userId,
    });

    let userSubscriptionData: any = null;
    if (userId) {
      const score = (data as any)?.overallScore || (data as any)?.score || 0;
      try {
        await logUserActivity(
          userId,
          "mock_interview",
          `Completed Mock Interview: ${interviewType || "Practice Session"} (${score}%)`,
          `Practiced ${Array.isArray(questions) ? questions.length : 0} questions for ${roleTitle || "Target Role"}`,
          { score, interviewType, roleTitle }
        );
      } catch {}

      // Automatically record successful mock interview usage (failed operations do not reach here)
      try {
        userSubscriptionData = await incrementFeatureUsage(userId, "mock_interview", {
          interviewType,
          score,
          roleTitle,
        });
      } catch (usageErr) {
        console.error("Failed to update Mock Interview feature usage:", usageErr);
        try {
          userSubscriptionData = await getUserSubscriptionAndUsage(userId);
        } catch {}
      }
    }

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: {
        ...(data as any),
        subscription: userSubscriptionData,
        usage: userSubscriptionData?.usage,
        remaining: userSubscriptionData?.usage?.mockInterviews?.remaining,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getMockInterviewsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId =
      (req as any).user?.id ||
      (req as any).user?._id ||
      (req.query?.userId as string) ||
      (req.query?.user_id as string);

    if (!userId || !Types.ObjectId.isValid(userId)) {
      res.status(HTTP_STATUS.OK).json({ success: true, data: [], count: 0 });
      return;
    }

    const userObjectId = new Types.ObjectId(userId);
    const countOnly = req.query?.countOnly === "1" || req.query?.summary === "1";

    if (countOnly) {
      const [reportsCount, activitiesCount, latestUsage] = await Promise.all([
        MockInterviewsReport.countDocuments({ user_id: userObjectId }),
        UserActivity.countDocuments({
          user_id: userObjectId,
          type: "mock_interview",
        }),
        SubscriptionUsageModel.findOne({ userId: userObjectId })
          .sort({ createdAt: -1 })
          .select("mockInterviewsUsed")
          .lean(),
      ]);

      const count = Math.max(
        reportsCount,
        activitiesCount,
        latestUsage?.mockInterviewsUsed || 0
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: [],
        count,
      });
      return;
    }

    const [reports, activitiesCount, latestUsage] = await Promise.all([
      MockInterviewsReport.find({ user_id: userObjectId })
        .sort({ created_at: -1, createdAt: -1 })
        .lean(),
      UserActivity.countDocuments({
        user_id: userObjectId,
        type: "mock_interview",
      }),
      SubscriptionUsageModel.findOne({ userId: userObjectId })
        .sort({ createdAt: -1 })
        .select("mockInterviewsUsed")
        .lean(),
    ]);

    const count = Math.max(
      reports.length,
      activitiesCount,
      latestUsage?.mockInterviewsUsed || 0
    );

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: reports,
      count,
    });
  } catch (error) {
    next(error);
  }
}
