import type { Request, Response, NextFunction } from "express";
import {
  analyzeJdAndResume,
  clearLatestAnalysis,
  generateEditorSuggestions,
  getLatestAnalysis,
  syncAnalysisResumeChanges,
} from "./ai-analysis.service";
import {
  generateInterviewPrep,
  getExistingInterviewPrep,
} from "../interview-prep/interview-prep.service";
import { logUserActivity } from "../users/user-activity.service";
import {
  checkFeatureLimit,
  incrementFeatureUsage,
  getUserSubscriptionAndUsage,
} from "../subscriptions/subscription-limit.service";

export async function analyzeController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const file = req.file;
    const resumeId =
      typeof (req.body.resumeId || req.body.jobResumeId) === "string"
        ? (req.body.resumeId || req.body.jobResumeId).trim()
        : undefined;

    if (!file && !resumeId) {
      res.status(400).json({
        success: false,
        message: "Please upload a PDF, DOCX, or TXT resume file.",
      });
      return;
    }

    const jobDescription = req.body.jobDescription || req.body.job_description || "";
    if (typeof jobDescription !== "string" || jobDescription.trim().length < 10) {
      res.status(400).json({
        success: false,
        message: "Job description is required and must be at least 10 characters long.",
      });
      return;
    }

    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(401).json({
        success: false,
        message: "Authentication required to analyze resume.",
      });
      return;
    }

    // Backend validation of subscription expiry & feature limit
    const limitCheck = await checkFeatureLimit(userId, "ai_analysis");
    if (!limitCheck.allowed) {
      res.status(403).json({
        success: false,
        limitReached: true,
        isExpired: limitCheck.isExpired,
        feature: "ai_analysis",
        message:
          limitCheck.message ||
          "Your plan limit has been reached. Upgrade your plan to continue.",
        data: limitCheck.details,
      });
      return;
    }

    const result = await analyzeJdAndResume(
      { file, resumeId },
      jobDescription.trim(),
      userId
    );

    let userSubscriptionData: any = null;
    try {
      userSubscriptionData = await incrementFeatureUsage(userId, "ai_analysis", {
        type: "ai_analysis",
        score: typeof result.score === "number" ? result.score : 0,
      });
    } catch (usageErr) {
      console.warn("Could not increment AI Analysis feature usage:", usageErr);
    }

    try {
      const fileName = file?.originalname || result.resumeFileName || "Resume";
      const score = typeof result.score === "number" ? result.score : 0;
      await logUserActivity(
        userId,
        "ai_analysis",
        `AI Resume Analysis: ${fileName} (${score}% Match)`,
        `Analyzed against target job requirements`,
        { score, fileName }
      );
    } catch {}

    // Automatically generate tailored Interview Prep questions & answers during Step 2 (if not already generated for this JD)
    try {
      const knownSubActive = userSubscriptionData?.hasActiveSubscription ?? limitCheck.details?.hasActiveSubscription;
      const existingPrep = await getExistingInterviewPrep(
        userId,
        jobDescription.trim(),
        result.jobResumeId,
        knownSubActive
      );
      if (!existingPrep) {
        const subDetails = userSubscriptionData || limitCheck.details;
        const qbUsage = subDetails?.usage?.questionBank;
        const prepAllowed = subDetails
          ? !subDetails.isExpired && !qbUsage?.isDisabled && !qbUsage?.limitReached
          : (await checkFeatureLimit(userId, "question_bank")).allowed;

        if (prepAllowed) {
          const prepResult = await generateInterviewPrep(userId, {
            jobDescription: jobDescription.trim(),
            jobResumeId: result.jobResumeId,
            knownHasActiveSubscription: knownSubActive,
          });
          if (prepResult) {
            userSubscriptionData = await incrementFeatureUsage(userId, "question_bank", {
              source: "ai_analysis_step2",
              role: prepResult.jobTitle,
            });
            await logUserActivity(
              userId,
              "interview_prep",
              `Generated Tailored Interview Question Bank`,
              `Curated domain-specific Q&As and personalized study plan`,
              { role: prepResult.jobTitle }
            );
          }
        }
      }
    } catch (prepErr) {
      console.warn("Interview prep generation warning during Step 2 validation:", prepErr);
    }

    if (!userSubscriptionData) {
      try {
        userSubscriptionData = await getUserSubscriptionAndUsage(userId);
      } catch {}
    }

    res.status(200).json({
      success: true,
      message: "Resume & Job Description analyzed and Interview Prep generated successfully.",
      data: {
        ...result,
        subscription: userSubscriptionData,
        usage: userSubscriptionData?.usage,
        remaining: userSubscriptionData?.usage?.aiAnalyses?.remaining,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getLatestAnalysisController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(401).json({
        success: false,
        message: "Authentication required to retrieve analysis.",
      });
      return;
    }

    const details = await getUserSubscriptionAndUsage(userId);
    if (details.isExpired || !details.featurePermissions?.aiAnalysis || details.usage?.aiAnalyses?.isDisabled) {
      res.status(403).json({
        success: false,
        limitReached: true,
        isExpired: details.isExpired,
        feature: "ai_analysis",
        message: details.isExpired
          ? "Your subscription has expired. Upgrade your plan to continue."
          : "AI Analysis is not enabled on your current plan. Upgrade your plan to unlock access.",
        data: details,
      });
      return;
    }

    const result = await getLatestAnalysis(userId);

    if (!result) {
      res.status(404).json({
        success: false,
        message: "No previous analysis found for this user.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function clearLatestAnalysisController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(401).json({
        success: false,
        message: "Authentication required to clear analysis state.",
      });
      return;
    }

    await clearLatestAnalysis(userId);

    res.status(200).json({
      success: true,
      message: "Job description and resume state cleared successfully.",
    });
  } catch (error) {
    next(error);
  }
}

export async function getEditorSuggestionsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(401).json({
        success: false,
        message: "Authentication required to generate resume editor suggestions.",
      });
      return;
    }

    const {
      parsedResume,
      sections,
      jobDescription,
      missingKeywords,
      matchedKeywords,
      gaps,
    } = req.body || {};

    const suggestions = await generateEditorSuggestions(userId, {
      parsedResume,
      sections,
      jobDescription,
      missingKeywords,
      matchedKeywords,
      gaps,
    });

    res.status(200).json({
      success: true,
      data: suggestions,
    });
  } catch (error) {
    next(error);
  }
}

export async function syncAnalysisResumeController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(401).json({
        success: false,
        message: "Authentication required to sync analysis changes.",
      });
      return;
    }

    const { analysisId, parsedResume, sections, appliedSuggestionIds } = req.body || {};

    const updated = await syncAnalysisResumeChanges(userId, {
      analysisId,
      parsedResume,
      sections,
      appliedSuggestionIds,
    });

    if (!updated) {
      res.status(404).json({
        success: false,
        message: "No active AI analysis found to update.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}
