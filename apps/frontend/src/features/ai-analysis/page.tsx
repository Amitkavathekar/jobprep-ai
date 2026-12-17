"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/axios";
import {
  clearLatestAiAnalysisCache,
  fetchLatestAiAnalysisApi,
} from "@/services/aiAnalysisService";
import { clearResumeListCache } from "@/services/resumeService";
import { Screen, AIAnalysisProps, ResumeSection, AnalysisData } from "./types";
import LockedBlurOverlay from "@/components/LockedBlurOverlay";
import { LoadingSpinner } from "@/components/common";
import {
  getVisibleSectionKeys,
  type ParsedResumeRecord,
} from "@/components/ParsedResumePreviewModal";
import { TemplateResumePreview } from "@/features/resume-templates/components/TemplateResumePreview";
import { validateParsedResumeRecord } from "@/utils/resumeValidation";
import {
  DEFAULT_TEMPLATE_ID,
  appendAdditionalSectionToRecord,
  attachSectionOrderToRecord,
  buildOrderedSectionsFromRecord,
  computeMovedSectionOrder,
  stripSectionKeyFromRecord,
} from "@/utils/resumeStructuredHelpers";
import {
  fetchMySubscriptionApi,
  openUpgradeModal,
  UserSubscriptionInfo,
} from "@/services/subscriptionService";

function resolveSuggestionSection(rawSection?: string, text?: string): string {
  const mapExplicit = (val: string): string => {
    const v = val.toLowerCase();
    if (/technical\s+skills|skills\s+list|skills\s+section/.test(v)) return "Skills";
    if (/professional\s+summary|summary\s+section/.test(v)) return "Professional Summary";
    if (/work\s+experience|experience\s+section/.test(v)) return "Work Experience";
    if (/projects?\s+section|projects?\s+list|project\s+impact/.test(v)) return "Projects";
    return "";
  };

  const mapValue = (val: string): string => {
    const explicit = mapExplicit(val);
    if (explicit) return explicit;
    const v = val.toLowerCase();
    if (/summary|profile|headline|objective|about/.test(v)) return "Professional Summary";
    if (/skill|stack|technolog|framework|language|tool|librar/.test(v)) return "Skills";
    if (/project|portfolio|github|repo/.test(v)) return "Projects";
    if (/work|experience|intern|employment|career|role/.test(v)) return "Work Experience";
    if (/education|degree|university|college|academic|gpa/.test(v)) return "Education";
    if (/certif|license|credential/.test(v)) return "Certifications";
    if (/achiev|award|honor|accomplish/.test(v)) return "Achievements";
    return "";
  };

  if (rawSection && rawSection.trim()) {
    const fromRaw = mapValue(rawSection);
    if (fromRaw) return fromRaw;
    return rawSection.trim();
  }
  const fromText = text ? mapValue(text) : "";
  return fromText || "Work Experience";
}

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
    selected_template_id:
      pr.selected_template_id ||
      analysis.selectedTemplateId ||
      (matchesLocal ? localStored?.selected_template_id : undefined) ||
      "",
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
      section_titles: prPd?.section_titles || (matchesLocal ? localPd?.section_titles : undefined) || {},
      section_order: prPd?.section_order || (matchesLocal ? localPd?.section_order : undefined),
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
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(DEFAULT_TEMPLATE_ID);
  const [sectionOrder, setSectionOrder] = useState<string[]>([]);
  const [dbSaveState, setDbSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestRecordToSaveRef = useRef<ParsedResumeRecord | null>(null);
  const hasUnsavedChangesRef = useRef<boolean>(false);
  const lastToastErrorRef = useRef<string>("");
  const parsedResumeRecordRef = useRef<ParsedResumeRecord | null>(parsedResumeRecord);
  const sectionOrderRef = useRef<string[]>(sectionOrder);
  const previewSectionsRef = useRef<ResumeSection[]>(previewSections);
  const appliedSuggestionIdsRef = useRef<Set<number>>(appliedSuggestionIds);
  const analysisIdRef = useRef<string | undefined>(analysisData?.id);

  useEffect(() => {
    parsedResumeRecordRef.current = parsedResumeRecord;
    sectionOrderRef.current = sectionOrder;
    previewSectionsRef.current = previewSections;
    appliedSuggestionIdsRef.current = appliedSuggestionIds;
    analysisIdRef.current = analysisData?.id;
  }, [parsedResumeRecord, sectionOrder, previewSections, appliedSuggestionIds, analysisData?.id]);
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
        const result = await fetchLatestAiAnalysisApi().catch(() => null);
        const backendData = result?.data || null;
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
              const step2UpdatedAt = Number(
                (userId ? localStorage.getItem(`jobprep_step2_updated_at_${userId}`) : null) ||
                  localStorage.getItem("jobprep_step2_updated_at") ||
                  "0"
              );
              const finalUpdatedAt = Number(
                (userId ? localStorage.getItem(`jobprep_final_resume_updated_at_${userId}`) : null) ||
                  localStorage.getItem("jobprep_final_resume_updated_at") ||
                  "0"
              );
              if (finalUpdatedAt <= step2UpdatedAt) {
                const rawParsedPreview =
                  (userId ? localStorage.getItem(`jobprep_analysis_preview_parsed_resume_${userId}`) : null) ||
                  localStorage.getItem("jobprep_analysis_preview_parsed_resume");
                if (rawParsedPreview) {
                  const parsed = JSON.parse(rawParsedPreview);
                  if (parsed && typeof parsed === "object") {
                    savedParsedResume = parsed as ParsedResumeRecord;
                  }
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

          const initialIds =
            savedIds.length > 0
              ? savedIds
              : Array.isArray(activeAnalysis.appliedSuggestionIds)
                ? activeAnalysis.appliedSuggestionIds
                : [];

          const initialSections =
            savedSections ||
            (backendSections.length > 0 ? backendSections : (activeAnalysis.resumeSections || []));

          // Clean any legacy oversized sentence accidentally stored inside skills
          const rawRecord = savedParsedResume || normalizeParsedResume(activeAnalysis, initialSections, userId);
          const resolvedTemplateId = String(
            backendData?.selectedTemplateId ||
              backendData?.parsedResume?.selected_template_id ||
              activeAnalysis.selectedTemplateId ||
              activeAnalysis.parsedResume?.selected_template_id ||
              rawRecord.selected_template_id ||
              DEFAULT_TEMPLATE_ID
          );
          const cleanSkills = (rawRecord.skills || []).filter((sk) => String(sk || "").trim().length <= 60);
          const cleanSkillCats = (rawRecord.parsed_data?.skill_categories || []).map((c) => ({
            ...c,
            items: (c.items || []).filter((sk) => String(sk || "").trim().length <= 60),
          }));
          const cleanedRecord: ParsedResumeRecord = {
            ...rawRecord,
            selected_template_id: resolvedTemplateId,
            skills: cleanSkills,
            parsed_data: rawRecord.parsed_data
              ? {
                  ...rawRecord.parsed_data,
                  skills: cleanSkills,
                  skill_categories: cleanSkillCats,
                }
              : rawRecord.parsed_data,
          };

          const effectiveOrder = getVisibleSectionKeys(
            cleanedRecord,
            cleanedRecord.parsed_data?.section_order
          );
          const orderedSections = buildOrderedSectionsFromRecord(cleanedRecord, effectiveOrder);

          setSelectedTemplateId(resolvedTemplateId);
          setSectionOrder(effectiveOrder);
          setAppliedSuggestionIds(new Set(initialIds));
          setPreviewSections(orderedSections.length > 0 ? orderedSections : initialSections);
          setParsedResumeRecord(cleanedRecord);

          // Store original baseline skills for this analysis so Undo never removes pre-existing skills
          try {
            const origKey = userId ? `jobprep_step2_base_skills_${userId}` : "jobprep_step2_base_skills";
            const origAnalysisKey = userId ? `jobprep_step2_base_skills_id_${userId}` : "jobprep_step2_base_skills_id";
            if (localStorage.getItem(origAnalysisKey) !== analysisId || initialIds.length === 0) {
              localStorage.setItem(origAnalysisKey, analysisId);
              localStorage.setItem(origKey, JSON.stringify(cleanSkills));
            }
          } catch { }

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
      router.replace("/resume");
    }
  }, [loading, analysisData, router]);

  const handleNavigate = (s: Screen) => {
    if (onNavigate) {
      onNavigate(s);
    } else {
      const route = s === "job-resume" ? "/resume" : `/${s}`;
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
      const now = String(Date.now());
      if (userId) {
        localStorage.setItem(`jobprep_applied_suggestion_ids_${userId}`, JSON.stringify(idArr));
        localStorage.setItem(`jobprep_analysis_preview_sections_${userId}`, JSON.stringify(nextSections));
        localStorage.setItem(`jobprep_final_resume_sections_${userId}`, JSON.stringify(nextSections));
        localStorage.setItem(`jobprep_step2_updated_at_${userId}`, now);
        if (nextParsedResume) {
          localStorage.setItem(`jobprep_analysis_preview_parsed_resume_${userId}`, JSON.stringify(nextParsedResume));
        }
      }
      localStorage.setItem("jobprep_applied_suggestion_ids", JSON.stringify(idArr));
      localStorage.setItem("jobprep_analysis_preview_sections", JSON.stringify(nextSections));
      localStorage.setItem("jobprep_final_resume_sections", JSON.stringify(nextSections));
      localStorage.setItem("jobprep_step2_updated_at", now);
      if (nextParsedResume) {
        localStorage.setItem("jobprep_analysis_preview_parsed_resume", JSON.stringify(nextParsedResume));
      }
    } catch (e) {
      console.warn("Could not persist applied suggestions to localStorage:", e);
    }
  };

  const showValidationToast = (message: string) => {
    if (lastToastErrorRef.current !== message) {
      lastToastErrorRef.current = message;
      toast.error(message);
      window.setTimeout(() => {
        if (lastToastErrorRef.current === message) {
          lastToastErrorRef.current = "";
        }
      }, 3000);
    }
  };

  const syncStep2ChangesToBackend = async (
    nextSet: Set<number>,
    nextSections: ResumeSection[],
    nextParsedResume?: ParsedResumeRecord | null
  ): Promise<boolean> => {
    if (nextParsedResume) {
      const validation = validateParsedResumeRecord(nextParsedResume);
      if (!validation.isValid) {
        setDbSaveState("error");
        showValidationToast(
          validation.errors[0]?.message || "Please fix invalid resume fields."
        );
        return false;
      }
    }

    setDbSaveState("saving");
    try {
      const res = await api.patch("/ai-analysis/latest/sync", {
        analysisId: analysisIdRef.current,
        parsedResume: nextParsedResume,
        sections: nextSections,
        appliedSuggestionIds: Array.from(nextSet),
      });
      const updated = res?.data?.data as AnalysisData | undefined;
      if (updated && typeof updated.score === "number") {
        setAnalysisData((prev) =>
          prev
            ? {
                ...prev,
                score: updated.score,
                matchLevel: updated.matchLevel,
                keywords: updated.keywords || prev.keywords,
                appliedSuggestionIds: updated.appliedSuggestionIds,
              }
            : prev
        );

        try {
          let userId = "";
          const userRaw = typeof window !== "undefined" ? localStorage.getItem("user") : null;
          if (userRaw) {
            const u = JSON.parse(userRaw);
            userId = u?.id || u?._id || "";
          }
          if (userId) {
            localStorage.setItem(`jobprep_latest_analysis_${userId}`, JSON.stringify(updated));
          }
          localStorage.setItem("jobprep_latest_analysis", JSON.stringify(updated));
        } catch { }
      }

      if (!nextParsedResume || latestRecordToSaveRef.current === nextParsedResume) {
        hasUnsavedChangesRef.current = false;
      }
      setDbSaveState("saved");
      clearLatestAiAnalysisCache();
      clearResumeListCache();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("jobprep_resumes_updated"));
      }
      return true;
    } catch (err: any) {
      console.warn("Could not sync Step 2 resume updates to backend:", err);
      setDbSaveState("error");
      const msg =
        err?.response?.data?.message || "Could not save resume updates to database.";
      showValidationToast(msg);
      return false;
    }
  };

  const scheduleStep2Sync = (
    nextSet: Set<number>,
    nextSections: ResumeSection[],
    nextRecord: ParsedResumeRecord
  ) => {
    latestRecordToSaveRef.current = nextRecord;
    hasUnsavedChangesRef.current = true;

    const validation = validateParsedResumeRecord(nextRecord);
    if (!validation.isValid) {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      setDbSaveState("error");
      showValidationToast(
        validation.errors[0]?.message || "Please fix invalid resume fields."
      );
      return;
    }

    persistAppliedSuggestions(nextSet, nextSections, nextRecord);

    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
    }
    setDbSaveState("saving");
    syncTimerRef.current = setTimeout(() => {
      syncTimerRef.current = null;
      void syncStep2ChangesToBackend(nextSet, nextSections, nextRecord);
    }, 500);
  };

  useEffect(() => {
    return () => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      if (hasUnsavedChangesRef.current && latestRecordToSaveRef.current) {
        void syncStep2ChangesToBackend(
          appliedSuggestionIdsRef.current,
          previewSectionsRef.current,
          latestRecordToSaveRef.current
        );
      }
    };
  }, []);

  const handleStructuredResumeChange = useCallback((updated: ParsedResumeRecord) => {
    const nextOrder = getVisibleSectionKeys(updated, sectionOrderRef.current);
    const nextSections = buildOrderedSectionsFromRecord(updated, nextOrder);
    setParsedResumeRecord(updated);
    setSectionOrder(nextOrder);
    setPreviewSections(nextSections);
    scheduleStep2Sync(appliedSuggestionIdsRef.current, nextSections, updated);
  }, []);

  const handleMoveStructuredSection = useCallback(
    (sectionKey: string, direction: "up" | "down") => {
      const currentRecord = parsedResumeRecordRef.current;
      if (!currentRecord) return;
      const nextOrder = computeMovedSectionOrder(
        currentRecord,
        sectionOrderRef.current,
        sectionKey,
        direction
      );
      if (!nextOrder) return;
      const nextRecord = attachSectionOrderToRecord(currentRecord, nextOrder);
      const nextSections = buildOrderedSectionsFromRecord(nextRecord, nextOrder);

      setSectionOrder(nextOrder);
      setParsedResumeRecord(nextRecord);
      setPreviewSections(nextSections);
      scheduleStep2Sync(appliedSuggestionIdsRef.current, nextSections, nextRecord);
    },
    []
  );

  const handleRemoveStructuredSection = useCallback(
    (sectionKey: string, sectionTitle: string) => {
      const currentRecord = parsedResumeRecordRef.current;
      if (!currentRecord) return;
      if (!confirm(`Remove "${sectionTitle}" section?`)) return;

      const stripped = stripSectionKeyFromRecord(currentRecord, sectionKey);
      const nextOrder = getVisibleSectionKeys(
        stripped,
        sectionOrderRef.current.filter((k) => k !== sectionKey)
      );
      const nextRecord = attachSectionOrderToRecord(stripped, nextOrder);
      const nextSections = buildOrderedSectionsFromRecord(nextRecord, nextOrder);

      setSectionOrder(nextOrder);
      setParsedResumeRecord(nextRecord);
      setPreviewSections(nextSections);
      scheduleStep2Sync(appliedSuggestionIdsRef.current, nextSections, nextRecord);
      toast.info(`Removed "${sectionTitle}" section.`);
    },
    []
  );

  const handleAddSection = useCallback(() => {
    const currentRecord = parsedResumeRecordRef.current;
    if (!currentRecord) return;
    const appended = appendAdditionalSectionToRecord(currentRecord);
    const nextOrder = getVisibleSectionKeys(appended, sectionOrderRef.current);
    const nextRecord = attachSectionOrderToRecord(appended, nextOrder);
    const nextSections = buildOrderedSectionsFromRecord(nextRecord, nextOrder);

    setSectionOrder(nextOrder);
    setParsedResumeRecord(nextRecord);
    setPreviewSections(nextSections);
    scheduleStep2Sync(appliedSuggestionIdsRef.current, nextSections, nextRecord);
    toast.info("Added new section to your resume.");
  }, []);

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

  const activeHighlightTerms = useMemo(() => {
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
  }, [activeTab, analysisData, appliedSuggestionIds]);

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
  const displayParsedResume =
    parsedResumeRecord || normalizeParsedResume(analysisData, previewSections, "");

  return (
    <div className="fade-in mx-auto flex w-full max-w-7xl flex-col lg:h-full lg:overflow-hidden 2xl:max-w-screen-2xl">
      {/* Header */}
      <div className="mb-2 mt-2 flex shrink-0 flex-col items-start justify-between gap-3 lg:flex-row lg:items-center">
        <div className="min-w-0 ">
          <h1 className=" text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Step 2: AI <span className="gradient-text">Analysis</span>
          </h1>
          
        </div>
        <div className="flex w-full flex-col gap-2.5 min-[481px]:w-auto min-[481px]:flex-row min-[481px]:flex-wrap min-[481px]:items-center">
          <button
            className="btn-ghost min-h-[44px] w-full px-4 py-2 text-[13px] min-[481px]:w-auto sm:min-h-0"
            onClick={() => handleNavigate("job-resume")}
          >
            ← Re-upload
          </button>
          <button
            className="btn-primary min-h-[44px] w-full px-4 py-2 text-[13px] min-[481px]:w-auto sm:min-h-0"
            onClick={async () => {
              if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
                document.activeElement.blur();
                await new Promise((r) => setTimeout(r, 0));
              }
              if (hasUnsavedChangesRef.current && latestRecordToSaveRef.current) {
                const ok = await syncStep2ChangesToBackend(
                  appliedSuggestionIdsRef.current,
                  previewSectionsRef.current,
                  latestRecordToSaveRef.current
                );
                if (!ok) return;
              }
              try {
                let userId = "";
                const userRaw = typeof window !== "undefined" ? localStorage.getItem("user") : null;
                if (userRaw) {
                  const u = JSON.parse(userRaw);
                  userId = u?.id || u?._id || "";
                }
                if (userId) {
                  localStorage.setItem(`jobprep_editor_unlocked_${userId}`, "true");
                }
                localStorage.setItem("jobprep_editor_unlocked", "true");
                window.dispatchEvent(new Event("jobprep_unlocked"));
              } catch {}
              handleNavigate("resume-editor");
            }}
          >
            Step 3: Apply Suggestions →
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-3 mt-0 flex shrink-0 gap-1.5 overflow-x-auto border-b border-white/8 pb-2.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => handleTabChange(t.id)}
            className="min-h-[44px] shrink-0 whitespace-nowrap rounded-lg px-4 py-1 text-[13px] font-medium transition-all cursor-pointer sm:min-h-0"
            style={{
              border: activeTab === t.id ? "1px solid rgba(124,58,237,0.5)" : "1px solid transparent",
              background: activeTab === t.id ? "rgba(124,58,237,0.15)" : "transparent",
              color: activeTab === t.id ? "#c4b5fd" : "rgba(148,163,184,0.7)",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Two-column layout: AI Analysis (left) | Resume (right) — exact same width & height */}
      <div className="grid grid-cols-1 items-stretch gap-5 lg:h-[calc(100vh-142px)] lg:max-h-[calc(100vh-142px)] lg:min-h-0 lg:grid-cols-[2fr_3fr] lg:overflow-hidden">
        {/* LEFT — AI Analysis content */}
        <div className="glass flex h-[78vh] min-h-0 min-w-0 flex-col overflow-hidden lg:h-full lg:max-h-full">
          <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-4">
          {activeTab === "score" && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 items-start gap-4 2xl:grid-cols-[220px_minmax(0,1fr)]">
                <div className="glass flex h-[230px] shrink-0 flex-col items-center justify-center p-6 text-center sm:h-[250px]">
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
              return (
                <div
                  key={s.id}
                  className="glass"
                  style={{
                    padding: "18px 22px",
                  }}
                >
                  <div className="flex flex-col items-start gap-3 sm:flex-row sm:gap-4">
                    <div style={{ width: 28, height: 28, borderRadius: 7, background: s.impact === "high" ? "rgba(16,185,129,0.2)" : s.impact === "medium" ? "rgba(245,158,11,0.2)" : "rgba(6,182,212,0.2)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, color: s.impact === "high" ? "#10b981" : s.impact === "medium" ? "#f59e0b" : "#06b6d4", fontFamily: "JetBrains Mono", flexShrink: 0 }}>{s.id}</div>
                    <div className="min-w-0 flex-1">
                      <div className="mb-2 flex flex-wrap gap-2">
                        <span
                          className="tag tag-purple inline-flex items-center rounded-full border border-violet-500/35 bg-violet-600/20 px-2.5 py-1 text-[11px] font-semibold text-violet-300"
                        >
                          {resolveSuggestionSection(s.section, s.text)}
                        </span>
                      </div>
                      <div style={{ fontSize: 14, color: "rgba(226,232,240,0.85)", lineHeight: 1.5 }}>
                        {String(s.text || "").replace(/^(?:\[\s*[^\]]+\s*\]\s*)+/g, "").trim()}
                      </div>
                    </div>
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
        </div>

        {/* RIGHT — Real Resume preview (Editor Template, editable without toolbar/template picker) */}
        <div
          className="glass flex h-[78vh] min-h-0 min-w-0 flex-col overflow-hidden lg:h-full lg:max-h-full"
        >
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-2.5 sm:px-5">
            <div className="min-w-0 flex-1 text-left">
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-lg font-extrabold tracking-tight text-white sm:text-xl">
                  Resume Preview
                </div>
                {dbSaveState === "saving" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                    Saving...
                  </span>
                )}
                {dbSaveState === "saved" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    Saved
                  </span>
                )}
              </div>
              <div className="mt-0.5 truncate font-mono text-[11px] text-slate-400/60">
                {resumeFileName}
              </div>
            </div>
          </div>
          <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-4 sm:px-5">
        
            <TemplateResumePreview
              resume={displayParsedResume}
              templateId={selectedTemplateId || DEFAULT_TEMPLATE_ID}
              sectionOrder={sectionOrder}
              editable
              highlightTerms={activeHighlightTerms}
              onResumeChange={handleStructuredResumeChange}
              onMoveSection={handleMoveStructuredSection}
              onRemoveSection={handleRemoveStructuredSection}
            />

            <button
              type="button"
              onClick={handleAddSection}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                padding: "12px 18px",
                borderRadius: 10,
                border: "1px dashed rgba(124, 58, 237, 0.45)",
                background: "rgba(124, 58, 237, 0.05)",
                color: "#c4b5fd",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.2s ease",
                marginTop: 14,
                marginBottom: 16,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "rgba(124, 58, 237, 0.14)";
                e.currentTarget.style.borderColor = "rgba(124, 58, 237, 0.75)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "rgba(124, 58, 237, 0.05)";
                e.currentTarget.style.borderColor = "rgba(124, 58, 237, 0.45)";
              }}
            >
              <span style={{ fontSize: 16 }}>+</span>
              <span>Add New Resume Section</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

