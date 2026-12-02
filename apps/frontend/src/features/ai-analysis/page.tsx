"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import api from "@/lib/axios";
import { Screen, AIAnalysisProps, ResumeSection, AnalysisData } from "./types";
import LockedBlurOverlay from "@/components/LockedBlurOverlay";
import { LoadingSpinner } from "@/components/common";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  ParsedResumePreviewContent,
  type ParsedResumeRecord,
} from "@/components/ParsedResumePreviewModal";
import {
  fetchMySubscriptionApi,
  openUpgradeModal,
  UserSubscriptionInfo,
} from "@/services/subscriptionService";

function readStoredParsedResume(userId: string): ParsedResumeRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw =
      (userId ? localStorage.getItem(`jobprep_parsed_resume_${userId}`) : null) ||
      localStorage.getItem("jobprep_parsed_resume");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as ParsedResumeRecord) : null;
  } catch {
    return null;
  }
}

function normalizeParsedResume(
  analysis: AnalysisData,
  fallbackSections: ResumeSection[],
  userId: string
): ParsedResumeRecord {
  const pr: Record<string, any> = (analysis.parsedResume as Record<string, any>) || {};
  const localStored = readStoredParsedResume(userId);
  const matchesLocal =
    localStored &&
    ((analysis.jobResumeId && localStored._id === analysis.jobResumeId) ||
      (analysis.resumeFileName && localStored.file_name === analysis.resumeFileName) ||
      !analysis.parsedResume);

  const localPd = matchesLocal ? localStored?.parsed_data : undefined;
  const prPd = pr.parsed_data || undefined;

  const personal_details =
    pr.personal_details ||
    pr.personalDetails ||
    prPd?.personal_details ||
    (matchesLocal ? localStored?.personal_details || localPd?.personal_details : undefined);

  const candidate_name =
    pr.candidate_name ||
    pr.candidateName ||
    personal_details?.full_name ||
    (matchesLocal ? localStored?.candidate_name : "") ||
    fallbackSections.find((s) => s.isHeader)?.title ||
    "";

  const job_title =
    pr.job_title ||
    pr.jobTitle ||
    prPd?.job_title ||
    (matchesLocal ? localStored?.job_title || localPd?.job_title : "") ||
    "";

  const contact_info =
    pr.contact_info ||
    pr.contactInfo ||
    prPd?.contact_info ||
    (matchesLocal ? localStored?.contact_info || localPd?.contact_info : "") ||
    fallbackSections.find((s) => s.isHeader)?.content ||
    "";

  const resume_summary =
    pr.resume_summary ||
    pr.summary ||
    prPd?.summary ||
    (matchesLocal ? localStored?.resume_summary || localPd?.summary : "") ||
    "";

  const pickArr = <T,>(...candidates: Array<T[] | undefined>): T[] => {
    for (const c of candidates) {
      if (Array.isArray(c) && c.length > 0) return c;
    }
    return [];
  };

  const skills = pickArr<string>(
    pr.skills,
    prPd?.skills,
    matchesLocal ? localStored?.skills : undefined,
    matchesLocal ? localPd?.skills : undefined
  );

  const skill_categories = pickArr<{ category?: string; items?: string[] }>(
    pr.skillCategories,
    prPd?.skill_categories,
    matchesLocal ? localPd?.skill_categories : undefined
  );

  const work_experience = pickArr(
    pr.work_experience,
    pr.workExperience,
    prPd?.work_experience,
    matchesLocal ? localStored?.work_experience : undefined,
    matchesLocal ? localPd?.work_experience : undefined
  );

  const projects = pickArr(
    pr.projects,
    prPd?.projects,
    matchesLocal ? localStored?.projects : undefined,
    matchesLocal ? localPd?.projects : undefined
  );

  const education = pickArr(
    pr.education,
    prPd?.education,
    matchesLocal ? localStored?.education : undefined,
    matchesLocal ? localPd?.education : undefined
  );

  const certifications = pickArr(
    pr.certifications,
    prPd?.certifications,
    matchesLocal ? localStored?.certifications : undefined,
    matchesLocal ? localPd?.certifications : undefined
  );

  const achievements = pickArr<string>(
    pr.achievements,
    prPd?.achievements,
    matchesLocal ? localStored?.achievements : undefined,
    matchesLocal ? localPd?.achievements : undefined
  );

  const additional_sections = pickArr<{ title?: string; content?: string }>(
    pr.additionalSections,
    prPd?.additional_sections,
    matchesLocal ? localPd?.additional_sections : undefined
  );

  const resume_sections = pickArr(
    pr.resume_sections,
    pr.sections,
    matchesLocal ? localStored?.resume_sections : undefined,
    fallbackSections
  );

  return {
    _id: pr._id || analysis.jobResumeId || (matchesLocal ? localStored?._id : undefined),
    resume_title: pr.resume_title || (matchesLocal ? localStored?.resume_title : undefined),
    file_name:
      analysis.resumeFileName ||
      pr.file_name ||
      (matchesLocal ? localStored?.file_name : undefined),
    candidate_name,
    job_title,
    contact_info,
    personal_details,
    resume_summary,
    skills,
    work_experience,
    projects,
    education,
    certifications,
    achievements,
    resume_sections,
    parsed_data: {
      personal_details,
      contact_info,
      job_title,
      summary: resume_summary,
      skills,
      skill_categories,
      work_experience,
      projects,
      education,
      certifications,
      achievements,
      additional_sections,
    },
  };
}

function buildSectionsFromParsedRecord(
  record: ParsedResumeRecord,
  existingSections: ResumeSection[]
): ResumeSection[] {
  const pd = record.parsed_data;
  const sections: ResumeSection[] = [];
  const name = record.candidate_name || record.personal_details?.full_name || "Candidate";
  const headerContent = [record.job_title || pd?.job_title, record.contact_info || pd?.contact_info]
    .filter(Boolean)
    .join("\n");

  if (name || headerContent) {
    sections.push({ title: name, isHeader: true, content: headerContent });
  }

  const summary = record.resume_summary || pd?.summary;
  if (summary) {
    sections.push({ title: "Professional Summary", content: summary });
  }

  const workExp = record.work_experience?.length ? record.work_experience : pd?.work_experience || [];
  if (workExp.length > 0) {
    const blocks = workExp.map((exp) => {
      const rolePart = [exp.position, exp.company].filter(Boolean).join(" · ");
      const metaPart = [exp.duration, exp.location].filter(Boolean).join(" | ");
      const heading = [rolePart, metaPart].filter(Boolean).join(" — ");
      return [heading, exp.description].filter(Boolean).join("\n");
    });
    sections.push({ title: "Work Experience", content: blocks.join("\n\n") });
  }

  const cats = pd?.skill_categories || [];
  const skills = record.skills?.length ? record.skills : pd?.skills || [];
  if (cats.length > 0) {
    const lines = cats
      .filter((c) => (c.items || []).length > 0)
      .map((c) => (c.category ? `${c.category}: ${(c.items || []).join(", ")}` : (c.items || []).join(", ")));
    if (lines.length > 0) {
      sections.push({ title: "Skills", content: lines.join("\n") });
    }
  } else if (skills.length > 0) {
    sections.push({ title: "Skills", content: skills.join(", ") });
  }

  const projects = record.projects?.length ? record.projects : pd?.projects || [];
  if (projects.length > 0) {
    const blocks = projects.map((proj) => {
      const titleLine = [proj.name, proj.duration].filter(Boolean).join(" · ");
      const techLine = proj.technologies ? `Technologies: ${proj.technologies}` : "";
      const urlLine = proj.url ? `Link: ${proj.url}` : "";
      return [titleLine, techLine, urlLine, proj.description].filter(Boolean).join("\n");
    });
    sections.push({ title: "Projects", content: blocks.join("\n\n") });
  }

  const education = record.education?.length ? record.education : pd?.education || [];
  if (education.length > 0) {
    const blocks = education.map((edu) => {
      const degreePart = [edu.degree, edu.institution].filter(Boolean).join(" · ");
      const metaPart = [edu.year, edu.gpa ? `GPA/Score: ${edu.gpa}` : ""].filter(Boolean).join(" | ");
      return [[degreePart, metaPart].filter(Boolean).join(" — "), edu.details].filter(Boolean).join("\n");
    });
    sections.push({ title: "Education", content: blocks.join("\n\n") });
  }

  const certs = record.certifications?.length ? record.certifications : pd?.certifications || [];
  if (certs.length > 0) {
    const lines = certs.map((c) => [c.name, c.issuer, c.date].filter(Boolean).join(" · "));
    sections.push({ title: "Certifications", content: lines.filter(Boolean).join("\n") });
  }

  const achievements = record.achievements?.length ? record.achievements : pd?.achievements || [];
  if (achievements.length > 0) {
    sections.push({
      title: "Achievements & Awards",
      content: achievements.map((a) => (String(a).startsWith("•") ? String(a) : `• ${a}`)).join("\n"),
    });
  }

  for (const extra of pd?.additional_sections || []) {
    if (extra.title && extra.content) {
      sections.push({ title: extra.title, content: extra.content });
    }
  }

  return sections.length > 0 ? sections : existingSections;
}

function applySuggestionToParsedRecord(
  record: ParsedResumeRecord,
  s: AnalysisData["suggestions"][0]
): ParsedResumeRecord {
  const pd = record.parsed_data ? { ...record.parsed_data } : {};
  const isKeyword = s.category.toLowerCase().includes("keyword");

  if (isKeyword) {
    const currentSkills = Array.isArray(record.skills) ? [...record.skills] : [];
    if (!currentSkills.includes(s.text)) currentSkills.push(s.text);

    const currentCats = Array.isArray(pd.skill_categories)
      ? pd.skill_categories.map((c) => ({ ...c, items: [...(c.items || [])] }))
      : [];
    if (currentCats.length > 0) {
      const last = currentCats[currentCats.length - 1];
      if (!last.items.includes(s.text)) last.items.push(s.text);
    }

    return {
      ...record,
      skills: currentSkills,
      parsed_data: {
        ...pd,
        skills: currentSkills,
        skill_categories: currentCats,
      },
    };
  }

  const workExp = Array.isArray(record.work_experience)
    ? record.work_experience.map((w) => ({ ...w }))
    : Array.isArray(pd.work_experience)
    ? pd.work_experience.map((w) => ({ ...w }))
    : [];

  if (workExp.length > 0) {
    const bullet = `• ${s.text}`;
    const desc = workExp[0].description || "";
    if (!desc.includes(s.text)) {
      workExp[0].description = desc ? `${desc}\n${bullet}` : bullet;
    }
    return {
      ...record,
      work_experience: workExp,
      parsed_data: { ...pd, work_experience: workExp },
    };
  }

  const currentSummary = record.resume_summary || pd.summary || "";
  const updatedSummary = currentSummary.includes(s.text)
    ? currentSummary
    : currentSummary
    ? `${currentSummary}\n• ${s.text}`
    : `• ${s.text}`;
  return {
    ...record,
    resume_summary: updatedSummary,
    parsed_data: { ...pd, summary: updatedSummary },
  };
}

function undoSuggestionFromParsedRecord(
  record: ParsedResumeRecord,
  s: AnalysisData["suggestions"][0]
): ParsedResumeRecord {
  const pd = record.parsed_data ? { ...record.parsed_data } : {};
  const nextSkills = (record.skills || []).filter((item) => item !== s.text);
  const nextCats = (pd.skill_categories || []).map((c) => ({
    ...c,
    items: (c.items || []).filter((item) => item !== s.text),
  }));

  const stripText = (txt?: string) =>
    (txt || "")
      .replace(`\n• ${s.text}`, "")
      .replace(`• ${s.text}\n`, "")
      .replace(`• ${s.text}`, "")
      .trim();

  const nextWorkExp = (record.work_experience || pd.work_experience || []).map((w) => ({
    ...w,
    description: stripText(w.description),
  }));

  const nextSummary = stripText(record.resume_summary || pd.summary);

  return {
    ...record,
    skills: nextSkills,
    work_experience: nextWorkExp,
    resume_summary: nextSummary,
    parsed_data: {
      ...pd,
      skills: nextSkills,
      skill_categories: nextCats,
      work_experience: nextWorkExp,
      summary: nextSummary,
    },
  };
}

export default function AIAnalysis({
  onNavigate,
  onComplete,
  hasActiveSubscription = false,
  onOpenUpgradeModal,
}: AIAnalysisProps = {}) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [analysisData, setAnalysisData] = useState<AnalysisData | null>(null);
  const [activeTab, setActiveTab] = useState<"score" | "keywords" | "gaps" | "suggestions">("score");
  const [appliedSuggestionIds, setAppliedSuggestionIds] = useState<Set<number>>(() => {
    if (typeof window !== "undefined") {
      try {
        let userId = "";
        try {
          const userRaw = localStorage.getItem("user");
          if (userRaw) {
            const u = JSON.parse(userRaw);
            userId = u?.id || u?._id || "";
          }
        } catch { }

        const rawApplied =
          (userId ? localStorage.getItem(`jobprep_applied_suggestion_ids_${userId}`) : null) ||
          localStorage.getItem("jobprep_applied_suggestion_ids");
        if (rawApplied) {
          const parsed = JSON.parse(rawApplied);
          if (Array.isArray(parsed)) {
            return new Set(parsed);
          }
        }
      } catch { }
    }
    return new Set();
  });
  const [previewSections, setPreviewSections] = useState<ResumeSection[]>([]);
  const [parsedResumeRecord, setParsedResumeRecord] = useState<ParsedResumeRecord | null>(null);
  const [subInfo, setSubInfo] = useState<UserSubscriptionInfo | null>(null);
  const [hasSubscription, setHasSubscription] = useState<boolean>(() => {
    if (hasActiveSubscription) return true;
    if (typeof window !== "undefined") {
      try {
        const userRaw = localStorage.getItem("user");
        if (userRaw) {
          const u = JSON.parse(userRaw);
          return Boolean(
            u?.hasActiveSubscription === true ||
            u?.isSubscribed === true ||
            (typeof u?.plan === "string" &&
              u.plan.trim() !== "" &&
              u.plan.toLowerCase() !== "none" &&
              u.plan.toLowerCase() !== "free" &&
              (!u.planExpiry || new Date(u.planExpiry) > new Date()))
          );
        }
      } catch { }
    }
    return false;
  });

  useEffect(() => {
    const syncSub = () => {
      fetchMySubscriptionApi().then((data) => {
        if (data) {
          setSubInfo(data);
          setHasSubscription(Boolean(data.hasActiveSubscription && !data.isExpired));
        }
      });
    };
    syncSub();
    window.addEventListener("subscription-updated", syncSub);
    window.addEventListener("subscription-usage-updated", syncSub);
    return () => {
      window.removeEventListener("subscription-updated", syncSub);
      window.removeEventListener("subscription-usage-updated", syncSub);
    };
  }, []);

  useEffect(() => {
    async function loadAnalysis() {
      try {
        let userId = "";
        try {
          const userRaw = typeof window !== "undefined" ? localStorage.getItem("user") : null;
          if (userRaw) {
            const u = JSON.parse(userRaw);
            userId = u?.id || u?._id || "";
          }
        } catch { }

        // 1. Fetch saved analysis from backend
        const res = await api.get("/ai-analysis/latest").catch(() => null);
        const backendData = res?.data?.data || null;
        const backendSections = backendData?.resumeSections || [];

        // 2. Load analysis data for this signed-in user or fallback key
        let userStored = userId
          ? localStorage.getItem(`jobprep_latest_analysis_${userId}`)
          : null;
        if (!userStored && typeof window !== "undefined") {
          userStored = localStorage.getItem("jobprep_latest_analysis");
        }

        let localAnalysis: AnalysisData | null = null;
        if (userStored) {
          try {
            const parsed = JSON.parse(userStored);
            if (parsed && typeof parsed.score === "number") {
              localAnalysis = parsed;
            }
          } catch { }
        }

        const activeAnalysis =
          backendData && (!localAnalysis || backendData.id === localAnalysis.id)
            ? backendData
            : localAnalysis || backendData;

        if (activeAnalysis) {
          setAnalysisData(activeAnalysis);

          const analysisId = activeAnalysis.id || (activeAnalysis as any)._id || activeAnalysis.createdAt || "latest";
          const savedAnalysisId = userId
            ? localStorage.getItem(`jobprep_applied_analysis_id_${userId}`)
            : localStorage.getItem("jobprep_applied_analysis_id");

          let savedIds: number[] = [];
          let savedSections: ResumeSection[] | null = null;
          let savedParsedResume: ParsedResumeRecord | null = null;

          if (savedAnalysisId === analysisId) {
            try {
              const rawApplied =
                (userId ? localStorage.getItem(`jobprep_applied_suggestion_ids_${userId}`) : null) ||
                localStorage.getItem("jobprep_applied_suggestion_ids");
              if (rawApplied) {
                const parsed = JSON.parse(rawApplied);
                if (Array.isArray(parsed)) {
                  savedIds = parsed;
                }
              }
            } catch { }

            try {
              const rawPreview =
                (userId ? localStorage.getItem(`jobprep_analysis_preview_sections_${userId}`) : null) ||
                localStorage.getItem("jobprep_analysis_preview_sections");
              if (rawPreview) {
                const parsed = JSON.parse(rawPreview);
                if (Array.isArray(parsed) && parsed.length > 0) {
                  savedSections = parsed;
                }
              }
            } catch { }

            try {
              const rawParsedPreview =
                (userId ? localStorage.getItem(`jobprep_analysis_preview_parsed_resume_${userId}`) : null) ||
                localStorage.getItem("jobprep_analysis_preview_parsed_resume");
              if (rawParsedPreview) {
                const parsed = JSON.parse(rawParsedPreview);
                if (parsed && typeof parsed === "object") {
                  savedParsedResume = parsed as ParsedResumeRecord;
                }
              }
            } catch { }
          } else {
            // New analysis detected: initialize session ID and clean up old applied states
            if (userId) {
              localStorage.setItem(`jobprep_applied_analysis_id_${userId}`, analysisId);
              localStorage.removeItem(`jobprep_applied_suggestion_ids_${userId}`);
              localStorage.removeItem(`jobprep_analysis_preview_sections_${userId}`);
              localStorage.removeItem(`jobprep_analysis_preview_parsed_resume_${userId}`);
            }
            localStorage.setItem("jobprep_applied_analysis_id", analysisId);
            localStorage.removeItem("jobprep_applied_suggestion_ids");
            localStorage.removeItem("jobprep_analysis_preview_sections");
            localStorage.removeItem("jobprep_analysis_preview_parsed_resume");
          }

          const initialSections =
            savedSections ||
            (backendSections.length > 0 ? backendSections : (activeAnalysis.resumeSections || []));

          setAppliedSuggestionIds(new Set(savedIds));
          setPreviewSections(initialSections);
          setParsedResumeRecord(
            savedParsedResume || normalizeParsedResume(activeAnalysis, initialSections, userId)
          );

          if (activeAnalysis.jobDescription) {
            try {
              if (userId) {
                localStorage.setItem(`jobprep_jd_${userId}`, activeAnalysis.jobDescription);
              }
              localStorage.setItem("jobprep_jd", activeAnalysis.jobDescription);
            } catch { }
          }
        } else {
          setAnalysisData(null);
          setPreviewSections([]);
          setParsedResumeRecord(null);
        }
      } catch (err) {
        console.error("Failed to load analysis:", err);
        setAnalysisData(null);
        setPreviewSections([]);
        setParsedResumeRecord(null);
      } finally {
        setLoading(false);
      }
    }

    loadAnalysis();
  }, []);

  useEffect(() => {
    if (!loading && !analysisData) {
      router.replace("/user/resume");
    }
  }, [loading, analysisData, router]);

  const handleNavigate = (s: Screen) => {
    if (onNavigate) {
      onNavigate(s);
    } else {
      const route = s === "job-resume" ? "/user/resume" : `/user/${s}`;
      router.push(route);
    }
  };

  const persistAppliedSuggestions = (
    nextSet: Set<number>,
    nextSections: ResumeSection[],
    nextParsedResume?: ParsedResumeRecord | null
  ) => {
    try {
      let userId = "";
      try {
        const userRaw = typeof window !== "undefined" ? localStorage.getItem("user") : null;
        if (userRaw) {
          const u = JSON.parse(userRaw);
          userId = u?.id || u?._id || "";
        }
      } catch { }

      const idArr = Array.from(nextSet);
      if (userId) {
        localStorage.setItem(`jobprep_applied_suggestion_ids_${userId}`, JSON.stringify(idArr));
        localStorage.setItem(`jobprep_analysis_preview_sections_${userId}`, JSON.stringify(nextSections));
        localStorage.setItem(`jobprep_final_resume_sections_${userId}`, JSON.stringify(nextSections));
        if (nextParsedResume) {
          localStorage.setItem(`jobprep_analysis_preview_parsed_resume_${userId}`, JSON.stringify(nextParsedResume));
        }
      }
      localStorage.setItem("jobprep_applied_suggestion_ids", JSON.stringify(idArr));
      localStorage.setItem("jobprep_analysis_preview_sections", JSON.stringify(nextSections));
      localStorage.setItem("jobprep_final_resume_sections", JSON.stringify(nextSections));
      if (nextParsedResume) {
        localStorage.setItem("jobprep_analysis_preview_parsed_resume", JSON.stringify(nextParsedResume));
      }
      localStorage.setItem("jobprep_needs_ats_scan", "true");
    } catch (e) {
      console.warn("Could not persist applied suggestions to localStorage:", e);
    }
  };

  const handleApplySuggestion = (s: AnalysisData["suggestions"][0]) => {
    const nextSet = new Set(appliedSuggestionIds);
    nextSet.add(s.id);
    setAppliedSuggestionIds(nextSet);

    const nextParsed = parsedResumeRecord
      ? applySuggestionToParsedRecord(parsedResumeRecord, s)
      : null;
    if (nextParsed) {
      setParsedResumeRecord(nextParsed);
    }

    setPreviewSections((prev) => {
      let modified = false;
      let nextSections = prev;

      // 1. Try to add to Skills if category is Keywords
      if (s.category.toLowerCase().includes("keyword")) {
        const skillsIndex = prev.findIndex((sec) => sec.title.toLowerCase().includes("skill"));
        if (skillsIndex !== -1) {
          modified = true;
          nextSections = prev.map((sec, idx) => {
            if (idx === skillsIndex) {
              return {
                ...sec,
                content: `${sec.content}, ${s.text}`,
                highlights: [...(sec.highlights || []), s.text],
              };
            }
            return sec;
          });
        }
      }

      // 2. Try to add to Experience section
      if (!modified) {
        const expIndex = prev.findIndex((sec) => sec.title.toLowerCase().includes("experience"));
        if (expIndex !== -1) {
          modified = true;
          nextSections = prev.map((sec, idx) => {
            if (idx === expIndex) {
              return {
                ...sec,
                content: `${sec.content}\n• ${s.text}`,
                highlights: [...(sec.highlights || []), s.text],
              };
            }
            return sec;
          });
        }
      }

      // 3. Fallback: add to first non-header section
      if (!modified && prev.length > 1) {
        nextSections = prev.map((sec, idx) => {
          if (idx === 1) {
            return {
              ...sec,
              content: `${sec.content}\n• ${s.text}`,
              highlights: [...(sec.highlights || []), s.text],
            };
          }
          return sec;
        });
      }

      persistAppliedSuggestions(nextSet, nextSections, nextParsed);
      return nextSections;
    });
    toast.success("Suggestion applied to resume preview!");
  };

  const handleUndoSuggestion = (s: AnalysisData["suggestions"][0]) => {
    const nextSet = new Set(appliedSuggestionIds);
    nextSet.delete(s.id);
    setAppliedSuggestionIds(nextSet);

    const nextParsed = parsedResumeRecord
      ? undoSuggestionFromParsedRecord(parsedResumeRecord, s)
      : null;
    if (nextParsed) {
      setParsedResumeRecord(nextParsed);
    }

    setPreviewSections((prev) => {
      const nextSections = prev.map((sec) => {
        const withoutText = sec.content
          .replace(`\n• ${s.text}`, "")
          .replace(`, ${s.text}`, "");
        const withoutHighlight = (sec.highlights || []).filter((h) => h !== s.text);
        return {
          ...sec,
          content: withoutText,
          highlights: withoutHighlight,
        };
      });

      persistAppliedSuggestions(nextSet, nextSections, nextParsed);
      return nextSections;
    });
    toast.info("Suggestion reverted.");
  };

  const handleParsedResumeEdit = (updated: ParsedResumeRecord) => {
    setParsedResumeRecord(updated);
    setPreviewSections((prev) => {
      const nextSections = buildSectionsFromParsedRecord(updated, prev);
      persistAppliedSuggestions(appliedSuggestionIds, nextSections, updated);
      return nextSections;
    });
  };

  const ScoreArc = ({ value }: { value: number }) => {
    const color = value >= 75 ? "#10b981" : value >= 50 ? "#f59e0b" : "#ef4444";
    return (
      <svg width="180" height="100" viewBox="0 0 180 100">
        <path d="M 10 90 A 80 80 0 0 1 170 90" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="12" strokeLinecap="round" />
        <path d="M 10 90 A 80 80 0 0 1 170 90" fill="none" stroke={color} strokeWidth="12" strokeLinecap="round"
          strokeDasharray={`${(value / 100) * 251.3} 251.3`}
          style={{ filter: `drop-shadow(0 0 8px ${color}88)` }}
        />
        <text x="90" y="85" textAnchor="middle" fill="white" fontSize="28" fontWeight="800" fontFamily="Outfit">{value}</text>
        <text x="90" y="100" textAnchor="middle" fill="rgba(148,163,184,0.5)" fontSize="11" fontFamily="JetBrains Mono">/ 100</text>
      </svg>
    );
  };

  const tabs = [
    { id: "score", label: "JD Match Score" },
    { id: "keywords", label: "JD Keyword Match" },
    { id: "gaps", label: "JD Gaps" },
    { id: "suggestions", label: "JD Suggestions" },
  ] as const;

  const getActiveHighlightTerms = (): string[] => {
    if (activeTab === "score") return [];
    const list = new Set<string>();
    if (analysisData?.keywords?.matched) {
      analysisData.keywords.matched.forEach((k) => {
        if (k && typeof k === "string" && k.trim().length > 1) list.add(k.trim());
      });
    }
    if (activeTab === "gaps") {
      analysisData?.keywords?.missing?.forEach((k) => k && list.add(k.trim()));
      analysisData?.keywords?.partial?.forEach((k) => k && list.add(k.trim()));
    }
    if (activeTab === "suggestions") {
      analysisData?.suggestions?.forEach((s) => {
        if (appliedSuggestionIds.has(s.id) && s.text.trim().length > 1) {
          list.add(s.text.trim());
        }
      });
    }
    return Array.from(list);
  };

  const handleTabChange = (tab: typeof activeTab) => {
    setActiveTab(tab);
    if (onComplete) {
      onComplete();
    }
  };


  const aiUsage = subInfo?.usage?.aiAnalyses;
  const isAiDisabled = Boolean(
    subInfo &&
      (subInfo.isExpired ||
        subInfo.featurePermissions?.aiAnalysis === false ||
        aiUsage?.isDisabled)
  );

  if (loading || !analysisData) {
    return (
      <LoadingSpinner
        size={32}
        text="Loading AI Analysis..."
        minHeight={450}
        className="text-slate-300"
      />
    );
  }

  if (isAiDisabled) {
    return (
      <div className="fade-in page-container flex min-h-[480px] items-center justify-center p-6">
        <div className="glass max-w-lg rounded-2xl border border-violet-500/35 p-8 text-center">
          <div className="mb-3 text-4xl">🔒</div>
          <h2 className="text-xl font-extrabold text-white">
            {subInfo?.isExpired ? "Subscription Expired" : "AI Analysis Locked"}
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            {subInfo?.isExpired
              ? "Your membership plan has expired. Upgrade or renew your plan to continue accessing AI Analysis."
              : "AI Analysis is not enabled on your current membership plan. Upgrade your plan to unlock full access."}
          </p>
          <button
            type="button"
            className="btn-primary mt-5 px-6 py-2.5 text-sm font-bold"
            onClick={() =>
              openUpgradeModal(
                subInfo?.isExpired
                  ? "Your subscription has expired. Upgrade your plan to continue."
                  : "AI Analysis is not enabled on your current plan. Upgrade your plan to unlock access."
              )
            }
          >
            ⚡ Upgrade Plan →
          </button>
        </div>
      </div>
    );
  }

  const { score, matchLevel, keywords, resumeFileName } = analysisData;
  const workingPoints = (analysisData.workingPoints || []).slice(0, 5);
  const gaps = (analysisData.gaps || []).slice(0, 5);
  const suggestions = (analysisData.suggestions || []).slice(0, 5);
  const activeHighlightTerms = getActiveHighlightTerms();
  const displayParsedResume =
    parsedResumeRecord || normalizeParsedResume(analysisData, previewSections, "");

  return (
    <div className="fade-in page-container" style={{ height: "100%", overflow: "hidden", display: "flex", flexDirection: "column" }}>
      {/* Header */}
      <div className="stack-on-mobile" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20, flexShrink: 0, gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: "white", margin: 0, letterSpacing: "-0.02em" }}>
            Step 2: AI <span className="gradient-text">Analysis</span>
          </h1>
          <p style={{ color: "rgba(148,163,184,0.6)", fontSize: 14, margin: "6px 0 0" }}>
            Review real-time AI match score, detected keywords, skill gaps, and suggestions tailored to your target job.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <button className="btn-ghost" style={{ padding: "9px 18px", fontSize: 13 }} onClick={() => handleNavigate("job-resume")}>← Re-upload</button>
          <button className="btn-primary" style={{ padding: "9px 18px", fontSize: 13 }} onClick={() => handleNavigate("resume-editor")}>Step 3: Apply Suggestions →</button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 6, marginBottom: 20, borderBottom: "1px solid rgba(255,255,255,0.08)", paddingBottom: 12, flexShrink: 0, overflowX: "auto" }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => handleTabChange(t.id)}
            style={{
              padding: "8px 16px",
              borderRadius: 8,
              border: activeTab === t.id ? "1px solid rgba(124,58,237,0.5)" : "1px solid transparent",
              background: activeTab === t.id ? "rgba(124,58,237,0.15)" : "transparent",
              color: activeTab === t.id ? "#c4b5fd" : "rgba(148,163,184,0.7)",
              fontSize: 13,
              fontWeight: 500,
              cursor: "pointer",
              transition: "all 0.2s ease",
              whiteSpace: "nowrap",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Two-column layout: AI Analysis (left) | Resume (right 50%) */}
      <div className="grid-responsive-2col analysis-grid-layout" style={{ flex: 1, minHeight: 0, overflow: "hidden", height: "calc(100vh - 210px)", maxHeight: "calc(100vh - 210px)", alignItems: "stretch" }}>
        {/* LEFT — AI Analysis content */}
        <div className="custom-scrollbar analysis-col" style={{ overflowY: "auto", paddingRight: 8, height: "calc(100vh - 210px)", maxHeight: "calc(100vh - 210px)" }}>
          {activeTab === "score" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ display: "grid", gridTemplateColumns: "220px 1fr", gap: 16, alignItems: "start" }}>
                <div className="glass" style={{ padding: "24px", textAlign: "center", height: 250, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", flexShrink: 0 }}>
                  <ScoreArc value={score} />
                  <div style={{ fontSize: 14, color: "rgba(148,163,184,0.6)", marginTop: 8 }}>Match Probability</div>
                  <div
                    style={{
                      fontSize: 16,
                      fontWeight: 700,
                      color: score >= 75 ? "#10b981" : score >= 50 ? "#f59e0b" : "#ef4444",
                      marginTop: 4,
                    }}
                  >
                    {matchLevel}
                  </div>
                </div>
                <div className="glass" style={{ padding: "20px 24px" }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "white", marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span>What&apos;s Working</span>
                    {!hasSubscription && workingPoints.length > 2 && (
                      <span style={{ fontSize: 11, color: "#c4b5fd", fontFamily: "JetBrains Mono" }}>
                        2/{workingPoints.length} Points Visible
                      </span>
                    )}
                  </div>
                  {(hasSubscription ? workingPoints : workingPoints.slice(0, 2)).map((item, i) => (
                    <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 12px", background: "rgba(255,255,255,0.02)", borderRadius: 8, marginBottom: 10 }}>
                      <span style={{ color: "#10b981", fontSize: 14, marginTop: 1 }}>✓</span>
                      <span style={{ fontSize: 13, color: "rgba(226,232,240,0.85)" }}>
                        {item}
                      </span>
                    </div>
                  ))}
                  {!hasSubscription && workingPoints.length > 2 && (
                    <LockedBlurOverlay
                      isLocked
                      onOpenUpgradeModal={onOpenUpgradeModal}
                      customText="to view remaining points"
                    >
                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {workingPoints.slice(2).map((item, i) => (
                          <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 12px", background: "rgba(255,255,255,0.02)", borderRadius: 8 }}>
                            <span style={{ color: "#10b981", fontSize: 14, marginTop: 1 }}>✓</span>
                            <span style={{ fontSize: 13, color: "rgba(226,232,240,0.85)" }}>
                              {item}
                            </span>
                          </div>
                        ))}
                      </div>
                    </LockedBlurOverlay>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === "keywords" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {[
                { title: "Matched Keywords", items: keywords.matched, tagClass: "tag-green", icon: "✓" },
                { title: "Partially Matched", items: keywords.partial, tagClass: "tag-amber", icon: "≈" },
                { title: "Missing Keywords", items: keywords.missing, tagClass: "tag-red", icon: "✗" },
              ].map((section) => {
                const visibleItems = hasSubscription ? section.items : section.items.slice(0, 2);
                const lockedItems = !hasSubscription ? section.items.slice(2) : [];
                return (
                  <div key={section.title} className="glass" style={{ padding: "20px 24px" }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: "white", marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span>{section.title}</span>
                      {!hasSubscription && section.items.length > 2 && (
                        <span style={{ fontSize: 11, color: "#c4b5fd", fontFamily: "JetBrains Mono" }}>
                          2/{section.items.length} Visible
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                      {visibleItems.map((item) => (
                        <span
                          key={item}
                          className={`tag ${section.tagClass}`}
                          style={{ fontSize: 13, padding: "5px 12px" }}
                        >
                          {section.icon} {item}
                        </span>
                      ))}
                      {lockedItems.length > 0 && (
                        <LockedBlurOverlay
                          isLocked
                          onOpenUpgradeModal={onOpenUpgradeModal}
                          customText="to view remaining keywords"
                          style={{ width: "100%", marginTop: 4 }}
                        >
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, padding: "4px 2px", minHeight: 46 }}>
                            {lockedItems.map((item) => (
                              <span
                                key={item}
                                className={`tag ${section.tagClass}`}
                                style={{ fontSize: 13, padding: "5px 12px" }}
                              >
                                {section.icon} {item}
                              </span>
                            ))}
                          </div>
                        </LockedBlurOverlay>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === "gaps" && (() => {
            const renderGapCard = (g: AnalysisData["gaps"][0], i: number) => {
              const colors = { high: "#ef4444", medium: "#f59e0b", low: "#06b6d4" };
              const c = colors[g.severity as keyof typeof colors] || "#f59e0b";
              return (
                <div
                  key={`${g.area}-${i}`}
                  className="glass"
                  style={{
                    padding: "18px 22px",
                    display: "flex",
                    gap: 16,
                    alignItems: "flex-start",
                  }}
                >
                  <div style={{ width: 40, height: 40, borderRadius: 10, background: `${c}20`, border: `1px solid ${c}44`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, flexShrink: 0 }}>
                    {g.severity === "high" ? "🔴" : g.severity === "medium" ? "🟡" : "🔵"}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 5 }}>
                      <span style={{ fontSize: 14, fontWeight: 700, color: "white" }}>{g.area}</span>
                      <span style={{ fontSize: 11, fontFamily: "JetBrains Mono", color: c, background: `${c}18`, padding: "2px 8px", borderRadius: 4 }}>{g.severity.toUpperCase()}</span>
                    </div>
                    <div style={{ fontSize: 13, color: "rgba(148,163,184,0.7)" }}>{g.detail}</div>
                  </div>
                </div>
              );
            };
            const visibleGaps = hasSubscription ? gaps : gaps.slice(0, 2);
            const lockedGaps = !hasSubscription ? gaps.slice(2) : [];
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {visibleGaps.map((g, i) => renderGapCard(g, i))}
                {lockedGaps.length > 0 && (
                  <LockedBlurOverlay
                    isLocked
                    onOpenUpgradeModal={onOpenUpgradeModal}
                    customText="to view remaining skill gaps"
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      {lockedGaps.map((g, i) => renderGapCard(g, i + 2))}
                    </div>
                  </LockedBlurOverlay>
                )}
              </div>
            );
          })()}

          {activeTab === "suggestions" && (() => {
            const renderSuggestionCard = (s: AnalysisData["suggestions"][0]) => {
              const isApplied = appliedSuggestionIds.has(s.id);
              return (
                <div
                  key={s.id}
                  className="glass"
                  style={{
                    padding: "18px 22px",
                    border: isApplied ? "1px solid rgba(16, 185, 129, 0.4)" : undefined,
                    background: isApplied ? "rgba(16, 185, 129, 0.05)" : undefined,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
                    <div style={{ width: 28, height: 28, borderRadius: 7, background: s.impact === "high" ? "rgba(16,185,129,0.2)" : s.impact === "medium" ? "rgba(245,158,11,0.2)" : "rgba(6,182,212,0.2)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, color: s.impact === "high" ? "#10b981" : s.impact === "medium" ? "#f59e0b" : "#06b6d4", fontFamily: "JetBrains Mono", flexShrink: 0 }}>{s.id}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", gap: 8, marginBottom: 7 }}>
                        <span className={`tag ${s.impact === "high" ? "tag-green" : s.impact === "medium" ? "tag-amber" : "tag-cyan"}`}>{s.impact} impact</span>
                        <span className="tag tag-purple">{s.category}</span>
                      </div>
                      <div style={{ fontSize: 14, color: "rgba(226,232,240,0.85)", lineHeight: 1.5 }}>{s.text}</div>
                    </div>
                    {isApplied ? (
                      <div style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{
                            padding: "7px 12px",
                            fontSize: 12,
                            background: "rgba(16, 185, 129, 0.15)",
                            color: "#10b981",
                            border: "1px solid rgba(16, 185, 129, 0.4)",
                            fontWeight: 600,
                            cursor: "default",
                          }}
                        >
                          ✓ Applied
                        </button>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <button
                                type="button"
                                className="btn-ghost"
                                style={{
                                  padding: "7px 12px",
                                  fontSize: 12,
                                  borderColor: "rgba(239, 68, 68, 0.4)",
                                  color: "#fca5a5",
                                  fontWeight: 600,
                                  cursor: "pointer",
                                }}
                                onClick={() => handleUndoSuggestion(s)}
                              >
                                ↩ Undo
                              </button>
                            }
                          />
                          <TooltipContent side="top" sideOffset={6}>
                            Undo and revert this suggestion from live resume preview
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{
                          padding: "7px 16px",
                          fontSize: 12,
                          flexShrink: 0,
                          fontWeight: 600,
                        }}
                        onClick={() => handleApplySuggestion(s)}
                      >
                        Apply
                      </button>
                    )}
                  </div>
                </div>
              );
            };
            const visibleSuggestions = hasSubscription ? suggestions : suggestions.slice(0, 2);
            const lockedSuggestions = !hasSubscription ? suggestions.slice(2) : [];
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {visibleSuggestions.map((s) => renderSuggestionCard(s))}
                {lockedSuggestions.length > 0 && (
                  <LockedBlurOverlay
                    isLocked
                    onOpenUpgradeModal={onOpenUpgradeModal}
                    customText="to view remaining suggestions"
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      {lockedSuggestions.map((s) => renderSuggestionCard(s))}
                    </div>
                  </LockedBlurOverlay>
                )}
              </div>
            );
          })()}
        </div>

        {/* RIGHT — Real Resume preview */}
        <div
          className="glass resume-preview-card analysis-col"
          style={{
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            height: "calc(100vh - 210px)",
            maxHeight: "calc(100vh - 210px)",
          }}
        >
          <div style={{ padding: "16px 20px 12px", borderBottom: "1px solid rgba(255,255,255,0.07)", flexShrink: 0, position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 20, fontWeight: 800, color: "white", letterSpacing: "-0.01em" }}>Resume Preview</div>
              <div style={{ fontSize: 11, fontFamily: "JetBrains Mono", color: "rgba(148,163,184,0.5)", marginTop: 2 }}>
                {resumeFileName}
              </div>
            </div>
            <Tooltip>
              <TooltipTrigger
                render={
                  <span className="tag tag-purple" style={{ position: "absolute", right: 20, fontSize: 10, cursor: "default" }}>
                    ✎ Click text to edit
                  </span>
                }
              />
              <TooltipContent side="left" sideOffset={6}>
                Click any text in preview to edit directly
              </TooltipContent>
            </Tooltip>
          </div>
          <div className="resume-preview-body custom-scrollbar" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "16px 18px" }}>
            {activeTab !== "score" && (
              <div style={{ fontSize: 11, fontFamily: "JetBrains Mono", color: "rgba(124,58,237,0.7)", marginBottom: 12, letterSpacing: "0.06em" }}>
                {activeTab === "keywords" ? "↑ MATCHED KEYWORDS HIGHLIGHTED" : activeTab === "gaps" ? "↑ GAP AREAS MARKED" : "↑ SUGGESTED CHANGES MARKED"}
              </div>
            )}
            <ParsedResumePreviewContent
              resume={displayParsedResume}
              editable={activeTab === "score"}
              highlightTerms={activeHighlightTerms}
              onResumeChange={handleParsedResumeEdit}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

