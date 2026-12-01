import type { Request, Response, NextFunction } from "express";
import { analyzeResume } from "./ats.service";
import { AtsAnalysesCombinedReport } from "../reports/ats-analysis-combined-report.model";
import { logUserActivity } from "../users/user-activity.service";
import { HTTP_STATUS } from "../../../constants/http-status";
import {
  checkFeatureLimit,
  incrementFeatureUsage,
  getUserSubscriptionAndUsage,
} from "../subscriptions/subscription-limit.service";
import { verifyToken } from "../../../shared/utils/jwt.utils";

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
  return (req.query?.userId as string) || req.body?.userId;
}

export async function analyzeResumeController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = extractUserId(req);

    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required to run ATS analysis.",
      });
      return;
    }

    // 1. Backend validation of subscription expiry & feature limit
    const limitCheck = await checkFeatureLimit(userId, "ats_scan");
    if (!limitCheck.allowed) {
      res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        limitReached: true,
        isExpired: limitCheck.isExpired,
        feature: "ats_scan",
        message:
          limitCheck.message ||
          "Your plan limit has been reached. Upgrade your plan to continue.",
        data: limitCheck.details,
      });
      return;
    }

    const file = req.file;
    const resumeText = (req.body.resumeText || req.body.content || req.body.text || "") as string;

    if (!file && (!resumeText || resumeText.trim().length < 15)) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Please upload a resume file or provide resume text to analyze.",
      });
      return;
    }

    // 2. Perform ATS analysis
    const analysis = await analyzeResume(
      file || resumeText.trim(),
      req.body.targetJobRole,
      req.body.jobDescription,
    );

    let savedReportId: string | undefined = undefined;

    if (userId) {
      try {
        const saved = await AtsAnalysesCombinedReport.create({
          user_id: userId,
          target_job_role: analysis.targetJobRole,
          company: req.body.company?.trim() || "Target Role Application",
          overall_match_score: analysis.score,
          ats_parse_score: analysis.score,
          matched_skills: analysis.matchedSkills,
          missing_keywords: analysis.missingSkills,
          strengths: analysis.strengths,
          weaknesses: analysis.weaknesses,
          recommendations: analysis.recommendations,
          raw_summary: analysis.summary,
        });
        savedReportId = saved._id.toString();

        await logUserActivity(
          userId,
          "ats_scan",
          `ATS Compatibility Scan: ${analysis.targetJobRole} (${analysis.score}/100)`,
          `Evaluated ${analysis.targetJobRole} application with ${analysis.matchedSkills?.length || 0} matched skills`,
          { score: analysis.score, role: analysis.targetJobRole }
        );
      } catch (err) {
        console.error("Failed to persist ATS analysis report to history:", err);
      }

      // 3. Automatically record successful usage (failed operations do not reach here)
      try {
        await incrementFeatureUsage(userId, "ats_scan", {
          role: analysis.targetJobRole,
          score: analysis.score,
        });
      } catch (usageErr) {
        console.error("Failed to update ATS feature usage:", usageErr);
      }
    }

    // Retrieve fresh usage data to return to client
    let userSubscriptionData: any = null;
    if (userId) {
      try {
        userSubscriptionData = await getUserSubscriptionAndUsage(userId);
      } catch {}
    }

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Resume analyzed successfully.",
      data: {
        ...analysis,
        reportId: savedReportId,
        subscription: userSubscriptionData,
        usage: userSubscriptionData?.usage,
        remaining: userSubscriptionData?.usage?.atsScans?.remaining,
      },
    });
  } catch (error) {
    next(error);
  }
}
