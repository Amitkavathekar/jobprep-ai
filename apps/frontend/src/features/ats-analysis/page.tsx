"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SquareSpin } from "@/components/ui/loader";
import { Screen } from "@/types";
import LockedBlurOverlay from "@/components/LockedBlurOverlay";
import api from "@/lib/axios";
import { fetchLatestAiAnalysisApi } from "@/services/aiAnalysisService";
import { clearResumeListCache, fetchUserResumesApi } from "@/services/resumeService";
import type { ParsedResumeRecord } from "@/components/ParsedResumePreviewModal";
import { TemplateResumePreview } from "@/features/resume-templates/components/TemplateResumePreview";
import { DEFAULT_TEMPLATE_ID } from "@/utils/resumeStructuredHelpers";
import {
  fetchMySubscriptionApi,
  openUpgradeModal,
  UserSubscriptionInfo,
} from "@/services/subscriptionService";

export interface ATSAnalysisProps {
  onNavigate?: (s: Screen) => void;
  hasActiveSubscription?: boolean;
  onOpenUpgradeModal?: () => void;
}

export interface CheckItem {
  label: string;
  pass: boolean;
  note?: string;
}

export interface KeywordCategory {
  category: string;
  matched: number;
  total: number;
  color: string;
}

export interface Recommendation {
  priority: "Critical" | "High" | "Medium" | "Low";
  text: string;
}

// Dynamic ATS keyword rules fetched from MongoDB database
let DYNAMIC_ACTION_VERBS: string[] = [];
let DYNAMIC_SOFT_SKILLS: string[] = [];
let DYNAMIC_INDUSTRY_TERMS: string[] = [];

function buildAtsFingerprint(
  resumeText: string,
  jobDescription: string,
  targetRole: string
): string {
  return `${(resumeText || "").trim()}|||${(jobDescription || "").trim()}|||${(targetRole || "").trim().toLowerCase()}`;
}

function extractJobTitleFromJd(jdText?: string): string {
  const trimmed = (jdText || "").trim();
  if (!trimmed) return "";
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.replace(/^[•\-*▪▫‣●◦>\s]+/, "").trim())
    .filter(Boolean);

  for (const line of lines.slice(0, 10)) {
    const labelMatch = line.match(
      /^(?:job\s*title|role\s*title|position\s*title|role|position|designation)\s*[:\-–]\s*(.+)$/i
    );
    if (labelMatch?.[1]?.trim()) {
      return labelMatch[1].trim().slice(0, 80);
    }
    const atMatch = line.match(
      /^(.{3,70}?)\s+(?:at|@|\||–|—|-)\s+([A-Z][A-Za-z0-9&.,'()\s]{1,50})$/
    );
    if (atMatch?.[1]?.trim()) {
      return atMatch[1].trim().slice(0, 80);
    }
  }

  const sentenceMatch = trimmed.match(
    /(?:we\s+are\s+(?:looking\s+for|hiring|seeking)|hiring\s+(?:for)?|seeking)\s+(?:a|an)\s+([A-Za-z0-9][A-Za-z0-9\s/+\-.&()]{2,65}?)(?:\s+(?:to\s+join|who\s+will|with\s+\d|at\s+|for\s+our)|[.,;\n]|$)/i
  );
  if (sentenceMatch?.[1]?.trim()) {
    return sentenceMatch[1].trim().slice(0, 80);
  }

  return lines[0] ? lines[0].slice(0, 60) : "";
}

function computeRealKeywordCoverage(
  matchedSkills: string[],
  missingSkills: string[],
  text: string
): KeywordCategory[] {
  const lower = (text || "").toLowerCase();
  const softList = DYNAMIC_SOFT_SKILLS.length > 0 ? DYNAMIC_SOFT_SKILLS : [
    "leadership", "communication", "teamwork", "problem solving", "collaboration",
    "adaptability", "critical thinking", "ownership", "agile", "scrum", "mentoring",
    "time management", "decision making", "presentation", "analytical", "creativity"
  ];
  const verbList = DYNAMIC_ACTION_VERBS.length > 0 ? DYNAMIC_ACTION_VERBS : [
    "built", "developed", "designed", "implemented", "optimized", "engineered",
    "deployed", "created", "led", "managed", "enhanced", "resolved", "architected",
    "integrated", "automated", "tested", "delivered", "collaborated", "spearheaded",
    "scaled", "maintained", "refactored", "analyzed", "orchestrated", "executed"
  ];
  const termList = DYNAMIC_INDUSTRY_TERMS.length > 0 ? DYNAMIC_INDUSTRY_TERMS : [
    "api", "rest", "restful", "ci/cd", "git", "github", "database", "sql", "nosql",
    "cloud", "docker", "microservices", "testing", "unit testing", "responsive",
    "performance", "security", "scalability", "full stack", "frontend", "backend",
    "mvc", "component", "state management", "production", "cross-platform"
  ];

  // 1. Technical Skills
  const techMatched = matchedSkills.length;
  const techTotal = Math.max(techMatched + missingSkills.length, 10);

  // 2. Soft Skills
  const matchedSoft = softList.filter((s) => {
    const regex = new RegExp(`\\b${s.replace(/\s+/g, "\\s+")}\\b`, "i");
    return regex.test(lower);
  });
  const softTotal = Math.max(matchedSoft.length, 6);

  // 3. Action Verbs
  const matchedVerbs = verbList.filter((v) => {
    const regex = new RegExp(`\\b${v}\\b`, "i");
    return regex.test(lower);
  });
  const verbsTotal = Math.max(matchedVerbs.length, 16);

  // 4. Industry Terms
  const matchedTerms = termList.filter((t) => {
    const regex = new RegExp(`\\b${t.replace(/\s+/g, "\\s+")}\\b`, "i");
    return regex.test(lower);
  });
  const termsTotal = Math.max(matchedTerms.length, 11);

  return [
    {
      category: "Technical Skills",
      matched: techMatched,
      total: techTotal,
      color: "#7c3aed",
    },
    {
      category: "Soft Skills",
      matched: matchedSoft.length,
      total: softTotal,
      color: "#10b981",
    },
    {
      category: "Action Verbs",
      matched: matchedVerbs.length,
      total: verbsTotal,
      color: "#06b6d4",
    },
    {
      category: "Industry Terms",
      matched: matchedTerms.length,
      total: termsTotal,
      color: "#f59e0b",
    },
  ];
}

function computeRealChecks(text: string, sections?: any[]): CheckItem[] {
  const clean = text || "";
  const lower = clean.toLowerCase();
  const secTitles = (sections || []).map((s: any) => (s.title || "").toLowerCase()).join(" ");

  // 1. Contact info check (Email & Phone)
  const hasEmail = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/.test(clean);
  const hasPhone = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}|\b\d{10}\b|\+?\d[\d\s().-]{8,}\d/.test(clean);
  const contactPass = hasEmail || hasPhone;

  // 2. No special / strange bullet characters in headings
  const hasSpecialHeadingChars =
    Array.isArray(sections) && sections.length > 0
      ? sections.some((s: any) => !s?.isHeader && /^[•\-\*▪▫❖★➤▶]/.test((s?.title || "").trim()))
      : /^[•\-\*▪▫❖★➤▶]\s*[A-Z\s]{3,35}$/m.test(clean);

  // 3. Professional Summary section
  const hasSummary =
    /summary|profile|about|objective/i.test(secTitles) ||
    /^(summary|professional summary|executive summary|about me|profile)/im.test(clean);

  // 4. Experience section
  const hasExperience =
    /experience|employment|work history/i.test(secTitles) ||
    /^(experience|work experience|employment history|professional experience)/im.test(clean);

  // 5. Skills section
  const hasSkills =
    /skills|technologies|competencies|tech stack/i.test(secTitles) ||
    /^(skills|technical skills|core competencies|technologies)/im.test(clean);

  // 6. Education section
  const hasEducation =
    /education|academics|qualifications/i.test(secTitles) ||
    /education|bachelor|master|degree|university|college|b\.tech|b\.e|bca|mca|b\.sc/i.test(lower);

  // 7. Date formatting
  const hasDates =
    /\b(20\d\d|19\d\d)\b/.test(clean) ||
    /(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}/i.test(clean);

  // 8. Measurable achievements (Metrics & Numbers)
  const hasMetrics =
    /\d+%\b|\d+\+\b|\b\d+(?:\.\d+)?\s*(x|months?|years?|yrs?|users|clients|projects|ms|teams|engineers|apps|releases|prs|stars|downloads|k|m)\b/i.test(
      clean
    );

  // 9. Action verbs usage
  const actionList = DYNAMIC_ACTION_VERBS.length > 0 ? DYNAMIC_ACTION_VERBS : ["built", "developed", "engineered"];
  const hasActionVerbs = actionList.some((v) => new RegExp(`\\b${v}\\b`, "i").test(lower));

  // 10. Resume length & content density
  const hasHealthyLength = clean.trim().length >= 250;

  return [
    {
      label: "Contact Info (Email & Phone)",
      pass: contactPass,
      note: contactPass ? undefined : "Add direct phone and email in body",
    },
    {
      label: "Clean Section Headings",
      pass: !hasSpecialHeadingChars,
      note: !hasSpecialHeadingChars ? undefined : "Use plain text titles without special bullet symbols",
    },
    {
      label: "Professional Summary Section",
      pass: hasSummary,
      note: hasSummary ? undefined : "Include a dedicated Summary or Profile section",
    },
    {
      label: "Work Experience Section",
      pass: hasExperience,
      note: hasExperience ? undefined : "Include chronological Work Experience details",
    },
    {
      label: "Categorized Skills Section",
      pass: hasSkills,
      note: hasSkills ? undefined : "Include a categorized Skills section for ATS parsing",
    },
    {
      label: "Education Credentials",
      pass: hasEducation,
      note: hasEducation ? undefined : "Include Degree, University, or Education details",
    },
    {
      label: "Standard Date Formatting",
      pass: hasDates,
      note: hasDates ? undefined : "Include 'Month YYYY' or 'YYYY' dates for roles",
    },
    {
      label: "Quantifiable Impact Metrics",
      pass: hasMetrics,
      note: hasMetrics ? undefined : "Add measurable achievements (e.g. %, numbers, scale)",
    },
    {
      label: "Strong Action Verbs in Experience",
      pass: hasActionVerbs,
      note: hasActionVerbs ? undefined : "Start achievements with action verbs (e.g. Built, Optimized)",
    },
    {
      label: "Content Length & Density",
      pass: hasHealthyLength,
      note: hasHealthyLength ? undefined : "Resume text is too brief for ATS keyword scoring",
    },
  ];
}

function buildFallbackParsedRecordFromSections(
  sections: any[],
  resumeName: string,
  templateId: string
): ParsedResumeRecord | null {
  if (!Array.isArray(sections) || sections.length === 0) return null;
  const header = sections.find((s) => s?.isHeader);
  const headerLines = String(header?.content || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const jobTitle =
    headerLines.length > 1 || (headerLines[0] && !/@|\+?\d[\d\s()-]{6,}/.test(headerLines[0]))
      ? headerLines[0]
      : "";
  const contactInfo =
    headerLines.length > 1 ? headerLines.slice(1).join(" · ") : !jobTitle ? headerLines[0] || "" : "";

  let summary = "";
  let skills: string[] = [];
  const extraSections: Array<{ title: string; content: string }> = [];

  for (const sec of sections) {
    if (!sec || sec.isHeader || !sec.content?.trim()) continue;
    const t = String(sec.title || "").trim();
    const tLower = t.toLowerCase();
    if (tLower === "professional summary" || tLower === "summary") {
      summary = sec.content.trim();
    } else if (tLower === "skills" || tLower === "key skills" || tLower === "technical skills") {
      skills = sec.content
        .split(/[,\n]+/)
        .map((s: string) => s.trim())
        .filter(Boolean);
    } else {
      extraSections.push({ title: t || "Section", content: sec.content.trim() });
    }
  }

  return {
    selected_template_id: templateId,
    file_name: resumeName || undefined,
    candidate_name: header?.title || "Candidate",
    job_title: jobTitle,
    contact_info: contactInfo,
    resume_summary: summary,
    skills,
    parsed_data: {
      job_title: jobTitle,
      contact_info: contactInfo,
      summary,
      skills,
      additional_sections: extraSections,
    },
  };
}

export default function ATSAnalysis({
  onNavigate,
  hasActiveSubscription = false,
  onOpenUpgradeModal,
}: ATSAnalysisProps) {
  const router = useRouter();

  // Dynamic live subscription & accurate feature limits from MongoDB Admin plans
  const [subInfo, setSubInfo] = useState<UserSubscriptionInfo | null>(null);

  useEffect(() => {
    const handleSync = () => {
      fetchMySubscriptionApi().then((data) => {
        if (data) {
          setSubInfo(data);
          setHasSubscription(Boolean(data.hasActiveSubscription && !data.isExpired));
        }
      });
    };

    window.addEventListener("subscription-updated", handleSync);
    window.addEventListener("subscription-usage-updated", handleSync);
    return () => {
      window.removeEventListener("subscription-updated", handleSync);
      window.removeEventListener("subscription-usage-updated", handleSync);
    };
  }, []);

  const [hasSubscription, setHasSubscription] = useState<boolean>(() => {
    if (Boolean(hasActiveSubscription)) return true;
    if (typeof window !== "undefined") {
      try {
        const u = JSON.parse(localStorage.getItem("user") || "{}");
        return Boolean(
          u?.hasActiveSubscription === true ||
          u?.isSubscribed === true ||
          (typeof u?.plan === "string" &&
            u.plan.trim() !== "" &&
            u.plan.toLowerCase() !== "none" &&
            u.plan.toLowerCase() !== "free" &&
            (!u.planExpiry || new Date(u.planExpiry) > new Date()))
        );
      } catch {}
    }
    return false;
  });
  const [score, setScore] = useState<number>(0);
  const [atsSummary, setAtsSummary] = useState<string>("");
  const [analyzing, setAnalyzing] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [targetRole, setTargetRole] = useState("Target Role");
  const [checks, setChecks] = useState<CheckItem[]>([]);
  const [keywordCoverage, setKeywordCoverage] = useState<KeywordCategory[]>([
    { category: "Technical Skills", matched: 0, total: 10, color: "#7c3aed" },
    { category: "Soft Skills", matched: 0, total: 6, color: "#10b981" },
    { category: "Action Verbs", matched: 0, total: 16, color: "#06b6d4" },
    { category: "Industry Terms", matched: 0, total: 11, color: "#f59e0b" },
  ]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [analyzedSections, setAnalyzedSections] = useState<any[]>([]);
  const [analyzedParsedResume, setAnalyzedParsedResume] = useState<ParsedResumeRecord | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(DEFAULT_TEMPLATE_ID);
  const [isResumeModalOpen, setIsResumeModalOpen] = useState(false);
  const [finalResumeRawText, setFinalResumeRawText] = useState("");
  const [analyzedResumeName, setAnalyzedResumeName] = useState<string>("");
  const [limitError, setLimitError] = useState<string | null>(null);
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [hasScannedResult, setHasScannedResult] = useState(false);

  useEffect(() => {
    if (isResumeModalOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [isResumeModalOpen]);

  const handleUpgradeClick = () => {
    if (onOpenUpgradeModal) {
      onOpenUpgradeModal();
    } else if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("open-membership-modal"));
    } else {
      openUpgradeModal("Upgrade your plan to unlock full ATS insights.");
    }
  };

  useEffect(() => {
    const handleSubUpdated = () => {
      try {
        const raw = localStorage.getItem("user");
        if (raw) {
          const u = JSON.parse(raw);
          const isPaid = Boolean(
            u?.hasActiveSubscription === true ||
            u?.isSubscribed === true ||
            (typeof u?.plan === "string" &&
              u.plan.trim() !== "" &&
              u.plan.toLowerCase() !== "none" &&
              u.plan.toLowerCase() !== "free" &&
              (!u.planExpiry || new Date(u.planExpiry) > new Date()))
          );
          setHasSubscription(isPaid);
        }
      } catch {}
    };
    window.addEventListener("subscription-updated", handleSubUpdated);
    return () => window.removeEventListener("subscription-updated", handleSubUpdated);
  }, []);

  const handleNav = (s: Screen) => {
    if (onNavigate) {
      onNavigate(s);
    } else {
      const route = s === "job-resume" ? "/resume" : `/${s}`;
      router.push(route);
    }
  };

  const applyATSData = (
    d: any,
    resumeName?: string,
    sourceText?: string,
    sectionsOverride?: any[]
  ) => {
    if (!d) return;
    setHasScannedResult(true);

    if (typeof d.score === "number") {
      setScore(d.score);
    }
    if (typeof d.summary === "string" && d.summary.trim()) {
      setAtsSummary(d.summary.trim());
    }
    if (d.targetJobRole) {
      setTargetRole(d.targetJobRole);
    }
    if (resumeName) {
      setUploadedFileName(resumeName);
    }

    const textToCheck = sourceText || d._sourceText || finalResumeRawText || "";
    const sectionsToCheck =
      Array.isArray(sectionsOverride) && sectionsOverride.length > 0
        ? sectionsOverride
        : analyzedSections;
    const matched: string[] = Array.isArray(d.matchedSkills) ? d.matchedSkills : [];
    const missing: string[] = Array.isArray(d.missingSkills) ? d.missingSkills : [];

    setKeywordCoverage(computeRealKeywordCoverage(matched, missing, textToCheck));
    setChecks(computeRealChecks(textToCheck, sectionsToCheck));

    const dynamicRecs: Recommendation[] = [];
    if (missing.length > 0) {
      dynamicRecs.push({
        priority: "High",
        text: `Incorporate missing keywords '${missing.slice(0, 4).join("', '")}' in your skills or experience sections.`,
      });
    }
    if (Array.isArray(d.recommendations) && d.recommendations.length > 0) {
      d.recommendations.forEach((r: string, idx: number) => {
        dynamicRecs.push({
          priority: idx === 0 ? "Critical" : idx === 1 ? "High" : "Medium",
          text: r,
        });
      });
    }
    if (Array.isArray(d.weaknesses) && d.weaknesses.length > 0) {
      d.weaknesses.forEach((w: string) => {
        dynamicRecs.push({
          priority: "Critical",
          text: w,
        });
      });
    }

    setRecommendations(dynamicRecs);
  };

  const isSubActive = Boolean(subInfo ? subInfo.hasActiveSubscription && !subInfo.isExpired : hasSubscription);
  const atsUsage = subInfo?.usage?.atsScans;
  const isUnlimitedAts = Boolean(atsUsage?.isUnlimited);
  const isAtsDisabled = Boolean(
    subInfo &&
      (subInfo.isExpired ||
        subInfo.featurePermissions?.atsResumeAnalysis === false ||
        atsUsage?.isDisabled)
  );
  const isLimitReached = Boolean(atsUsage?.limitReached || isAtsDisabled);
  const currentPlanName = subInfo?.plan?.name || (isSubActive ? "Active Plan" : "Free");

  const analyzeWithGroq = async (
    resumeText: string,
    effectiveRole: string,
    effectiveJd: string,
    resumeName?: string,
    sectionsOverride?: any[],
    latestSubInfo?: UserSubscriptionInfo | null,
    resolvedResumeIdOverride?: string
  ) => {
    const sectionsForChecks =
      Array.isArray(sectionsOverride) && sectionsOverride.length > 0
        ? sectionsOverride
        : analyzedSections;

    setChecks(computeRealChecks(resumeText, sectionsForChecks));

    const activeSub = latestSubInfo ?? subInfo;
    const activeUsage = activeSub?.usage?.atsScans;
    const unlimited = Boolean(activeUsage?.isUnlimited);
    const disabled = Boolean(
      activeSub &&
        (activeSub.isExpired ||
          activeSub.featurePermissions?.atsResumeAnalysis === false ||
          activeUsage?.isDisabled)
    );
    const reached = Boolean(
      activeUsage?.limitReached ||
        disabled ||
        (activeSub && !unlimited && typeof activeUsage?.remaining === "number" && activeUsage.remaining <= 0)
    );

    if (reached) {
      const msg = activeSub?.isExpired
        ? "Your subscription has expired. Upgrade your plan to continue."
        : disabled
        ? "ATS Analysis is not enabled on your current plan. Upgrade your plan to unlock access."
        : `Your ATS Analysis limit (${activeUsage?.limit ?? 0}) has been reached. Upgrade your plan to continue.`;
      setLimitError(msg);
      openUpgradeModal(msg);
      return;
    }

    setLimitError(null);
    setAnalyzing(true);
    try {
      if (DYNAMIC_ACTION_VERBS.length === 0) {
        try {
          const cfgRes = await api.get("/admin/ats-config");
          if (cfgRes.data?.success && cfgRes.data.data) {
            DYNAMIC_ACTION_VERBS = cfgRes.data.data.actionVerbs || [];
            DYNAMIC_SOFT_SKILLS = cfgRes.data.data.softSkills || [];
            DYNAMIC_INDUSTRY_TERMS = cfgRes.data.data.industryTerms || [];
          }
        } catch {}
      }

      let userId = "";
      let jobResumeId = "";
      try {
        const userRaw = typeof window !== "undefined" ? localStorage.getItem("user") : null;
        if (userRaw) {
          const u = JSON.parse(userRaw);
          userId = u?.id || u?._id || "";
        }
        jobResumeId =
          resolvedResumeIdOverride ||
          (userId ? localStorage.getItem(`jobprep_resume_id_${userId}`) : null) ||
          localStorage.getItem("jobprep_resume_id") ||
          "";
      } catch {}

      const res = await api.post("/ats/analyze", {
        resumeText: resumeText.trim(),
        targetJobRole: effectiveRole || "Target Role",
        jobDescription: effectiveJd.trim(),
        resumeName: resumeName || uploadedFileName || "",
        jobResumeId,
      });

      if (res?.data?.success && res.data?.data) {
        const d = res.data.data;
        if (d.subscription) {
          setSubInfo(d.subscription);
        }
        d._sourceText = resumeText.trim();
        d._jobDescription = effectiveJd.trim();
        d._inputFingerprint = buildAtsFingerprint(resumeText, effectiveJd, effectiveRole);
        d._analyzedAt = Date.now();
        d._isFromFinalResume = true;
        applyATSData(d, resumeName || uploadedFileName || undefined, resumeText, sectionsForChecks);

        const persistedResumeId = String(d.jobResumeId || jobResumeId || "");
        if (persistedResumeId) {
          if (userId) {
            localStorage.setItem(`jobprep_resume_id_${userId}`, persistedResumeId);
          }
          localStorage.setItem("jobprep_resume_id", persistedResumeId);
        }
        clearResumeListCache();
        if (userId) {
          localStorage.setItem(`jobprep_latest_ats_result_${userId}`, JSON.stringify(d));
        }
        localStorage.setItem("jobprep_latest_ats_result", JSON.stringify(d));
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("subscription-usage-updated"));
          window.dispatchEvent(new Event("activity-updated"));
          window.dispatchEvent(new Event("jobprep_resumes_updated"));
          window.dispatchEvent(new Event("ats-scans-updated"));
        }
      }
    } catch (err: any) {
      if (err?.response?.status === 403 || err?.response?.data?.limitReached) {
        const msg =
          err?.response?.data?.message ||
          "Your ATS Analysis plan limit has been reached. Upgrade your plan to continue.";
        setLimitError(msg);
        if (err?.response?.data?.data) {
          setSubInfo(err.response.data.data);
        } else {
          fetchMySubscriptionApi().then((data) => data && setSubInfo(data));
        }
        openUpgradeModal(msg);
      } else {
        console.warn("Real-time Groq ATS Analysis error:", err);
        toast.error("Could not calculate ATS analysis right now.");
      }
    } finally {
      setAnalyzing(false);
    }
  };

  // Load Step 1 JD + Step 3 Final Resume and run real-time Groq ATS comparison
  useEffect(() => {
    let cancelled = false;

    async function loadRealData() {
      try {
        let userId = "";
        try {
          const userRaw = typeof window !== "undefined" ? localStorage.getItem("user") : null;
          if (userRaw) {
            const u = JSON.parse(userRaw);
            userId = u?.id || u?._id || "";
            const isPaid = Boolean(
              u?.hasActiveSubscription === true ||
              u?.isSubscribed === true ||
              (typeof u?.plan === "string" &&
                u.plan.trim() !== "" &&
                u.plan.toLowerCase() !== "none" &&
                u.plan.toLowerCase() !== "free" &&
                (!u.planExpiry || new Date(u.planExpiry) > new Date()))
            );
            setHasSubscription(isPaid);
          }
        } catch {}

        const [latestSub, cfgRes] = await Promise.all([
          fetchMySubscriptionApi().catch(() => null),
          DYNAMIC_ACTION_VERBS.length === 0
            ? api.get("/admin/ats-config").catch(() => null)
            : Promise.resolve(null),
        ]);

        if (cancelled) return;

        if (latestSub) {
          setSubInfo(latestSub);
          setHasSubscription(Boolean(latestSub.hasActiveSubscription && !latestSub.isExpired));
        }
        if (cfgRes?.data?.success && cfgRes.data.data) {
          DYNAMIC_ACTION_VERBS = cfgRes.data.data.actionVerbs || [];
          DYNAMIC_SOFT_SKILLS = cfgRes.data.data.softSkills || [];
          DYNAMIC_INDUSTRY_TERMS = cfgRes.data.data.industryTerms || [];
        }

        // 1. Resolve Step 3 Final Resume ONLY (written by Step 3 Resume Editor)
        const finalResumeText =
          (userId ? localStorage.getItem(`jobprep_final_resume_text_${userId}`) : null) ||
          (typeof window !== "undefined" ? localStorage.getItem("jobprep_final_resume_text") : null) ||
          "";

        let finalSections: any[] = [];
        const savedSectionsRaw =
          (userId ? localStorage.getItem(`jobprep_final_resume_sections_${userId}`) : null) ||
          (typeof window !== "undefined" ? localStorage.getItem("jobprep_final_resume_sections") : null);

        if (savedSectionsRaw) {
          try {
            const parsed = JSON.parse(savedSectionsRaw);
            if (Array.isArray(parsed) && parsed.length > 0) {
              finalSections = parsed;
              setAnalyzedSections(parsed);
            }
          } catch {}
        }

        // 2. Resolve Step 1 Job Description ONLY (localStorage jobprep_jd, or DB /ai-analysis/latest jobDescription fallback)
        let targetJd =
          (userId ? localStorage.getItem(`jobprep_jd_${userId}`) : null) ||
          (typeof window !== "undefined" ? localStorage.getItem("jobprep_jd") : null) ||
          "";

        let latestStep1Meta: any = null;
        const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
        if (!targetJd.trim() || token) {
          const result = await fetchLatestAiAnalysisApi().catch(() => null);
          if (cancelled) return;
          if (result?.data) {
            latestStep1Meta = result.data;
            if (!targetJd.trim() && latestStep1Meta.jobDescription) {
              targetJd = String(latestStep1Meta.jobDescription).trim();
              if (targetJd) {
                if (userId) localStorage.setItem(`jobprep_jd_${userId}`, targetJd);
                localStorage.setItem("jobprep_jd", targetJd);
              }
            }
          }
        }

        // 2b. Resolve full structured resume & selected template ID from Step 3 / MongoDB
        const savedResumeId =
          (userId ? localStorage.getItem(`jobprep_resume_id_${userId}`) : null) ||
          localStorage.getItem("jobprep_resume_id") ||
          latestStep1Meta?.jobResumeId ||
          "";
        let dbResumeDoc: ParsedResumeRecord | null = null;
        if (token) {
          try {
            if (savedResumeId) {
              const jrRes = await api.get(`/resume/${savedResumeId}`);
              if (jrRes?.data?.success && jrRes.data?.data) {
                dbResumeDoc = jrRes.data.data as ParsedResumeRecord;
              }
            } else {
              const list = await fetchUserResumesApi<ParsedResumeRecord>();
              if (list.length > 0) {
                dbResumeDoc = list[0];
              }
            }
          } catch { }
        }
        if (cancelled) return;

        let localEditorRecord: ParsedResumeRecord | null = null;
        const localRecordRaw =
          (userId ? localStorage.getItem(`jobprep_editor_parsed_resume_${userId}`) : null) ||
          localStorage.getItem("jobprep_editor_parsed_resume") ||
          (userId ? localStorage.getItem(`jobprep_analysis_preview_parsed_resume_${userId}`) : null) ||
          localStorage.getItem("jobprep_analysis_preview_parsed_resume") ||
          (userId ? localStorage.getItem(`jobprep_parsed_resume_${userId}`) : null) ||
          localStorage.getItem("jobprep_parsed_resume");
        if (localRecordRaw) {
          try {
            const parsed = JSON.parse(localRecordRaw);
            if (parsed && typeof parsed === "object") {
              localEditorRecord = parsed as ParsedResumeRecord;
            }
          } catch { }
        }

        const resolvedTemplateId = String(
          dbResumeDoc?.selected_template_id ||
            latestStep1Meta?.selectedTemplateId ||
            latestStep1Meta?.parsedResume?.selected_template_id ||
            localEditorRecord?.selected_template_id ||
            DEFAULT_TEMPLATE_ID
        );
        const resolvedResumeRecord =
          localEditorRecord ||
          dbResumeDoc ||
          (latestStep1Meta?.parsedResume as ParsedResumeRecord | undefined) ||
          null;
        const resolvedResumeId = String(
          savedResumeId || dbResumeDoc?._id || resolvedResumeRecord?._id || ""
        );
        if (resolvedResumeId) {
          try {
            if (userId) {
              localStorage.setItem(`jobprep_resume_id_${userId}`, resolvedResumeId);
            }
            localStorage.setItem("jobprep_resume_id", resolvedResumeId);
          } catch {}
        }
        setSelectedTemplateId(resolvedTemplateId);
        if (resolvedResumeRecord) {
          setAnalyzedParsedResume({
            ...resolvedResumeRecord,
            selected_template_id: resolvedTemplateId,
          });
        } else {
          setAnalyzedParsedResume(null);
        }

        setFinalResumeRawText(finalResumeText);

        // 3. Resolve Target Job Role from uploaded JD first, then fallback to parsed resume
        let effectiveRole = extractJobTitleFromJd(targetJd);
        if (!effectiveRole) {
          const editorParsedRaw =
            (userId ? localStorage.getItem(`jobprep_editor_parsed_resume_${userId}`) : null) ||
            localStorage.getItem("jobprep_editor_parsed_resume");
          if (editorParsedRaw) {
            try {
              const ep = JSON.parse(editorParsedRaw);
              const editedTitle = ep?.job_title || ep?.parsed_data?.job_title || "";
              if (editedTitle) {
                effectiveRole = editedTitle;
              }
            } catch {}
          }
        }
        if (!effectiveRole) {
          effectiveRole = "Target Role";
        }
        setTargetRole(effectiveRole);

        // 4. Resume file name
        const currentResumeName =
          latestStep1Meta?.resumeFileName ||
          (userId ? localStorage.getItem(`jobprep_uploaded_resume_name_${userId}`) : null) ||
          localStorage.getItem("jobprep_uploaded_resume_name") ||
          "";
        if (currentResumeName) {
          setUploadedFileName(currentResumeName);
          setAnalyzedResumeName(currentResumeName);
        }

        // Require BOTH Step 1 JD and Step 3 Final Resume — no fallbacks
        if (!targetJd || targetJd.trim().length < 10) {
          toast.info("Please enter your Job Description in Step 1 first.");
          router.replace("/resume");
          return;
        }
        if (!finalResumeText || finalResumeText.trim().length < 15) {
          toast.info("Please finalize your resume in Step 3 first.");
          router.replace("/resume-editor");
          return;
        }

        setCheckingAccess(false);

        const needsScan =
          typeof window !== "undefined" && localStorage.getItem("jobprep_needs_ats_scan") === "true";

        if (needsScan) {
          try {
            localStorage.removeItem("jobprep_needs_ats_scan");
          } catch {}

          // Run real-time Groq comparison ONLY when explicitly triggered from Step 3 ("Step 4: Check ATS Score")
          setHasScannedResult(false);
          setScore(0);
          setAtsSummary("");
          setRecommendations([]);
          await analyzeWithGroq(
            finalResumeText,
            effectiveRole,
            targetJd,
            currentResumeName,
            finalSections,
            latestSub,
            resolvedResumeId
          );
          return;
        }

        const cachedATSResult =
          (userId ? localStorage.getItem(`jobprep_latest_ats_result_${userId}`) : null) ||
          (typeof window !== "undefined" ? localStorage.getItem("jobprep_latest_ats_result") : null);

        let parsedATS: any = null;
        if (cachedATSResult) {
          try {
            parsedATS = JSON.parse(cachedATSResult);
          } catch {}
        }

        if (parsedATS && typeof parsedATS.score === "number") {
          applyATSData(parsedATS, currentResumeName, finalResumeText, finalSections);
          return;
        }

        // Fall back to the latest saved ATS report in DB without triggering a new scan
        const reportsRes = await api.get("/reports/ats", { params: { limit: 1 } }).catch(() => null);
        if (cancelled) return;
        const latestReport = reportsRes?.data?.success ? reportsRes.data?.data?.items?.[0] : null;
        if (latestReport && typeof latestReport.overall_match_score === "number") {
          const restoredATS = {
            score: latestReport.overall_match_score,
            summary: latestReport.raw_summary || "",
            targetJobRole: latestReport.target_job_role || effectiveRole,
            matchedSkills: Array.isArray(latestReport.matched_skills) ? latestReport.matched_skills : [],
            missingSkills: Array.isArray(latestReport.missing_keywords) ? latestReport.missing_keywords : [],
            strengths: Array.isArray(latestReport.strengths) ? latestReport.strengths : [],
            weaknesses: Array.isArray(latestReport.weaknesses) ? latestReport.weaknesses : [],
            recommendations: Array.isArray(latestReport.recommendations) ? latestReport.recommendations : [],
            _sourceText: finalResumeText.trim(),
            _jobDescription: targetJd.trim(),
            _inputFingerprint: buildAtsFingerprint(finalResumeText, targetJd, effectiveRole),
            _analyzedAt: latestReport.created_at ? new Date(latestReport.created_at).getTime() : Date.now(),
            _isFromFinalResume: true,
          };
          try {
            if (userId) {
              localStorage.setItem(`jobprep_latest_ats_result_${userId}`, JSON.stringify(restoredATS));
            }
            localStorage.setItem("jobprep_latest_ats_result", JSON.stringify(restoredATS));
          } catch {}
          applyATSData(restoredATS, currentResumeName, finalResumeText, finalSections);
          return;
        }

        // No prior scan exists yet — show local formatting checks without running a new AI scan
        setChecks(computeRealChecks(finalResumeText, finalSections));
      } catch (e) {
        console.warn("Could not load real-time ATS analysis:", e);
        setCheckingAccess(false);
      }
    }

    loadRealData();
    return () => {
      cancelled = true;
    };
  }, []);

  const ScoreGauge = ({ value }: { value: number }) => {
    const color = value >= 80 ? "#10b981" : value >= 60 ? "#f59e0b" : "#ef4444";
    return (
      <div style={{ position: "relative", width: 170, height: 170, margin: "0 auto" }}>
        <svg width="170" height="170" viewBox="0 0 170 170">
          <circle cx="85" cy="85" r="66" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="14" />
          <circle
            cx="85"
            cy="85"
            r="66"
            fill="none"
            stroke={color}
            strokeWidth="14"
            strokeLinecap="round"
            strokeDasharray={`${(value / 100) * 414.69} 414.69`}
            transform="rotate(-90 85 85)"
            style={{ filter: `drop-shadow(0 0 12px ${color}99)`, transition: "stroke-dasharray 0.8s ease" }}
          />
        </svg>
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              fontSize: 54,
              fontWeight: 800,
              color: "white",
              letterSpacing: "-0.04em",
              lineHeight: 1,
            }}
          >
            {analyzing ? "..." : value}
          </div>
          <div
            style={{
              fontSize: 11,
              color: "rgba(148,163,184,0.6)",
              fontFamily: "JetBrains Mono",
              marginTop: 4,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            {analyzing ? "Scanning..." : "ATS Score"}
          </div>
        </div>
      </div>
    );
  };

  const passCount = checks.filter((c) => c.pass).length;
  const matchCategory =
    score >= 80 ? "Strong Match" : score >= 65 ? "Good Match" : score > 0 ? "Moderate Match" : "Scan Pending";
  const matchCategoryColor =
    score >= 80 ? "#10b981" : score >= 65 ? "#f59e0b" : score > 0 ? "#ef4444" : "rgba(148,163,184,0.6)";

  if (checkingAccess) {
    return (
      <div className="flex h-full min-h-[480px] flex-col items-center justify-center gap-3 text-slate-300">
        <SquareSpin size="lg" />
        <p className="text-sm font-medium">Loading ATS Analysis...</p>
      </div>
    );
  }

  if (isAtsDisabled) {
    return (
      <div className="fade-in page-container flex min-h-[480px] items-center justify-center p-6">
        <div className="glass max-w-lg rounded-2xl border border-violet-500/35 p-8 text-center">
          <div className="mb-3 text-4xl">🔒</div>
          <h2 className="text-xl font-extrabold text-white">
            {subInfo?.isExpired ? "Subscription Expired" : "ATS Analysis Locked"}
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            {subInfo?.isExpired
              ? "Your membership plan has expired. Upgrade or renew your plan to continue running ATS Analysis Scans."
              : "ATS Analysis Scans are not enabled on your current membership plan. Upgrade your plan to unlock access."}
          </p>
          <button
            type="button"
            className="btn-primary mt-5 px-6 py-2.5 text-sm font-bold"
            onClick={() =>
              openUpgradeModal(
                subInfo?.isExpired
                  ? "Your subscription has expired. Upgrade your plan to continue."
                  : "ATS Analysis is not enabled on your current plan. Upgrade your plan to unlock access."
              )
            }
          >
            ⚡ Upgrade Plan →
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fade-in mx-auto w-full max-w-7xl pb-8 2xl:max-w-screen-2xl"
      style={{
        height: "100%",
        overflowY: isResumeModalOpen ? "hidden" : "auto",
      }}
    >
      <div
        className="mb-5 flex flex-col mt-4 items-start justify-between gap-4 lg:flex-row lg:items-center"
      >
        <div className="min-w-0  flex-1">
          <h1 className="m-0 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            ATS <span className="gradient-text">Analysis</span>
          </h1>
          <p className="mt-1.5 mb-0 text-xs text-slate-400/80 sm:text-sm">
            {uploadedFileName && (
              <span className="ml-2 inline-block break-all font-semibold text-cyan-300">
                [Resume: {uploadedFileName}]
              </span>
            )}
          </p>
        </div>
        <div
          className="flex w-full flex-col gap-2.5 min-[481px]:flex-row min-[481px]:flex-wrap min-[481px]:items-center lg:w-auto"
        >
          <button
            type="button"
            className="btn-primary inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 px-4 py-2 text-[13px] min-[481px]:w-auto sm:min-h-0"
            style={{
              background: "linear-gradient(135deg, #7c3aed, #06b6d4)",
              cursor: "pointer",
            }}
            onClick={() => setIsResumeModalOpen(true)}
          >
            <span>👁️</span>
            <span>View Analyzed Resume</span>
          </button>
          <button
            type="button"
            className="btn-ghost inline-flex min-h-[44px] w-full shrink-0 items-center justify-center px-4 py-2 text-[13px] min-[481px]:w-auto sm:min-h-0"
            onClick={() => handleNav("resume-editor")}
          >
            Edit Resume in Step 3 →
          </button>
        </div>
      </div>

      {/* Modal Popup: Analyzed Resume from Step 3 (Resume Editor) */}
      {isResumeModalOpen && (
        <div
          className="fade-in"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(3, 3, 15, 0.85)",
            backdropFilter: "blur(14px)",
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "center",
            padding: "16px 20px",
            overflow: "hidden",
            overscrollBehavior: "contain",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsResumeModalOpen(false);
          }}
          onWheel={(e) => {
            if (e.target === e.currentTarget) e.preventDefault();
          }}
        >
          <div
            className="glass"
            style={{
              width: "100%",
              maxWidth: 880,
              height: "calc(100vh - 32px)",
              maxHeight: "calc(100vh - 32px)",
              display: "flex",
              flexDirection: "column",
              borderRadius: 16,
              border: "1px solid rgba(124, 58, 237, 0.45)",
              background: "rgba(10, 10, 30, 0.98)",
              boxShadow: "0 24px 64px rgba(0, 0, 0, 0.75), 0 0 35px rgba(124, 58, 237, 0.3)",
              overflow: "hidden",
              overscrollBehavior: "contain",
            }}
          >
            {/* Modal Header */}
            <div
              className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0a0a1e]/98 px-4 py-3.5 sm:px-6 sm:py-4"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 10,
                    background: "linear-gradient(135deg, rgba(124, 58, 237, 0.35), rgba(6, 182, 212, 0.25))",
                    border: "1px solid rgba(124, 58, 237, 0.45)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 18,
                    flexShrink: 0,
                  }}
                >
                  📄
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="m-0 text-sm font-extrabold tracking-tight text-white sm:text-base">
                      Analyzed Resume Preview
                    </h3>
                    <span className="tag tag-green" style={{ fontSize: 10, padding: "2px 8px" }}>
                      Source of Truth: Step 3
                    </span>
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-slate-400/75">
                    {uploadedFileName || analyzedResumeName || "My_Resume.pdf"} · {analyzedSections.length > 0 ? `${analyzedSections.length} Sections` : "Full Resume"}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="btn-ghost"
                style={{
                  padding: "6px 12px",
                  borderRadius: 8,
                  fontSize: 16,
                  color: "rgba(226, 232, 240, 0.8)",
                  border: "1px solid rgba(255, 255, 255, 0.1)",
                  cursor: "pointer",
                  lineHeight: 1,
                }}
                onClick={() => setIsResumeModalOpen(false)}
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div
              className="custom-scrollbar"
              style={{
                flex: 1,
                minHeight: 0,
                overflowY: "auto",
                overscrollBehavior: "contain",
                padding: "20px 24px",
              }}
            >
              {(() => {
                const previewRecord =
                  analyzedParsedResume ||
                  buildFallbackParsedRecordFromSections(
                    analyzedSections,
                    uploadedFileName || analyzedResumeName || "My_Resume.pdf",
                    selectedTemplateId || DEFAULT_TEMPLATE_ID
                  );

                if (previewRecord) {
                  return (
                    <TemplateResumePreview
                      resume={previewRecord}
                      templateId={selectedTemplateId || DEFAULT_TEMPLATE_ID}
                      sectionOrder={previewRecord.parsed_data?.section_order}
                      editable={false}
                      hideTemplateMeta
                    />
                  );
                }

                if (finalResumeRawText) {
                  return (
                    <div
                      style={{
                        padding: "16px",
                        borderRadius: 12,
                        background: "rgba(255, 255, 255, 0.02)",
                        border: "1px solid rgba(255, 255, 255, 0.06)",
                        fontSize: 12.5,
                        color: "rgba(226, 232, 240, 0.9)",
                        lineHeight: 1.65,
                        whiteSpace: "pre-line",
                      }}
                    >
                      {finalResumeRawText}
                    </div>
                  );
                }

                return (
                  <div style={{ textAlign: "center", padding: "40px 20px", color: "rgba(148, 163, 184, 0.7)" }}>
                    No resume content found yet. Upload or edit your resume in Step 1 or Step 3.
                  </div>
                );
              })()}
            </div>

            {/* Modal Footer */}
            <div
              className="sticky bottom-0 z-10 flex shrink-0 flex-col items-stretch justify-between gap-3 border-t border-white/[0.08] bg-[#0a0a1e]/98 px-4 py-3 sm:flex-row sm:items-center sm:px-6"
            >
              <div className="min-w-0 flex-1 text-[11.5px] text-slate-400/75">
                This is the exact content evaluated by ATS for match score, keywords, and formatting checks.
              </div>

              <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:gap-2.5">
                <button
                  type="button"
                  className="btn-ghost min-h-[40px] px-4 py-2 text-xs cursor-pointer sm:min-h-0"
                  onClick={() => setIsResumeModalOpen(false)}
                >
                  Close
                </button>
                <button
                  type="button"
                  className="btn-primary min-h-[40px] px-4 py-2 text-xs cursor-pointer sm:min-h-0 sm:whitespace-nowrap"
                  style={{
                    background: "linear-gradient(135deg, #7c3aed, #06b6d4)",
                  }}
                  onClick={() => {
                    setIsResumeModalOpen(false);
                    handleNav("resume-editor");
                  }}
                >
                  Edit in Resume Editor (Step 3) →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {(isLimitReached || limitError) && (
        <div
          className="mb-4 flex flex-col items-start justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/15 px-4 py-3 sm:flex-row sm:items-center"
        >
          <span className="text-[13px] font-semibold text-red-200">
            ⚠️ {limitError || `Your ${currentPlanName} ATS Analysis limit (${atsUsage?.limit ?? 0} scans) has been reached. Upgrade your plan to run more scans.`}
          </span>
          <button
            type="button"
            onClick={() =>
              openUpgradeModal(
                limitError || "Your ATS Analysis limit has been reached. Upgrade your plan to continue."
              )
            }
            className="btn-primary min-h-[40px] w-full shrink-0 whitespace-nowrap px-3.5 py-1.5 text-xs sm:min-h-0 sm:w-auto"
            style={{
              background: "linear-gradient(135deg, #7c3aed, #ec4899)",
            }}
          >
            Upgrade Plan →
          </button>
        </div>
      )}

      <div className="mb-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {/* Card 1: Score Gauge */}
        <div
          className="glass"
          style={{
            padding: "14px 16px",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ScoreGauge value={score} />
          <div style={{ marginTop: 6, fontSize: 15, fontWeight: 800, color: matchCategoryColor }}>
            {analyzing ? "Calculating ATS Score..." : matchCategory}
          </div>
          <div style={{ fontSize: 11, color: "rgba(148,163,184,0.65)", marginTop: 4, lineHeight: 1.4 }}>
            {analyzing
              ? "Comparing Step 1 Job Description with Step 3 Final Resume via Groq AI..."
              : atsSummary ||
                (hasScannedResult
                  ? "Evaluated against Step 1 Job Description & Step 3 Final Resume"
                  : "Click \"Step 4: Check ATS Score\" in Resume Editor (Step 3) to run an ATS scan.")}
          </div>
        </div>

        {/* Card 2: Formatting Checks */}
        {(() => {
          const renderCheckRow = (c: CheckItem) => (
            <div
              key={c.label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "3px 6px",
              }}
            >
              <span
                style={{
                  fontSize: 12,
                  color: c.pass ? "#10b981" : "#ef4444",
                  flexShrink: 0,
                }}
              >
                {c.pass ? "✓" : "✗"}
              </span>
              <span
                style={{
                  fontSize: 12,
                  color: c.pass ? "rgba(226,232,240,0.7)" : "rgba(252,165,165,0.9)",
                }}
              >
                {c.label}
              </span>
              {!c.pass && c.note && (
                <span
                  style={{
                    fontSize: 11,
                    color: "rgba(252,165,165,0.5)",
                    fontFamily: "JetBrains Mono",
                  }}
                >
                  — {c.note}
                </span>
              )}
            </div>
          );
          const visibleChecks = isSubActive ? checks : checks.slice(0, 2);
          const lockedChecks = !isSubActive ? checks.slice(2) : [];

          return (
            <div className="glass" style={{ padding: "14px 18px" }}>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: "white",
                  marginBottom: 10,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span>Formatting Checks</span>
                {!isSubActive && checks.length > 2 && (
                  <span style={{ fontSize: 11, color: "#c4b5fd", fontFamily: "JetBrains Mono" }}>
                    2/{checks.length} Visible
                  </span>
                )}
              </div>
              <div
                style={{
                  fontSize: 11,
                  fontFamily: "JetBrains Mono",
                  color: "rgba(148,163,184,0.4)",
                  marginBottom: 8,
                }}
              >
                {passCount}/{checks.length} passing
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                {visibleChecks.map(renderCheckRow)}
                {lockedChecks.length > 0 && (
                  <LockedBlurOverlay
                    isLocked
                    onOpenUpgradeModal={handleUpgradeClick}
                    customText="to view remaining checks"
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: 5, padding: "2px 0" }}>
                      {lockedChecks.map(renderCheckRow)}
                    </div>
                  </LockedBlurOverlay>
                )}
              </div>
            </div>
          );
        })()}

        {/* Card 3: Keyword Coverage */}
        <div className="glass" style={{ padding: "14px 18px" }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: "white", marginBottom: 10 }}>
            Keyword Coverage
          </div>
          {keywordCoverage.map((k) => (
            <div key={k.category} style={{ marginBottom: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                <span style={{ fontSize: 12, color: "rgba(148,163,184,0.8)" }}>{k.category}</span>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: k.color,
                    fontFamily: "JetBrains Mono",
                  }}
                >
                  {k.matched}/{k.total}
                </span>
              </div>
              <div className="progress-bar" style={{ height: 5 }}>
                <div
                  className="progress-fill"
                  style={{
                    width: `${Math.min(100, Math.round((k.matched / k.total) * 100))}%`,
                    background: `linear-gradient(90deg, ${k.color}, ${k.color}88)`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recommendations */}
      {(() => {
        const renderRecommendationRow = (r: Recommendation, i: number) => {
          const tagClasses = {
            Critical: "tag-red",
            High: "tag-amber",
            Medium: "tag-cyan",
            Low: "tag-green",
          };
          const tc = tagClasses[r.priority as keyof typeof tagClasses] || "tag-purple";
          return (
            <div
              key={`${r.priority}-${i}`}
              className="flex flex-col items-start gap-3 rounded-[10px] border border-white/[0.06] bg-white/[0.03] px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4"
            >
              <span className={`tag ${tc} shrink-0 px-2.5 py-1 text-[11px]`}>
                {r.priority}
              </span>
              <span className="min-w-0 flex-1 text-[13px] text-slate-200/80">
                {r.text}
              </span>
            </div>
          );
        };
        const visibleRecs = isSubActive ? recommendations : recommendations.slice(0, 2);
        const lockedRecs = !isSubActive ? recommendations.slice(2) : [];

        return (
          <div className="glass" style={{ padding: "20px 24px" }}>
            <div
              style={{
                fontSize: 14,
                fontWeight: 700,
                color: "white",
                marginBottom: 16,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span>Prioritized Recommendations</span>
              {!isSubActive && recommendations.length > 2 && (
                <span style={{ fontSize: 11, color: "#c4b5fd", fontFamily: "JetBrains Mono" }}>
                  2/{recommendations.length} Visible
                </span>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {recommendations.length === 0 ? (
                analyzing ? (
                  <div
                    style={{
                      padding: "16px 20px",
                      borderRadius: 10,
                      background: "rgba(124, 58, 237, 0.08)",
                      border: "1px solid rgba(124, 58, 237, 0.25)",
                      fontSize: 13,
                      color: "#c4b5fd",
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <span>⚡</span>
                    <span>Comparing Step 1 Job Description with Step 3 Final Resume via Groq AI...</span>
                  </div>
                ) : !hasScannedResult ? (
                  <div
                    style={{
                      padding: "16px 20px",
                      borderRadius: 10,
                      background: "rgba(124, 58, 237, 0.08)",
                      border: "1px solid rgba(124, 58, 237, 0.25)",
                      fontSize: 13,
                      color: "#c4b5fd",
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <span>ℹ️</span>
                    <span>
                      No ATS scan run yet. Go to Resume Editor (Step 3) and click &ldquo;Step 4: Check ATS Score&rdquo; to analyze your resume.
                    </span>
                  </div>
                ) : (
                  <div
                    style={{
                      padding: "16px 20px",
                      borderRadius: 10,
                      background: "rgba(16, 185, 129, 0.05)",
                      border: "1px solid rgba(16, 185, 129, 0.2)",
                      fontSize: 13,
                      color: "#6ee7b7",
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <span>✓</span>
                    <span>No critical ATS issues detected. Your resume matches key criteria for this target role!</span>
                  </div>
                )
              ) : (
                <>
                  {visibleRecs.map((r, i) => renderRecommendationRow(r, i))}
                  {lockedRecs.length > 0 && (
                    <LockedBlurOverlay
                      isLocked
                      onOpenUpgradeModal={handleUpgradeClick}
                      customText="to view remaining recommendations"
                    >
                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {lockedRecs.map((r, i) => renderRecommendationRow(r, i + 2))}
                      </div>
                    </LockedBlurOverlay>
                  )}
                </>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
