import mongoose from "mongoose";
import { UserActivity } from "./user-activity.model";
import { AtsAnalysesCombinedReport } from "../reports/ats-analysis-combined-report.model";
import { AiAnalysis } from "../ai-analysis/ai-analysis.model";

export async function logUserActivity(
  userId: string | mongoose.Types.ObjectId,
  type: string,
  title: string,
  description?: string,
  metadata?: Record<string, any>
) {
  try {
    if (!userId) return null;
    const uid = new mongoose.Types.ObjectId(userId.toString());
    return await UserActivity.create({
      user_id: uid,
      type,
      title,
      description: description || "",
      metadata: metadata || {},
    });
  } catch (error) {
    console.error("Failed to log user activity:", error);
    return null;
  }
}

export async function getUserActivities(userId: string | mongoose.Types.ObjectId, limit = 10) {
  try {
    if (!userId) return [];
    const uid = new mongoose.Types.ObjectId(userId.toString());

    let activities = await UserActivity.find({ user_id: uid })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    // If this user has no activities yet, check if they have past ATS or AI analysis reports
    // and backfill recent entries automatically for this user
    if (!activities || activities.length === 0) {
      const [atsReports, latestAi] = await Promise.all([
        AtsAnalysesCombinedReport.find({ user_id: uid })
          .select("target_job_role overall_match_score matched_skills createdAt created_at")
          .sort({ createdAt: -1 })
          .limit(3)
          .lean()
          .catch(() => [] as any[]),
        AiAnalysis.findOne({ user_id: uid })
          .select("resume_file_name parsed_resume.fileName match_score createdAt created_at")
          .sort({ createdAt: -1 })
          .lean()
          .catch(() => null as any),
      ]);

      const toInsert: any[] = [];
      for (const rep of atsReports) {
        toInsert.push({
          user_id: uid,
          type: "ats_scan",
          title: `ATS Compatibility Scan: ${rep.target_job_role} (${rep.overall_match_score}/100)`,
          description: `Evaluated ${rep.target_job_role} application with ${rep.matched_skills?.length || 0} matched skills`,
          metadata: { score: rep.overall_match_score, role: rep.target_job_role },
          createdAt: (rep as any).createdAt || (rep as any).created_at || new Date(),
        });
      }

      if (latestAi) {
        const fileName =
          latestAi.resume_file_name || latestAi.parsed_resume?.fileName || "Uploaded Resume";
        const score = latestAi.match_score || 0;
        toInsert.push({
          user_id: uid,
          type: "ai_analysis",
          title: `AI Resume Analysis: ${fileName} (${score}% Match)`,
          description: `Evaluated resume compatibility for target position`,
          metadata: { score, fileName },
          createdAt: latestAi.createdAt || latestAi.created_at || new Date(),
        });
      }

      if (toInsert.length > 0) {
        try {
          const inserted = await UserActivity.insertMany(toInsert);
          activities = inserted
            .map((doc: any) => (typeof doc.toObject === "function" ? doc.toObject() : doc))
            .sort(
              (a: any, b: any) =>
                new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
            )
            .slice(0, limit);
        } catch {}
      }
    }

    return activities;
  } catch (error) {
    console.error("Failed to retrieve user activities:", error);
    return [];
  }
}
