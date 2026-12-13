import type { Request, Response, NextFunction } from "express";
import { analyzeResume } from "./ats.service";
import { AtsAnalysesCombinedReport } from "../reports/ats-analysis-combined-report.model";
import { JobResume } from "../resume/resume.model";
import { logUserActivity } from "../users/user-activity.service";
import { HTTP_STATUS } from "../../../constants/http-status";
import { Types } from "mongoose";
import { extractJobTitleFromJd, isGenericRoleName } from "../../../shared/utils/jd-parser.util";
import { UserModel } from "../users/user.model";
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

    const cachedUserStatus = (req as any).userStatus as string | undefined;
    let resolvedStatus = cachedUserStatus;
    if (!resolvedStatus) {
      const dbUser = await UserModel.findById(userId)
        .select("status isDeleted")
        .lean();

      if (!dbUser || (dbUser as any).isDeleted || dbUser.status === "Deleted") {
        res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          accountDeleted: true,
          message: "Your account has been deleted and can no longer be accessed.",
        });
        return;
      }

      if (dbUser.status === "Suspended") {
        res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          accountSuspended: true,
          message: "Your account has been suspended. Please contact support.",
        });
        return;
      }

      resolvedStatus = dbUser.status || "Active";
    }

    if (resolvedStatus === "Deactivated") {
      res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        accountDeactivated: true,
        message:
          "Your account is currently deactivated. Please reactivate your account in Danger Zone to access this feature.",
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

    const requestedJobResumeId =
      typeof req.body.jobResumeId === "string" && Types.ObjectId.isValid(req.body.jobResumeId.trim())
        ? req.body.jobResumeId.trim()
        : undefined;

    let linkedResumeDoc: any = null;
    if (requestedJobResumeId) {
      linkedResumeDoc = await JobResume.findOne({
        _id: new Types.ObjectId(requestedJobResumeId),
        user_id: new Types.ObjectId(userId),
      })
        .select("_id file_name resume_title job_description_raw")
        .lean()
        .catch(() => null);
    } else if (!file) {
      linkedResumeDoc = await JobResume.findOne({
        user_id: new Types.ObjectId(userId),
      })
        .sort({ updatedAt: -1, createdAt: -1 })
        .select("_id file_name resume_title job_description_raw")
        .lean()
        .catch(() => null);
    }

    const effectiveJobDescription =
      (typeof req.body.jobDescription === "string" && req.body.jobDescription.trim()) ||
      linkedResumeDoc?.job_description_raw ||
      "";

    const resolvedResumeName =
      file?.originalname?.trim() ||
      (typeof req.body.resumeName === "string" && req.body.resumeName.trim()) ||
      linkedResumeDoc?.file_name?.trim() ||
      linkedResumeDoc?.resume_title?.trim() ||
      "";

    // 2. Perform ATS analysis
    const analysis = await analyzeResume(
      file || resumeText.trim(),
      req.body.targetJobRole,
      effectiveJobDescription,
    );

    const jdMeta = extractJobTitleFromJd(effectiveJobDescription);
    const actualJdJobTitle =
      (!isGenericRoleName(analysis.targetJobRole) && analysis.targetJobRole) ||
      (!isGenericRoleName(jdMeta.jobTitle) && jdMeta.jobTitle) ||
      analysis.targetJobRole;
    const resolvedCompany =
      (typeof req.body.company === "string" && req.body.company.trim()) ||
      analysis.company ||
      jdMeta.company ||
      "Target Role Application";

    let savedReportId: string | undefined = undefined;
    let userSubscriptionData: any = null;

    if (userId) {
      try {
        const saved = await AtsAnalysesCombinedReport.create({
          user_id: userId,
          job_resume_id: linkedResumeDoc?._id,
          target_job_role: actualJdJobTitle,
          jd_job_title: actualJdJobTitle,
          resume_name: resolvedResumeName,
          report_name: actualJdJobTitle,
          company: resolvedCompany,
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
          `ATS Compatibility Scan: ${actualJdJobTitle} (${analysis.score}/100)`,
          `Evaluated ${resolvedResumeName || actualJdJobTitle} with ${analysis.matchedSkills?.length || 0} matched skills`,
          { score: analysis.score, role: actualJdJobTitle, resumeName: resolvedResumeName }
        );
      } catch (err) {
        console.error("Failed to persist ATS analysis report to history:", err);
      }

      // 3. Automatically record successful usage (failed operations do not reach here)
      try {
        userSubscriptionData = await incrementFeatureUsage(userId, "ats_scan", {
          role: analysis.targetJobRole,
          score: analysis.score,
        });
      } catch (usageErr) {
        console.error("Failed to update ATS feature usage:", usageErr);
        try {
          userSubscriptionData = await getUserSubscriptionAndUsage(userId);
        } catch {}
      }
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
