import type { Request, Response, NextFunction } from "express";
import { analyzeResume } from "./ats.service";
import { AtsAnalysesCombinedReport } from "../reports/ats-analysis-combined-report.model";
import { JobResume } from "../resume/resume.model";
import { uploadAndCreateResume } from "../resume/resume.service";
import { extractResumeText } from "../../../services/pdf-parser.service";
import { computeSha256 } from "../../../services/resume-parser.service";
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
    const rawBodyResumeText = (req.body.resumeText || req.body.content || req.body.text || "") as string;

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
        .select("_id file_name resume_title job_description_raw resume_raw_text job_title")
        .lean()
        .catch(() => null);
    }

    const resumeText =
      rawBodyResumeText.trim() ||
      (typeof linkedResumeDoc?.resume_raw_text === "string" ? linkedResumeDoc.resume_raw_text.trim() : "");

    if (!file && (!resumeText || resumeText.length < 15)) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Please upload a resume file or provide resume text to analyze.",
      });
      return;
    }

    if (linkedResumeDoc?._id) {
      linkedResumeDoc = await JobResume.findOne({
        _id: new Types.ObjectId(String(linkedResumeDoc._id)),
        user_id: new Types.ObjectId(userId),
      })
        .select("_id file_name resume_title candidate_name personal_details job_description_raw resume_raw_text job_title latest_company_name is_parsed ats_score")
        .lean()
        .catch(() => linkedResumeDoc);
    }

    // Persist newly uploaded resume file into JobResume so it stays saved across dashboard visits
    if (file && !linkedResumeDoc) {
      try {
        const uploaded = await uploadAndCreateResume(userId, file, {
          jobTitle: typeof req.body.targetJobRole === "string" ? req.body.targetJobRole : undefined,
        });
        if (uploaded?.resume) {
          linkedResumeDoc = uploaded.resume;
        }
      } catch (persistErr) {
        console.warn("Structured resume parse failed during ATS scan; saving fallback resume record:", persistErr);
        try {
          const fallbackText = await extractResumeText(file).catch(() => "");
          const fileHash = computeSha256(file.buffer);
          const cleanName = file.originalname.replace(/\.[^/.]+$/, "").trim() || "Uploaded Resume";
          const createdFallback = await JobResume.create({
            user_id: new Types.ObjectId(userId),
            resume_title: cleanName,
            job_title: typeof req.body.targetJobRole === "string" ? req.body.targetJobRole.trim() : "",
            resume_raw_text: fallbackText,
            file_name: file.originalname,
            file_size: file.size,
            file_hash: fileHash,
            is_parsed: false,
            ats_score: 0,
          });
          linkedResumeDoc = createdFallback.toObject();
        } catch (fallbackErr) {
          console.error("Fallback JobResume persistence failed:", fallbackErr);
        }
      }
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
    const realCompany =
      (typeof req.body.company === "string" &&
        !/^(?:n\/a|na|none|not\s*specified|\[company\s*name\]|target\s*role\s*application)$/i.test(req.body.company.trim()) &&
        req.body.company.trim()) ||
      (analysis.company &&
        !/^(?:n\/a|na|none|not\s*specified|\[company\s*name\]|target\s*role\s*application)$/i.test(analysis.company.trim()) &&
        analysis.company.trim()) ||
      (jdMeta.company &&
        !/^(?:n\/a|na|none|not\s*specified|\[company\s*name\]|target\s*role\s*application)$/i.test(jdMeta.company.trim()) &&
        jdMeta.company.trim()) ||
      "";
    const resolvedCompany = realCompany || "Target Role Application";

    let savedReportId: string | undefined = undefined;
    let savedCreatedAt: string | undefined = undefined;
    let userSubscriptionData: any = null;

    if (userId) {
      try {
        const resolvedJobTitle = !isGenericRoleName(actualJdJobTitle)
          ? actualJdJobTitle.trim()
          : "";

        if (linkedResumeDoc?._id) {
          const updateSet: Record<string, any> = {
            ats_score: analysis.score,
          };
          if (resolvedJobTitle) updateSet.job_title = resolvedJobTitle;
          if (realCompany) updateSet.latest_company_name = realCompany;
          if (!linkedResumeDoc.resume_raw_text && resumeText.trim()) {
            updateSet.resume_raw_text = resumeText.trim();
          }
          if (!linkedResumeDoc.job_description_raw && effectiveJobDescription) {
            updateSet.job_description_raw = effectiveJobDescription;
          }
          if (!linkedResumeDoc.file_name && resolvedResumeName) {
            updateSet.file_name = resolvedResumeName;
          }
          if (!String(linkedResumeDoc.resume_title || "").trim()) {
            updateSet.resume_title = "[Company Name] - [Job Title]";
          }

          await JobResume.findByIdAndUpdate(linkedResumeDoc._id, {
            $set: updateSet,
          }).catch(() => {});
        } else if (resumeText.trim().length >= 15) {
          // Ensure Step 4 ATS-scanned resume always appears in Dashboard Resumes directory
          const cleanBaseName = resolvedResumeName
            ? resolvedResumeName.replace(/\.[^/.]+$/, "").trim()
            : "Resume";
          const createdResume = await JobResume.create({
            user_id: new Types.ObjectId(userId),
            resume_title: "[Company Name] - [Job Title]",
            job_title: resolvedJobTitle,
            latest_company_name: realCompany,
            resume_raw_text: resumeText.trim(),
            job_description_raw: effectiveJobDescription,
            file_name: resolvedResumeName || `${cleanBaseName}.txt`,
            is_parsed: false,
            ats_score: analysis.score,
          });
          linkedResumeDoc = createdResume.toObject();
        }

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
        savedCreatedAt = saved.created_at
          ? new Date(saved.created_at).toISOString()
          : new Date().toISOString();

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
        id: savedReportId,
        reportId: savedReportId,
        jobResumeId: linkedResumeDoc?._id ? String(linkedResumeDoc._id) : undefined,
        resumeName: resolvedResumeName,
        createdAt: savedCreatedAt,
        subscription: userSubscriptionData,
        usage: userSubscriptionData?.usage,
        remaining: userSubscriptionData?.usage?.atsScans?.remaining,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getAtsScanHistoryController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = extractUserId(req);
    if (!userId) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required to view ATS scan history.",
      });
      return;
    }

    if (userId === "admin" || !Types.ObjectId.isValid(String(userId))) {
      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: { scans: [], resumes: [] },
      });
      return;
    }

    const userObjectId = new Types.ObjectId(String(userId));
    const [rawScans, resumes] = await Promise.all([
      AtsAnalysesCombinedReport.find({ user_id: userObjectId })
        .populate("job_resume_id", "resume_title file_name job_title ats_score createdAt updatedAt")
        .sort({ created_at: -1 })
        .limit(25)
        .lean(),
      JobResume.find({ user_id: userObjectId })
        .sort({ is_pinned: -1, updatedAt: -1 })
        .select("_id resume_title file_name job_title ats_score createdAt updatedAt")
        .limit(25)
        .lean(),
    ]);

    const scans = rawScans.map((doc: any) => {
      const linked = doc.job_resume_id && typeof doc.job_resume_id === "object" ? doc.job_resume_id : null;
      return {
        id: doc._id.toString(),
        reportId: doc._id.toString(),
        jobResumeId: linked?._id ? linked._id.toString() : doc.job_resume_id ? String(doc.job_resume_id) : undefined,
        resumeName:
          (doc.resume_name && String(doc.resume_name).trim()) ||
          (linked?.file_name && String(linked.file_name).trim()) ||
          (linked?.resume_title && String(linked.resume_title).trim()) ||
          "Uploaded Resume",
        targetJobRole: doc.jd_job_title || doc.target_job_role || "Target Role",
        score: typeof doc.overall_match_score === "number" ? doc.overall_match_score : doc.ats_parse_score || 0,
        summary: doc.raw_summary || "",
        matchedSkills: Array.isArray(doc.matched_skills) ? doc.matched_skills : [],
        missingSkills: Array.isArray(doc.missing_keywords) ? doc.missing_keywords : [],
        recommendations: Array.isArray(doc.recommendations) ? doc.recommendations : [],
        createdAt: doc.created_at ? new Date(doc.created_at).toISOString() : new Date().toISOString(),
      };
    });

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: {
        scans,
        resumes: resumes.map((r: any) => ({
          id: r._id.toString(),
          resumeTitle: r.resume_title || r.file_name || "Untitled Resume",
          fileName: r.file_name || "",
          jobTitle: r.job_title || "",
          atsScore: typeof r.ats_score === "number" ? r.ats_score : 0,
          createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : undefined,
          updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined,
        })),
      },
    });
  } catch (error) {
    next(error);
  }
}
