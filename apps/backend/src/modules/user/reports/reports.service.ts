import { Types } from "mongoose";
import {
  AtsAnalysesCombinedReport,
  IAtsAnalysesCombinedReport,
} from "./ats-analysis-combined-report.model";
import {
  MockInterviewsReport,
  IMockInterviewsReport,
} from "./mock-interview-report.model";
import { AiAnalysis } from "../ai-analysis/ai-analysis.model";
import { JobResume } from "../resume/resume.model";
import {
  extractJobTitleFromJd,
  isGenericRoleName,
} from "../../../shared/utils/jd-parser.util";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface PaginationOptions {
  page?: number;
  limit?: number;
  search?: string;
  minScore?: number;
}

export async function getUserATSReports(
  userId: string,
  options: PaginationOptions = {}
) {
  const page = Math.max(1, options.page || 1);
  const limit = Math.max(1, Math.min(50, options.limit || 10));
  const skip = (page - 1) * limit;

  const query: Record<string, unknown> = {
    user_id: new Types.ObjectId(userId),
  };

  if (options.search && options.search.trim()) {
    const searchRegex = new RegExp(escapeRegex(options.search.trim()), "i");
    query.$or = [
      { target_job_role: searchRegex },
      { jd_job_title: searchRegex },
      { report_name: searchRegex },
      { resume_name: searchRegex },
      { company: searchRegex },
      { matched_skills: searchRegex },
    ];
  }

  if (typeof options.minScore === "number" && !isNaN(options.minScore)) {
    query.overall_match_score = { $gte: options.minScore };
  }

  const [rawItems, total] = await Promise.all([
    AtsAnalysesCombinedReport.find(query)
      .populate("job_resume_id", "file_name resume_title job_description_raw job_title")
      .sort({ created_at: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AtsAnalysesCombinedReport.countDocuments(query),
  ]);

  const needsFallback = rawItems.some(
    (it: any) => !it.resume_name || isGenericRoleName(it.jd_job_title || it.target_job_role)
  );

  let aiAnalyses: any[] = [];
  let latestResume: any = null;
  if (needsFallback) {
    const userObjectId = new Types.ObjectId(userId);
    [aiAnalyses, latestResume] = await Promise.all([
      AiAnalysis.find({ user_id: userObjectId })
        .sort({ created_at: -1 })
        .limit(20)
        .select("job_description resume_file_name job_resume_id created_at")
        .lean(),
      JobResume.findOne({ user_id: userObjectId })
        .sort({ updatedAt: -1, createdAt: -1 })
        .select("file_name resume_title job_description_raw")
        .lean(),
    ]);
  }

  const items = rawItems.map((it: any) => {
    const linkedResume = it.job_resume_id && typeof it.job_resume_id === "object" ? it.job_resume_id : null;
    const itemTime = it.created_at ? new Date(it.created_at).getTime() : 0;

    let matchedAi: any = null;
    if (aiAnalyses.length > 0) {
      matchedAi =
        aiAnalyses.find((a) => {
          const aTime = a.created_at ? new Date(a.created_at).getTime() : 0;
          return Math.abs(aTime - itemTime) <= 24 * 60 * 60 * 1000 && a.job_description;
        }) || aiAnalyses.find((a) => Boolean(a.job_description));
    }

    const resumeName =
      (it.resume_name && String(it.resume_name).trim()) ||
      (linkedResume?.file_name && String(linkedResume.file_name).trim()) ||
      (linkedResume?.resume_title && String(linkedResume.resume_title).trim()) ||
      (matchedAi?.resume_file_name && String(matchedAi.resume_file_name).trim()) ||
      (latestResume?.file_name && String(latestResume.file_name).trim()) ||
      (latestResume?.resume_title && String(latestResume.resume_title).trim()) ||
      "";

    const jdSource =
      linkedResume?.job_description_raw ||
      matchedAi?.job_description ||
      latestResume?.job_description_raw ||
      "";
    const extractedFromJd = extractJobTitleFromJd(jdSource);

    const resolvedJdTitle =
      (!isGenericRoleName(it.jd_job_title) && it.jd_job_title) ||
      (!isGenericRoleName(it.report_name) && it.report_name) ||
      (!isGenericRoleName(it.target_job_role) && it.target_job_role) ||
      (!isGenericRoleName(extractedFromJd.jobTitle) && extractedFromJd.jobTitle) ||
      it.target_job_role ||
      "Target Role";

    return {
      ...it,
      target_job_role: resolvedJdTitle,
      jd_job_title: resolvedJdTitle,
      resume_name: resumeName,
      report_name: resolvedJdTitle,
    };
  });

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export async function getUserInterviewReports(
  userId: string,
  options: PaginationOptions = {}
) {
  const page = Math.max(1, options.page || 1);
  const limit = Math.max(1, Math.min(50, options.limit || 10));
  const skip = (page - 1) * limit;

  const query: Record<string, unknown> = {
    user_id: new Types.ObjectId(userId),
  };

  if (options.search && options.search.trim()) {
    const searchRegex = new RegExp(escapeRegex(options.search.trim()), "i");
    query.$or = [
      { role: searchRegex },
      { interview_type: searchRegex },
    ];
  }

  if (typeof options.minScore === "number" && !isNaN(options.minScore)) {
    query.score = { $gte: options.minScore };
  }

  const [rawItems, total] = await Promise.all([
    MockInterviewsReport.find(query)
      .populate("job_resume_id", "file_name resume_title job_description_raw")
      .sort({ created_at: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    MockInterviewsReport.countDocuments(query),
  ]);

  const items = rawItems.map((it: any) => {
    const linkedResume =
      it.job_resume_id && typeof it.job_resume_id === "object" ? it.job_resume_id : null;
    const resumeName =
      (linkedResume?.file_name && String(linkedResume.file_name).trim()) ||
      (linkedResume?.resume_title && String(linkedResume.resume_title).trim()) ||
      "";
    const jdExtracted = extractJobTitleFromJd(linkedResume?.job_description_raw);
    const resolvedRole =
      (!isGenericRoleName(it.role) && it.role) ||
      (!isGenericRoleName(jdExtracted.jobTitle) && jdExtracted.jobTitle) ||
      it.role;

    return {
      ...it,
      role: resolvedRole,
      resume_name: resumeName,
    };
  });

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export async function getUserReportStats(userId: string) {
  const userObjectId = new Types.ObjectId(userId);

  const [atsAgg, interviewAgg] = await Promise.all([
    AtsAnalysesCombinedReport.aggregate([
      { $match: { user_id: userObjectId } },
      {
        $group: {
          _id: null,
          totalScans: { $sum: 1 },
          avgMatchScore: { $avg: { $ifNull: ["$overall_match_score", 0] } },
        },
      },
    ]),
    MockInterviewsReport.aggregate([
      { $match: { user_id: userObjectId } },
      {
        $group: {
          _id: null,
          totalInterviews: { $sum: 1 },
          avgInterviewScore: { $avg: { $ifNull: ["$score", 0] } },
        },
      },
    ]),
  ]);

  const totalScans = atsAgg[0]?.totalScans || 0;
  const avgMatchScore = totalScans > 0 ? Math.round(atsAgg[0]?.avgMatchScore || 0) : 0;
  const totalInterviews = interviewAgg[0]?.totalInterviews || 0;
  const avgInterviewScore =
    totalInterviews > 0 ? Math.round(interviewAgg[0]?.avgInterviewScore || 0) : 0;

  return {
    totalScans,
    avgMatchScore,
    totalInterviews,
    avgInterviewScore,
  };
}

export async function getATSReportById(userId: string, reportId: string) {
  if (!Types.ObjectId.isValid(reportId)) return null;

  return AtsAnalysesCombinedReport.findOne({
    _id: new Types.ObjectId(reportId),
    user_id: new Types.ObjectId(userId),
  }).lean();
}

export async function getInterviewReportById(userId: string, reportId: string) {
  if (!Types.ObjectId.isValid(reportId)) return null;

  return MockInterviewsReport.findOne({
    _id: new Types.ObjectId(reportId),
    user_id: new Types.ObjectId(userId),
  }).lean();
}

export async function deleteReportById(
  userId: string,
  reportType: "ats" | "interview",
  reportId: string
) {
  if (!Types.ObjectId.isValid(reportId)) return false;

  const userObjectId = new Types.ObjectId(userId);
  const targetId = new Types.ObjectId(reportId);

  if (reportType === "ats") {
    const result = await AtsAnalysesCombinedReport.deleteOne({
      _id: targetId,
      user_id: userObjectId,
    });
    return result.deletedCount > 0;
  }

  const result = await MockInterviewsReport.deleteOne({
    _id: targetId,
    user_id: userObjectId,
  });
  return result.deletedCount > 0;
}
