"use client";

import { memo, useState, useEffect, useRef, useMemo, useCallback, type RefObject } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCircle2,
  LayoutGrid,
  Loader2,
  ArrowLeft,
  Check,
  Download,
} from "lucide-react";
import { validateParsedResumeRecord } from "@/utils/resumeValidation";
import { SquareSpin } from "@/components/ui/loader";
import { Screen } from "@/types";
import LockedBlurOverlay from "@/components/LockedBlurOverlay";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  getVisibleSectionKeys,
  type ParsedResumeRecord,
} from "@/components/ParsedResumePreviewModal";
import {
  TemplateResumePreview,
  type ResumePreviewToolbarSnapshot,
  type TemplateResumePreviewHandle,
} from "@/features/resume-templates/components/TemplateResumePreview";
import type { PreviewEditorMode } from "@/components/editor/resume-toolbar-bridge";
import { mapParsedResumeToCVAurumDocument } from "@/features/resume-templates/adapter";
import type { ResumeDocument } from "@/features/resume-templates/engine/types/document";
import { getTemplate, TEMPLATES } from "@/features/resume-templates/engine/templates/registry";

const TemplateGalleryPanel = dynamic(
  () =>
    import("@/features/resume-templates/components/TemplateGalleryModal").then(
      (m) => m.TemplateGalleryPanel
    ),
  { ssr: false }
);

const ResumePlateToolbarHeader = dynamic(
  () =>
    import("@/components/editor/resume-plate-editor").then(
      (m) => m.ResumePlateToolbarHeader
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-[46px] w-full shrink-0 border-b border-white/[0.08] bg-white/[0.03] px-3 py-1 sm:px-4" />
    ),
  }
);
import api from "@/lib/axios";
import { fetchLatestAiAnalysisApi } from "@/services/aiAnalysisService";
import { fetchUserResumesApi } from "@/services/resumeService";
import {
  fetchMySubscriptionApi,
  consumeFeatureLimitApi,
  openUpgradeModal,
  UserSubscriptionInfo,
} from "@/services/subscriptionService";

const DEFAULT_TEMPLATE_ID = "modern";

export interface ResumeEditorProps {
  onNavigate?: (s: Screen) => void;
  hasActiveSubscription?: boolean;
  onOpenUpgradeModal?: () => void;
}

export interface ResumeSectionItem {
  title: string;
  isHeader?: boolean;
  content: string;
}

export type Status = "pending" | "accepted" | "rejected";

export interface Suggestion {
  id: number;
  section: string;
  type: "Quantify" | "Impact" | "Action Verbs" | "Keywords" | "Alignment" | "ATS Clarity" | "Detail" | (string & {});
  status: Status;
  original: string;
  suggested: string;
  impact: "high" | "medium" | "low";
}

function readStoredParsedResumeForEditor(userId: string): ParsedResumeRecord | null {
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

function normalizeParsedResumeForEditor(
  activeData: any,
  fallbackSections: ResumeSectionItem[],
  userId: string
): ParsedResumeRecord {
  const pr: Record<string, any> = (activeData?.parsedResume as Record<string, any>) || {};
  const localStored = readStoredParsedResumeForEditor(userId);
  const matchesLocal =
    localStored &&
    ((activeData?.jobResumeId && localStored._id === activeData.jobResumeId) ||
      (activeData?.resumeFileName && localStored.file_name === activeData.resumeFileName) ||
      !activeData?.parsedResume);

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
    _id: pr._id || activeData?.jobResumeId || (matchesLocal ? localStored?._id : undefined),
    resume_title: pr.resume_title || (matchesLocal ? localStored?.resume_title : undefined),
    file_name:
      activeData?.resumeFileName ||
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
      section_titles: prPd?.section_titles || {},
    },
  };
}

function buildOrderedSectionsFromRecord(
  record: ParsedResumeRecord,
  order?: string[]
): ResumeSectionItem[] {
  const pd = record.parsed_data;
  const titles = pd?.section_titles || {};
  const sections: ResumeSectionItem[] = [];

  const name = record.candidate_name || record.personal_details?.full_name || "Candidate";
  const contactText =
    record.contact_info ||
    pd?.contact_info ||
    [
      record.personal_details?.email,
      record.personal_details?.phone,
      record.personal_details?.location,
      record.personal_details?.linkedin,
      record.personal_details?.github,
      record.personal_details?.portfolio,
      ...(record.personal_details?.other_links || []),
    ]
      .filter(Boolean)
      .join(" · ");

  const headerContent = [record.job_title || pd?.job_title, contactText].filter(Boolean).join("\n");
  if (name || headerContent) {
    sections.push({ title: name, isHeader: true, content: headerContent });
  }

  const orderedKeys = getVisibleSectionKeys(record, order);
  const additionalSections = pd?.additional_sections || [];
  const knownTitles = new Set([
    "professional summary",
    "summary",
    "work experience",
    "skills",
    "key skills",
    "technical skills",
    "projects",
    "education",
    "certifications",
    "achievements & awards",
    "achievements",
  ]);
  const fallbackSections = (record.resume_sections || []).filter((sec) => {
    if (sec.isHeader || !sec.content?.trim()) return false;
    const t = (sec.title || "").trim().toLowerCase();
    if (knownTitles.has(t)) return false;
    if (additionalSections.some((a) => (a.title || "").trim().toLowerCase() === t)) return false;
    return true;
  });
  const extraList = [...additionalSections, ...fallbackSections];

  for (const key of orderedKeys) {
    if (key === "summary") {
      const summary = record.resume_summary || pd?.summary || "";
      if (summary) {
        sections.push({ title: titles[key] || "Professional Summary", content: summary });
      }
    } else if (key === "experience") {
      const workExp = record.work_experience?.length
        ? record.work_experience
        : pd?.work_experience || [];
      if (workExp.length > 0) {
        const blocks = workExp.map((exp) => {
          const rolePart = [exp.position, exp.company].filter(Boolean).join(" · ");
          const metaPart = [exp.duration, exp.location].filter(Boolean).join(" | ");
          const heading = [rolePart, metaPart].filter(Boolean).join(" — ");
          return [heading, exp.description].filter(Boolean).join("\n");
        });
        sections.push({ title: titles[key] || "Work Experience", content: blocks.join("\n\n") });
      }
    } else if (key === "skills") {
      const cats = pd?.skill_categories || [];
      const skills = record.skills?.length ? record.skills : pd?.skills || [];
      if (cats.length > 0) {
        const lines = cats
          .filter((c) => (c.items || []).length > 0)
          .map((c) =>
            c.category ? `${c.category}: ${(c.items || []).join(", ")}` : (c.items || []).join(", ")
          );
        if (lines.length > 0) {
          sections.push({ title: titles[key] || "Skills", content: lines.join("\n") });
        }
      } else if (skills.length > 0) {
        sections.push({ title: titles[key] || "Skills", content: skills.join(", ") });
      }
    } else if (key === "projects") {
      const projects = record.projects?.length ? record.projects : pd?.projects || [];
      if (projects.length > 0) {
        const blocks = projects.map((proj) => {
          const titleLine = [proj.name, proj.duration].filter(Boolean).join(" · ");
          const techLine = proj.technologies ? `Technologies: ${proj.technologies}` : "";
          const urlLine = proj.url ? `Link: ${proj.url}` : "";
          return [titleLine, techLine, urlLine, proj.description].filter(Boolean).join("\n");
        });
        sections.push({ title: titles[key] || "Projects", content: blocks.join("\n\n") });
      }
    } else if (key === "education") {
      const education = record.education?.length ? record.education : pd?.education || [];
      if (education.length > 0) {
        const blocks = education.map((edu) => {
          const degreePart = [edu.degree, edu.institution].filter(Boolean).join(" · ");
          const metaPart = [edu.year, edu.gpa ? `GPA/Score: ${edu.gpa}` : ""]
            .filter(Boolean)
            .join(" | ");
          return [[degreePart, metaPart].filter(Boolean).join(" — "), edu.details]
            .filter(Boolean)
            .join("\n");
        });
        sections.push({ title: titles[key] || "Education", content: blocks.join("\n\n") });
      }
    } else if (key === "certifications") {
      const certs = record.certifications?.length
        ? record.certifications
        : pd?.certifications || [];
      if (certs.length > 0) {
        const lines = certs.map((c) => [c.name, c.issuer, c.date].filter(Boolean).join(" · "));
        sections.push({
          title: titles[key] || "Certifications",
          content: lines.filter(Boolean).join("\n"),
        });
      }
    } else if (key === "achievements") {
      const achievements = record.achievements?.length
        ? record.achievements
        : pd?.achievements || [];
      if (achievements.length > 0) {
        sections.push({
          title: titles[key] || "Achievements & Awards",
          content: achievements
            .map((a) => (String(a).startsWith("•") ? String(a) : `• ${a}`))
            .join("\n"),
        });
      }
    } else if (key.startsWith("extra:")) {
      const idx = Number(key.slice(6));
      const sec = extraList[idx];
      if (sec && (sec.title || sec.content)) {
        sections.push({ title: sec.title || "Additional Section", content: sec.content || "" });
      }
    }
  }

  return sections;
}

function replaceTextInParsedRecord(
  record: ParsedResumeRecord,
  fromText: string,
  toText: string,
  targetSection?: string
): ParsedResumeRecord {
  const cleanFrom = fromText.trim();
  const cleanTo = toText.trim();
  if (!cleanTo) return record;

  const normalizeText = (val: string) =>
    val.replace(/^[•\-*]\s*/, "").replace(/\s+/g, " ").trim().toLowerCase();

  const replaceInString = (source: string): { next: string; changed: boolean } => {
    if (!source) return { next: source, changed: false };
    if (cleanFrom && source.includes(cleanFrom)) {
      return { next: source.replace(cleanFrom, cleanTo), changed: true };
    }
    if (cleanFrom) {
      const normFrom = normalizeText(cleanFrom);
      const lines = source.split(/\r?\n/);
      let lineMatched = false;
      const updatedLines = lines.map((line) => {
        if (!lineMatched && normFrom && normalizeText(line) === normFrom) {
          lineMatched = true;
          const hadBullet = /^[•\-*]\s*/.test(line.trim());
          if (hadBullet && !/^[•\-*]/.test(cleanTo)) {
            return `• ${cleanTo}`;
          }
          return cleanTo;
        }
        return line;
      });
      if (lineMatched) {
        return { next: updatedLines.join("\n"), changed: true };
      }
    }
    return { next: source, changed: false };
  };

  if (cleanFrom && cleanFrom === cleanTo) return record;

  let replaced = false;
  const pd = record.parsed_data ? { ...record.parsed_data } : {};

  // 1. Summary
  const summary = record.resume_summary || pd.summary || "";
  const summaryRes = replaceInString(summary);
  if (summaryRes.changed) {
    return {
      ...record,
      resume_summary: summaryRes.next,
      parsed_data: { ...pd, summary: summaryRes.next },
    };
  }

  // 2. Work Experience
  const workExp = (record.work_experience?.length ? record.work_experience : pd.work_experience || []).map(
    (w) => {
      if (!replaced && w.description) {
        const res = replaceInString(w.description);
        if (res.changed) {
          replaced = true;
          return { ...w, description: res.next };
        }
      }
      return w;
    }
  );
  if (replaced) {
    return {
      ...record,
      work_experience: workExp,
      parsed_data: { ...pd, work_experience: workExp },
    };
  }

  // 3. Projects
  const projects = (record.projects?.length ? record.projects : pd.projects || []).map((p) => {
    if (!replaced && p.description) {
      const res = replaceInString(p.description);
      if (res.changed) {
        replaced = true;
        return { ...p, description: res.next };
      }
    }
    return p;
  });
  if (replaced) {
    return {
      ...record,
      projects,
      parsed_data: { ...pd, projects },
    };
  }

  // 4. Skill Categories / Skills
  const skillCats = (pd.skill_categories || []).map((c) => {
    const joined = (c.items || []).join(", ");
    if (!replaced && cleanFrom && joined.includes(cleanFrom)) {
      replaced = true;
      const updatedJoined = joined.replace(cleanFrom, cleanTo);
      const nextItems = updatedJoined
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      return { ...c, items: nextItems };
    }
    return c;
  });
  if (replaced) {
    const mergedSkills = Array.from(new Set(skillCats.flatMap((c) => c.items || [])));
    return {
      ...record,
      skills: mergedSkills,
      parsed_data: { ...pd, skill_categories: skillCats, skills: mergedSkills },
    };
  }

  const skillsJoined = (record.skills || pd.skills || []).join(", ");
  if (cleanFrom && skillsJoined.includes(cleanFrom)) {
    const nextSkills = skillsJoined
      .replace(cleanFrom, cleanTo)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      ...record,
      skills: nextSkills,
      parsed_data: { ...pd, skills: nextSkills },
    };
  }

  // 5. Achievements & Awards
  const achievements = (record.achievements?.length ? record.achievements : pd.achievements || []).map(
    (ach) => {
      if (!replaced) {
        const res = replaceInString(String(ach || ""));
        if (res.changed) {
          replaced = true;
          return res.next;
        }
      }
      return ach;
    }
  );
  if (replaced) {
    return {
      ...record,
      achievements,
      parsed_data: { ...pd, achievements },
    };
  }

  // 6. Additional Sections (e.g. Resume Highlights, Key Highlights, Honors, etc.)
  const additionalSections = (pd.additional_sections || []).map((sec) => {
    if (!replaced && sec.content) {
      const res = replaceInString(sec.content);
      if (res.changed) {
        replaced = true;
        return { ...sec, content: res.next };
      }
    }
    return sec;
  });
  if (replaced) {
    return {
      ...record,
      parsed_data: { ...pd, additional_sections: additionalSections },
    };
  }

  // 7. Fallback Resume Sections
  const resumeSections = (record.resume_sections || []).map((sec) => {
    if (!replaced && !sec.isHeader && sec.content) {
      const res = replaceInString(sec.content);
      if (res.changed) {
        replaced = true;
        return { ...sec, content: res.next };
      }
    }
    return sec;
  });
  if (replaced) {
    return {
      ...record,
      resume_sections: resumeSections,
    };
  }

  // 8. Section-targeted fallback so applied highlights/suggestions always appear in preview
  const sectionLower = (targetSection || "").toLowerCase();
  const bulletedTo = cleanTo.startsWith("•") ? cleanTo : `• ${cleanTo}`;

  if (sectionLower.includes("highlight")) {
    const existingAddIdx = (pd.additional_sections || []).findIndex((sec) =>
      (sec.title || "").toLowerCase().includes("highlight")
    );
    if (existingAddIdx !== -1) {
      const nextAdd = (pd.additional_sections || []).map((sec, idx) =>
        idx === existingAddIdx
          ? {
              ...sec,
              content: sec.content?.includes(cleanTo)
                ? sec.content
                : `${sec.content || ""}\n${bulletedTo}`.trim(),
            }
          : sec
      );
      return { ...record, parsed_data: { ...pd, additional_sections: nextAdd } };
    }

    const existingSecIdx = (record.resume_sections || []).findIndex(
      (sec) => !sec.isHeader && (sec.title || "").toLowerCase().includes("highlight")
    );
    if (existingSecIdx !== -1) {
      const nextSecs = (record.resume_sections || []).map((sec, idx) =>
        idx === existingSecIdx
          ? {
              ...sec,
              content: sec.content?.includes(cleanTo)
                ? sec.content
                : `${sec.content || ""}\n${bulletedTo}`.trim(),
            }
          : sec
      );
      return { ...record, resume_sections: nextSecs };
    }

    const nextAdd = [
      ...(pd.additional_sections || []),
      { title: targetSection || "Resume Highlights", content: bulletedTo },
    ];
    return { ...record, parsed_data: { ...pd, additional_sections: nextAdd } };
  }

  if (sectionLower.includes("achievement") || sectionLower.includes("award")) {
    const cleanAch = cleanTo.replace(/^[•\-*]\s*/, "").trim();
    if (!achievements.some((a) => String(a).includes(cleanAch))) {
      const nextAch = [...achievements, cleanAch];
      return {
        ...record,
        achievements: nextAch,
        parsed_data: { ...pd, achievements: nextAch },
      };
    }
    return record;
  }

  if (sectionLower.includes("summary") || sectionLower.includes("profile")) {
    const nextSummary = summary
      ? summary.includes(cleanTo)
        ? summary
        : `${summary}\n${cleanTo}`
      : cleanTo;
    return {
      ...record,
      resume_summary: nextSummary,
      parsed_data: { ...pd, summary: nextSummary },
    };
  }

  if (sectionLower.includes("project") && projects.length > 0) {
    const nextProj = projects.map((p, idx) =>
      idx === 0
        ? {
            ...p,
            description: p.description?.includes(cleanTo)
              ? p.description
              : `${p.description || ""}\n${bulletedTo}`.trim(),
          }
        : p
    );
    return {
      ...record,
      projects: nextProj,
      parsed_data: { ...pd, projects: nextProj },
    };
  }

  if (workExp.length > 0) {
    const nextExp = workExp.map((w, idx) =>
      idx === 0
        ? {
          ...w,
          description: w.description?.includes(cleanTo)
            ? w.description
            : `${w.description || ""}\n${bulletedTo}`.trim(),
        }
        : w
    );
    return {
      ...record,
      work_experience: nextExp,
      parsed_data: { ...pd, work_experience: nextExp },
    };
  }

  return record;
}

function buildFallbackSuggestionsFromAnalysis(
  record: ParsedResumeRecord,
  analysisData: any
): Suggestion[] {
  const aiSuggestions: any[] = Array.isArray(analysisData?.suggestions)
    ? analysisData.suggestions
    : [];
  const workExp = record.work_experience?.length
    ? record.work_experience
    : record.parsed_data?.work_experience || [];
  const projects = record.projects?.length
    ? record.projects
    : record.parsed_data?.projects || [];

  const realLines: Array<{ section: string; text: string }> = [];
  for (const w of workExp) {
    for (const line of String(w?.description || "").split(/\r?\n/)) {
      const clean = line.trim();
      if (clean.length >= 15) realLines.push({ section: "Work Experience", text: clean });
    }
  }
  for (const p of projects) {
    for (const line of String(p?.description || "").split(/\r?\n/)) {
      const clean = line.trim();
      if (clean.length >= 15) realLines.push({ section: "Projects", text: clean });
    }
  }

  const out: Suggestion[] = [];
  aiSuggestions.slice(0, 5).forEach((ai, idx) => {
    const target = realLines[idx];
    if (ai?.text && target) {
      out.push({
        id: idx + 1,
        section: target.section,
        type: ai.category || "Impact",
        status: "pending",
        original: target.text,
        suggested: target.text.startsWith("• ") && !String(ai.text).startsWith("• ")
          ? `• ${String(ai.text).replace(/^[•\-*]\s*/, "")}`
          : String(ai.text),
        impact: ai.impact || "high",
      });
    }
  });
  return out;
}

export function getSectionMeta(title: string, isHeader?: boolean) {
  if (isHeader) {
    return { label: "Personal Information & Header", icon: "👤", color: "#67e8f9" };
  }
  const t = (title || "").toLowerCase();
  if (t.includes("summary") || t.includes("profile") || t.includes("objective") || t.includes("about")) {
    return { label: "Professional Summary", icon: "🎯", color: "#a78bfa" };
  }
  if (t.includes("experience") || t.includes("employment") || t.includes("work") || t.includes("career")) {
    return { label: "Work Experience", icon: "💼", color: "#60a5fa" };
  }
  if (t.includes("project")) {
    return { label: "Projects & Portfolios", icon: "🚀", color: "#34d399" };
  }
  if (t.includes("skill") || t.includes("technolog") || t.includes("competenc") || t.includes("tool")) {
    return { label: "Technical Skills", icon: "⚡", color: "#f472b6" };
  }
  if (t.includes("education") || t.includes("academic") || t.includes("degree") || t.includes("university")) {
    return { label: "Education & Academics", icon: "🎓", color: "#fbbf24" };
  }
  if (t.includes("certif") || t.includes("license") || t.includes("course") || t.includes("award")) {
    return { label: "Certifications & Credentials", icon: "🏆", color: "#c084fc" };
  }
  return { label: "Resume Section", icon: "📄", color: "#94a3b8" };
}

interface IsolatedResumeToolbarHeaderProps {
  previewRef: RefObject<TemplateResumePreviewHandle | null>;
  mode: PreviewEditorMode;
  sections: ResumeSectionItem[];
  onModeChange: (mode: PreviewEditorMode) => void;
  onExportPdf: () => void | Promise<void>;
  onAiCommand: () => void;
  registerSnapshotSetter: (
    setter: ((next: ResumePreviewToolbarSnapshot | null) => void) | null
  ) => void;
}

const IsolatedResumeToolbarHeader = memo(function IsolatedResumeToolbarHeader({
  previewRef,
  mode,
  sections,
  onModeChange,
  onExportPdf,
  onAiCommand,
  registerSnapshotSetter,
}: IsolatedResumeToolbarHeaderProps) {
  const [snapshot, setSnapshot] = useState<ResumePreviewToolbarSnapshot | null>(null);

  useEffect(() => {
    registerSnapshotSetter(setSnapshot);
    return () => {
      registerSnapshotSetter(null);
    };
  }, [registerSnapshotSetter]);

  return (
    <ResumePlateToolbarHeader
      previewRef={previewRef}
      snapshot={snapshot}
      mode={mode}
      sections={sections}
      onModeChange={onModeChange}
      onExportPdf={onExportPdf}
      onAiCommand={onAiCommand}
    />
  );
});

export default function ResumeEditor({
  onNavigate,
  hasActiveSubscription = false,
  onOpenUpgradeModal,
}: ResumeEditorProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [editorSections, setEditorSections] = useState<ResumeSectionItem[]>([]);
  const [parsedResumeRecord, setParsedResumeRecord] = useState<ParsedResumeRecord | null>(null);
  const [baseParsedResume, setBaseParsedResume] = useState<ParsedResumeRecord | null>(null);
  const [sectionOrder, setSectionOrder] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [version, setVersion] = useState(1);
  const [saved, setSaved] = useState(false);
  const [exportFormat, setExportFormat] = useState<"pdf" | "docx" | "txt">("pdf");
  const [resumeFileName, setResumeFileName] = useState("My_Resume.pdf");
  const [candidateName, setCandidateName] = useState("Candidate");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Template Gallery & MongoDB-backed template state (no localStorage for template persistence)
  const [activeResumeId, setActiveResumeId] = useState<string>("");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(DEFAULT_TEMPLATE_ID);
  const [previewingTemplateId, setPreviewingTemplateId] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<"editor" | "gallery">("editor");
  const [savingTemplateId, setSavingTemplateId] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [dbSaveState, setDbSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const activeResumeIdRef = useRef<string>("");
  const latestRecordToSaveRef = useRef<ParsedResumeRecord | null>(null);
  const hasUnsavedChangesRef = useRef<boolean>(false);
  const lastToastErrorRef = useRef<string>("");
  const resumeSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeTemplateDocRef = useRef<ResumeDocument | null>(null);
  const resumePreviewRef = useRef<TemplateResumePreviewHandle | null>(null);
  const suggestionsContainerRef = useRef<HTMLDivElement | null>(null);
  const toolbarSnapshotSetterRef = useRef<
    ((next: ResumePreviewToolbarSnapshot | null) => void) | null
  >(null);
  const registerToolbarSnapshotSetter = useCallback(
    (setter: ((next: ResumePreviewToolbarSnapshot | null) => void) | null) => {
      toolbarSnapshotSetterRef.current = setter;
    },
    []
  );
  const handleToolbarStateChange = useCallback(
    (next: ResumePreviewToolbarSnapshot | null) => {
      toolbarSnapshotSetterRef.current?.(next);
    },
    []
  );
  const [previewEditorMode, setPreviewEditorMode] =
    useState<PreviewEditorMode>("editing");

  useEffect(() => {
    activeResumeIdRef.current = activeResumeId;
  }, [activeResumeId]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [dropdownOpen]);
  const [subInfo, setSubInfo] = useState<UserSubscriptionInfo | null>(null);
  const [applyingId, setApplyingId] = useState<number | null>(null);
  const [lastAppliedText, setLastAppliedText] = useState<string | null>(null);
  const [hasSubscription, setHasSubscription] = useState(() => {
    if (Boolean(hasActiveSubscription)) return true;
    if (typeof window !== "undefined") {
      try {
        const u = JSON.parse(localStorage.getItem("user") || "{}");
        const isPaid = Boolean(
          u?.hasActiveSubscription === true ||
          u?.isSubscribed === true ||
          (typeof u?.plan === "string" &&
            u.plan.trim() !== "" &&
            u.plan.toLowerCase() !== "none" &&
            u.plan.toLowerCase() !== "free" &&
            (!u.planExpiry || new Date(u.planExpiry) > new Date()))
        );
        if (isPaid) return true;
      } catch { }
    }
    return false;
  });

  useEffect(() => {
    const handleSubUpdated = () => {
      fetchMySubscriptionApi().then((data) => {
        if (data) {
          setSubInfo(data);
          setHasSubscription(Boolean(data.hasActiveSubscription && !data.isExpired));
        }
      });
    };
    handleSubUpdated();
    window.addEventListener("subscription-updated", handleSubUpdated);
    window.addEventListener("subscription-usage-updated", handleSubUpdated);
    return () => {
      window.removeEventListener("subscription-updated", handleSubUpdated);
      window.removeEventListener("subscription-usage-updated", handleSubUpdated);
    };
  }, []);

  const handleNav = (s: Screen) => {
    if (onNavigate) {
      onNavigate(s);
    } else {
      const route = s === "job-resume" ? "/resume" : `/${s}`;
      router.push(route);
    }
  };

  const getUserId = () => {
    try {
      const userRaw = typeof window !== "undefined" ? localStorage.getItem("user") : null;
      if (userRaw) {
        const u = JSON.parse(userRaw);
        return String(u?.id || u?._id || "");
      }
    } catch { }
    return "";
  };

  const persistFinalResumeSnapshot = (
    sectionsToSave: ResumeSectionItem[],
    userIdOverride?: string
  ) => {
    try {
      const userId = userIdOverride ?? getUserId();
      const fullText = sectionsToSave
        .map((sec) => `${sec.title.toUpperCase()}\n${sec.content}`)
        .join("\n\n");
      const now = String(Date.now());
      if (userId) {
        localStorage.setItem(`jobprep_final_resume_sections_${userId}`, JSON.stringify(sectionsToSave));
        localStorage.setItem(`jobprep_final_resume_text_${userId}`, fullText);
        localStorage.setItem(`jobprep_final_resume_updated_at_${userId}`, now);
      }
      localStorage.setItem("jobprep_final_resume_sections", JSON.stringify(sectionsToSave));
      localStorage.setItem("jobprep_final_resume_text", fullText);
      localStorage.setItem("jobprep_final_resume_updated_at", now);
    } catch (e) {
      console.warn("Failed to persist final resume snapshot:", e);
    }
  };

  const persistEditorStructuredState = (
    nextRecord: ParsedResumeRecord,
    nextOrder: string[],
    nextBaseRecord?: ParsedResumeRecord
  ) => {
    try {
      const userId = getUserId();
      if (userId) {
        localStorage.setItem(
          `jobprep_editor_parsed_resume_${userId}`,
          JSON.stringify(nextBaseRecord || nextRecord)
        );
        localStorage.setItem(`jobprep_editor_section_order_${userId}`, JSON.stringify(nextOrder));
      }
      localStorage.setItem(
        "jobprep_editor_parsed_resume",
        JSON.stringify(nextBaseRecord || nextRecord)
      );
      localStorage.setItem("jobprep_editor_section_order", JSON.stringify(nextOrder));
      const latestSections = buildOrderedSectionsFromRecord(nextRecord, nextOrder);
      persistFinalResumeSnapshot(latestSections, userId);
    } catch (e) {
      console.warn("Failed to persist structured resume editor state:", e);
    }
  };

  // Load real resume sections and analysis from previous steps
  useEffect(() => {
    let cancelled = false;

    async function loadRealResume() {
      try {
        const userId = getUserId();

        // 1. Fetch saved analysis from backend as the primary single source of truth
        let activeData: any = null;
        try {
          const result = await fetchLatestAiAnalysisApi();
          if (result?.data) {
            activeData = result.data;
          }
        } catch (e) {
          console.warn("Backend /ai-analysis/latest fetch skipped:", e);
        }

        // 1b. If no AI analysis or no jobResumeId yet, resolve directly from MongoDB /resume
        let dbResumeDoc: any = null;
        try {
          if (activeData?.jobResumeId) {
            const jrRes = await api.get(`/resume/${activeData.jobResumeId}`);
            if (jrRes?.data?.success && jrRes.data?.data) {
              dbResumeDoc = jrRes.data.data;
              activeData = {
                ...activeData,
                parsedResume: dbResumeDoc,
                resumeSections:
                  Array.isArray(dbResumeDoc.resume_sections) && dbResumeDoc.resume_sections.length > 0
                    ? dbResumeDoc.resume_sections
                    : activeData.resumeSections,
                selectedTemplateId: dbResumeDoc.selected_template_id || activeData.selectedTemplateId,
                resumeFileName: dbResumeDoc.file_name || activeData.resumeFileName,
              };
            }
          } else {
            const list = await fetchUserResumesApi();
            if (list.length > 0) {
              dbResumeDoc = list[0];
              if (!activeData) {
                activeData = {
                  id: dbResumeDoc._id,
                  jobResumeId: dbResumeDoc._id,
                  selectedTemplateId: dbResumeDoc.selected_template_id || "",
                  parsedResume: dbResumeDoc,
                  resumeSections: dbResumeDoc.resume_sections || [],
                  resumeFileName: dbResumeDoc.file_name || `${dbResumeDoc.resume_title || "Resume"}.pdf`,
                };
              }
            }
          }
        } catch (e) {
          console.warn("Backend /resume fetch skipped:", e);
        }

        // 2. Fall back to local storage if backend call is empty or offline
        if (!activeData || !activeData.resumeSections || activeData.resumeSections.length === 0) {
          const userStored =
            (userId ? localStorage.getItem(`jobprep_latest_analysis_${userId}`) : null) ||
            (typeof window !== "undefined" ? localStorage.getItem("jobprep_latest_analysis") : null);
          if (userStored) {
            try {
              activeData = JSON.parse(userStored);
            } catch { }
          }
        }

        const aiSections: ResumeSectionItem[] =
          activeData?.resumeSections && Array.isArray(activeData.resumeSections) && activeData.resumeSections.length > 0
            ? activeData.resumeSections.map((s: any) => ({
              title: s.title || "Section",
              isHeader: Boolean(s.isHeader),
              content: s.content || "",
            }))
            : [];

        if (aiSections.length > 0 || activeData?.parsedResume) {
          const analysisId = activeData?.id || activeData?._id || activeData?.createdAt || "latest";
          const savedFinalAnalysisId = userId
            ? localStorage.getItem(`jobprep_final_analysis_id_${userId}`)
            : localStorage.getItem("jobprep_final_analysis_id");
          const savedStep2AnalysisId = userId
            ? localStorage.getItem(`jobprep_applied_analysis_id_${userId}`)
            : localStorage.getItem("jobprep_applied_analysis_id");
          const step2UpdatedAt = Number(
            (userId ? localStorage.getItem(`jobprep_step2_updated_at_${userId}`) : null) ||
              localStorage.getItem("jobprep_step2_updated_at") ||
              "0"
          );
          const editorSyncedStep2At = Number(
            (userId ? localStorage.getItem(`jobprep_editor_synced_step2_at_${userId}`) : null) ||
              localStorage.getItem("jobprep_editor_synced_step2_at") ||
              "0"
          );
          const hasNewStep2Edits =
            savedFinalAnalysisId === analysisId &&
            savedStep2AnalysisId === analysisId &&
            step2UpdatedAt > editorSyncedStep2At;

          let baseRecord: ParsedResumeRecord | null = null;
          let savedOrder: string[] = [];
          let cachedTailoredSuggestions: Suggestion[] | null = null;

          if (savedFinalAnalysisId === analysisId && !hasNewStep2Edits) {
            try {
              const rawEditorParsed =
                (userId ? localStorage.getItem(`jobprep_editor_parsed_resume_${userId}`) : null) ||
                localStorage.getItem("jobprep_editor_parsed_resume");
              if (rawEditorParsed) {
                const parsed = JSON.parse(rawEditorParsed);
                if (parsed && typeof parsed === "object") baseRecord = parsed;
              }
            } catch { }

            try {
              const rawOrder =
                (userId ? localStorage.getItem(`jobprep_editor_section_order_${userId}`) : null) ||
                localStorage.getItem("jobprep_editor_section_order");
              if (rawOrder) {
                const parsedOrder = JSON.parse(rawOrder);
                if (Array.isArray(parsedOrder)) savedOrder = parsedOrder;
              }
            } catch { }

            try {
              const rawTailored =
                (userId ? localStorage.getItem(`jobprep_editor_tailored_suggestions_${userId}`) : null) ||
                localStorage.getItem("jobprep_editor_tailored_suggestions");
              if (rawTailored) {
                const parsed = JSON.parse(rawTailored);
                if (Array.isArray(parsed) && parsed.length > 0) {
                  cachedTailoredSuggestions = parsed;
                }
              }
            } catch { }
          } else {
            // New AI analysis OR newer Step 2 edits detected: refresh Step 3 base resume from Step 2 / DB
            if (userId) {
              localStorage.setItem(`jobprep_final_analysis_id_${userId}`, analysisId);
              localStorage.setItem(`jobprep_editor_synced_step2_at_${userId}`, String(step2UpdatedAt || Date.now()));
              localStorage.removeItem(`jobprep_editor_parsed_resume_${userId}`);
              localStorage.removeItem(`jobprep_editor_tailored_suggestions_${userId}`);
              if (savedFinalAnalysisId !== analysisId) {
                localStorage.removeItem(`jobprep_editor_section_order_${userId}`);
                localStorage.removeItem(`jobprep_editor_suggestion_statuses_${userId}`);
              }
            }
            localStorage.setItem("jobprep_final_analysis_id", analysisId);
            localStorage.setItem("jobprep_editor_synced_step2_at", String(step2UpdatedAt || Date.now()));
            localStorage.removeItem("jobprep_editor_parsed_resume");
            localStorage.removeItem("jobprep_editor_tailored_suggestions");
            if (savedFinalAnalysisId !== analysisId) {
              localStorage.removeItem("jobprep_editor_section_order");
              localStorage.removeItem("jobprep_editor_suggestion_statuses");
            } else {
              try {
                const rawOrder =
                  (userId ? localStorage.getItem(`jobprep_editor_section_order_${userId}`) : null) ||
                  localStorage.getItem("jobprep_editor_section_order");
                if (rawOrder) {
                  const parsedOrder = JSON.parse(rawOrder);
                  if (Array.isArray(parsedOrder)) savedOrder = parsedOrder;
                }
              } catch { }
            }

            // Carry over any Step 2 applied suggestions/edits if they belong to this exact analysis
            if (savedStep2AnalysisId === analysisId) {
              try {
                const rawStep2Parsed =
                  (userId ? localStorage.getItem(`jobprep_analysis_preview_parsed_resume_${userId}`) : null) ||
                  localStorage.getItem("jobprep_analysis_preview_parsed_resume");
                if (rawStep2Parsed) {
                  const parsed = JSON.parse(rawStep2Parsed);
                  if (parsed && typeof parsed === "object") baseRecord = parsed;
                }
              } catch { }
            }
          }

          if (!baseRecord) {
            baseRecord = normalizeParsedResumeForEditor(activeData, aiSections, userId);
          }

          if (
            savedOrder.length === 0 &&
            Array.isArray(dbResumeDoc?.parsed_data?.section_order) &&
            dbResumeDoc.parsed_data.section_order.length > 0
          ) {
            savedOrder = dbResumeDoc.parsed_data.section_order;
          }

          const effectiveOrder = getVisibleSectionKeys(baseRecord, savedOrder);

          // Restore saved suggestion statuses from localStorage
          let savedStatusesMap: Record<string, { status: Status; customSuggested?: string }> = {};
          if (savedFinalAnalysisId === analysisId) {
            try {
              const rawStatuses =
                (userId ? localStorage.getItem(`jobprep_editor_suggestion_statuses_${userId}`) : null) ||
                localStorage.getItem("jobprep_editor_suggestion_statuses");
              if (rawStatuses) {
                savedStatusesMap = JSON.parse(rawStatuses);
              }
            } catch { }
          }

          const restoreStatuses = (list: Suggestion[]): Suggestion[] =>
            list.map((s) => {
              const contentKey = `${s.section}:::${s.original.trim()}`;
              const idKey = `id_${s.id}`;
              const saved = savedStatusesMap[contentKey] || savedStatusesMap[idKey];
              if (saved) {
                return {
                  ...s,
                  status: saved.status,
                  suggested: saved.customSuggested || s.suggested,
                };
              }
              return s;
            });

          let initialLiveRecord = baseRecord;
          if (cachedTailoredSuggestions) {
            const restored = restoreStatuses(cachedTailoredSuggestions);
            for (const s of restored) {
              if (s.status === "accepted") {
                initialLiveRecord = replaceTextInParsedRecord(
                  initialLiveRecord,
                  s.original,
                  s.suggested,
                  s.section
                );
              }
            }
            if (!cancelled) {
              setSuggestions(restored);
            }
          }

          const orderedSections = buildOrderedSectionsFromRecord(initialLiveRecord, effectiveOrder);
          const cName =
            initialLiveRecord.candidate_name ||
            initialLiveRecord.personal_details?.full_name ||
            activeData?.parsedResume?.candidateName ||
            "Candidate";
          const rName =
            activeData?.resumeFileName ||
            initialLiveRecord.file_name ||
            (userId ? localStorage.getItem(`jobprep_uploaded_resume_name_${userId}`) : null) ||
            localStorage.getItem("jobprep_uploaded_resume_name") ||
            `${cName.replace(/\s+/g, "_")}_Resume.pdf`;

          const resolvedResumeId = String(
            dbResumeDoc?._id ||
              activeData?.jobResumeId ||
              initialLiveRecord._id ||
              ""
          );
          const resolvedTemplateId = String(
            dbResumeDoc?.selected_template_id ||
              activeData?.selectedTemplateId ||
              activeData?.parsedResume?.selected_template_id ||
              DEFAULT_TEMPLATE_ID
          );

          if (!cancelled) {
            setActiveResumeId(resolvedResumeId);
            setSelectedTemplateId(resolvedTemplateId);
            setPreviewMode("editor");
            setBaseParsedResume(baseRecord);
            setParsedResumeRecord(initialLiveRecord);
            setSectionOrder(effectiveOrder);
            setEditorSections(orderedSections);
            setCandidateName(cName);
            setResumeFileName(rName);
            setLoading(false);
          }

          // Fetch real ATS-tailored suggestions for the current right-side resume if not yet cached
          if (!cachedTailoredSuggestions) {
            if (!cancelled) setSuggestionsLoading(true);
            try {
              const savedJd =
                activeData?.jobDescription ||
                (userId ? localStorage.getItem(`jobprep_jd_${userId}`) : null) ||
                localStorage.getItem("jobprep_jd") ||
                "";

              const sugRes = await api.post("/ai-analysis/editor-suggestions", {
                parsedResume: baseRecord,
                sections: orderedSections,
                jobDescription: savedJd,
                missingKeywords: activeData?.keywords?.missing || [],
                matchedKeywords: activeData?.keywords?.matched || [],
                gaps: activeData?.gaps || [],
              });

              const apiItems: any[] = Array.isArray(sugRes?.data?.data) ? sugRes.data.data : [];
              const tailored: Suggestion[] =
                apiItems.length > 0
                  ? apiItems.map((item, idx) => ({
                    id: typeof item.id === "number" ? item.id : idx + 1,
                    section: String(item.section || "Resume"),
                    type: String(item.type || "Alignment"),
                    status: "pending" as Status,
                    original: String(item.original || ""),
                    suggested: String(item.suggested || ""),
                    impact: (["high", "medium", "low"].includes(String(item.impact).toLowerCase())
                      ? String(item.impact).toLowerCase()
                      : "medium") as "high" | "medium" | "low",
                  }))
                  : buildFallbackSuggestionsFromAnalysis(baseRecord, activeData);

              if (!cancelled) {
                try {
                  if (userId) {
                    localStorage.setItem(
                      `jobprep_editor_tailored_suggestions_${userId}`,
                      JSON.stringify(tailored)
                    );
                  }
                  localStorage.setItem(
                    "jobprep_editor_tailored_suggestions",
                    JSON.stringify(tailored)
                  );
                } catch { }
                setSuggestions(restoreStatuses(tailored));
              }
            } catch (sugErr) {
              console.warn("Could not fetch real-time ATS editor suggestions:", sugErr);
              if (!cancelled) {
                setSuggestions(
                  restoreStatuses(buildFallbackSuggestionsFromAnalysis(baseRecord, activeData))
                );
              }
            } finally {
              if (!cancelled) setSuggestionsLoading(false);
            }
          }
        } else {
          if (!cancelled) {
            setBaseParsedResume(null);
            setParsedResumeRecord(null);
            setEditorSections([]);
            setSuggestions([]);
          }
        }
      } catch (err) {
        console.error("Failed to load real resume data for editor:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadRealResume();
    return () => {
      cancelled = true;
    };
  }, []);

  const editorSectionsSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestEditorSectionsRef = useRef<ResumeSectionItem[]>(editorSections);
  latestEditorSectionsRef.current = editorSections;

  // Debounced sync of final edited resume to localStorage to avoid blocking typing
  useEffect(() => {
    if (!editorSections || editorSections.length === 0) return;
    if (editorSectionsSyncTimerRef.current) {
      clearTimeout(editorSectionsSyncTimerRef.current);
    }
    editorSectionsSyncTimerRef.current = setTimeout(() => {
      try {
        const userId = getUserId();
        const fullText = editorSections
          .map((sec) => `${sec.title.toUpperCase()}\n${sec.content}`)
          .join("\n\n");

        const now = String(Date.now());
        if (userId) {
          localStorage.setItem(`jobprep_final_resume_sections_${userId}`, JSON.stringify(editorSections));
          localStorage.setItem(`jobprep_final_resume_text_${userId}`, fullText);
          localStorage.setItem(`jobprep_final_resume_updated_at_${userId}`, now);
        }
        localStorage.setItem("jobprep_final_resume_sections", JSON.stringify(editorSections));
        localStorage.setItem("jobprep_final_resume_text", fullText);
        localStorage.setItem("jobprep_final_resume_updated_at", now);
      } catch (e) {
        console.warn("Could not sync final resume to localStorage:", e);
      }
    }, 350);

    return () => {
      if (editorSectionsSyncTimerRef.current) {
        clearTimeout(editorSectionsSyncTimerRef.current);
        editorSectionsSyncTimerRef.current = null;
      }
    };
  }, [editorSections]);

  const persistSuggestionStatuses = (updatedSuggestions: Suggestion[]) => {
    try {
      const userId = getUserId();
      const mapToSave: Record<string, { status: Status; customSuggested?: string }> = {};
      updatedSuggestions.forEach((s) => {
        const contentKey = `${s.section}:::${s.original.trim()}`;
        const idKey = `id_${s.id}`;
        const data = { status: s.status, customSuggested: s.suggested };
        mapToSave[contentKey] = data;
        mapToSave[idKey] = data;
      });

      if (userId) {
        localStorage.setItem(`jobprep_editor_suggestion_statuses_${userId}`, JSON.stringify(mapToSave));
      }
      localStorage.setItem("jobprep_editor_suggestion_statuses", JSON.stringify(mapToSave));
    } catch (e) {
      console.warn("Failed to persist suggestion statuses:", e);
    }
  };

  const applySuggestionsToParsedResume = (currentSuggestions: Suggestion[]) => {
    const sourceRecord = baseParsedResume || parsedResumeRecord;
    if (!sourceRecord) return;

    let nextRecord = sourceRecord;
    for (const s of currentSuggestions) {
      if (s.status === "accepted") {
        nextRecord = replaceTextInParsedRecord(nextRecord, s.original, s.suggested, s.section);
      }
    }

    latestRecordToSaveRef.current = nextRecord;
    setParsedResumeRecord(nextRecord);
    const ordered = buildOrderedSectionsFromRecord(nextRecord, sectionOrder);
    setEditorSections(ordered);
    syncStructuredResumeToMongo(nextRecord);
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

  const saveResumeToMongoNow = async (
    record: ParsedResumeRecord,
    showSuccessToast = false
  ): Promise<boolean> => {
    latestRecordToSaveRef.current = record;
    const validation = validateParsedResumeRecord(record);
    if (!validation.isValid) {
      setDbSaveState("error");
      toast.error(validation.errors[0].message);
      return false;
    }

    const targetResumeId = activeResumeIdRef.current || activeResumeId || String(record._id || "");
    if (!targetResumeId) {
      return true;
    }

    if (resumeSyncTimerRef.current) {
      clearTimeout(resumeSyncTimerRef.current);
      resumeSyncTimerRef.current = null;
    }

    setDbSaveState("saving");
    try {
      const res = await api.put(`/resume/${targetResumeId}`, {
        candidate_name: record.candidate_name ?? record.personal_details?.full_name ?? "",
        job_title: record.job_title ?? record.parsed_data?.job_title ?? "",
        contact_info: record.contact_info ?? record.parsed_data?.contact_info ?? "",
        personal_details: record.personal_details ?? record.parsed_data?.personal_details,
        resume_summary: record.resume_summary ?? record.parsed_data?.summary ?? "",
        skills: record.skills ?? record.parsed_data?.skills ?? [],
        work_experience: record.work_experience ?? record.parsed_data?.work_experience ?? [],
        projects: record.projects ?? record.parsed_data?.projects ?? [],
        education: record.education ?? record.parsed_data?.education ?? [],
        certifications: record.certifications ?? record.parsed_data?.certifications ?? [],
        achievements: record.achievements ?? record.parsed_data?.achievements ?? [],
        parsed_data: record.parsed_data,
      });
      if (res.data?.success) {
        if (latestRecordToSaveRef.current === record) {
          hasUnsavedChangesRef.current = false;
        }
        setDbSaveState("saved");
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("jobprep_resumes_updated"));
        }
        if (showSuccessToast) {
          toast.success("Resume changes saved to database!");
        }
        return true;
      }
      setDbSaveState("error");
      toast.error(res.data?.message || "Failed to save resume to database.");
      return false;
    } catch (err: any) {
      const msg =
        err?.response?.data?.message || "Could not save resume updates to database.";
      setDbSaveState("error");
      toast.error(msg);
      return false;
    }
  };

  const syncStructuredResumeToMongo = (record: ParsedResumeRecord) => {
    latestRecordToSaveRef.current = record;
    hasUnsavedChangesRef.current = true;

    const validation = validateParsedResumeRecord(record);
    if (!validation.isValid) {
      if (resumeSyncTimerRef.current) {
        clearTimeout(resumeSyncTimerRef.current);
        resumeSyncTimerRef.current = null;
      }
      setDbSaveState("error");
      showValidationToast(
        validation.errors[0]?.message || "Please fix invalid resume fields."
      );
      return;
    }

    const targetResumeId = activeResumeIdRef.current || activeResumeId || String(record._id || "");
    if (!targetResumeId) return;

    if (resumeSyncTimerRef.current) clearTimeout(resumeSyncTimerRef.current);
    setDbSaveState("saving");
    resumeSyncTimerRef.current = setTimeout(() => {
      void saveResumeToMongoNow(record, false);
    }, 500);
  };

  useEffect(() => {
    return () => {
      if (resumeSyncTimerRef.current) {
        clearTimeout(resumeSyncTimerRef.current);
        resumeSyncTimerRef.current = null;
      }
      if (hasUnsavedChangesRef.current && latestRecordToSaveRef.current) {
        void saveResumeToMongoNow(latestRecordToSaveRef.current, false);
      }
    };
  }, []);

  const handleSelectTemplate = async (templateId: string) => {
    const nextTemplateId = templateId || DEFAULT_TEMPLATE_ID;
    setPreviewingTemplateId(null);
    setSelectedTemplateId(nextTemplateId);
    setPreviewMode("editor");
    if (parsedResumeRecord) {
      setParsedResumeRecord({ ...parsedResumeRecord, selected_template_id: nextTemplateId });
    }
    if (!activeResumeId) {
      toast.success(`Template "${getTemplate(nextTemplateId).name}" selected.`);
      return;
    }

    setSavingTemplateId(nextTemplateId);
    try {
      await api.put(`/resume/${activeResumeId}`, {
        selected_template_id: nextTemplateId,
      });
      toast.success(`Template "${getTemplate(nextTemplateId).name}" saved to your resume!`);
    } catch (err) {
      console.error("Failed to persist selected template to MongoDB:", err);
      toast.error("Template applied locally, but failed to save to server.");
    } finally {
      setSavingTemplateId(null);
    }
  };

  const handleExportTemplatePdf = async (templateId: string) => {
    if (!parsedResumeRecord || exportingPdf) return;
    setExportingPdf(true);
    try {
      const cleanBaseName = candidateName.replace(/[^a-zA-Z0-9_-]/g, "_").replace(/_+/g, "_");
      const fileName = `${cleanBaseName || "Resume"}_v${version + 1}`;
      const activeDoc = activeTemplateDocRef.current;
      const cvaDoc =
        activeDoc && activeDoc.metadata?.template === templateId
          ? activeDoc
          : mapParsedResumeToCVAurumDocument(
              parsedResumeRecord,
              templateId,
              sectionOrder
            );
      const [{ exportTemplatePdf }] = await Promise.all([
        import("@/features/resume-templates/pdfExport"),
      ]);
      const result = await exportTemplatePdf(cvaDoc, fileName);
      setVersion((v) => v + 1);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      toast.success(
        `Exported ${result.fileName} (${result.pages} A4 ${result.pages === 1 ? "page" : "pages"})!`
      );
    } catch (err: any) {
      console.error("Template PDF export failed:", err);
      toast.error(err?.message || "Failed to generate PDF for the selected template.");
    } finally {
      setExportingPdf(false);
    }
  };

  const optUsage = subInfo?.usage?.resumeOptimizations;
  const isOptDisabled = Boolean(
    subInfo &&
    (subInfo.isExpired ||
      subInfo.featurePermissions?.resumeOptimization === false ||
      optUsage?.isDisabled)
  );
  const isOptLimitReached = Boolean(optUsage?.limitReached || isOptDisabled);
  const currentPlanName = subInfo?.plan?.name || (hasSubscription ? "Active Plan" : "Free");

  const updateStatus = async (id: number, status: Status) => {
    if (status === "accepted") {
      if (isOptLimitReached) {
        openUpgradeModal(
          subInfo?.isExpired
            ? "Your subscription has expired. Upgrade your plan to continue."
            : isOptDisabled
              ? "Resume Editor optimization is not enabled on your current plan. Upgrade your plan to unlock access."
              : `Your Resume Editor optimization limit (${optUsage?.limit ?? 0}) has been reached. Upgrade your plan to continue.`
        );
        return;
      }

      setApplyingId(id);
      try {
        const targetS = suggestions.find((s) => s.id === id);
        const res = await consumeFeatureLimitApi("resume_optimization", {
          suggestionId: id,
          section: targetS?.section,
          type: targetS?.type,
        });
        if (res.data) {
          setSubInfo(res.data);
        }
        if (!res.allowed) {
          openUpgradeModal(
            res.message || "Your Resume Editor limit has been reached. Upgrade your plan to continue."
          );
          return;
        }
      } finally {
        setApplyingId(null);
      }
    }

    const updated = suggestions.map((s) => (s.id === id ? { ...s, status } : s));
    setSuggestions(updated);
    applySuggestionsToParsedResume(updated);
    persistSuggestionStatuses(updated);
    if (status === "accepted") {
      const acceptedItem = updated.find((s) => s.id === id);
      setLastAppliedText(acceptedItem?.suggested || null);
      toast.success("Suggestion applied to your resume!");
    } else if (status === "rejected") {
      setLastAppliedText(null);
      toast.info("Suggestion dismissed.");
    } else {
      setLastAppliedText(null);
    }
  };

  const startEdit = (s: Suggestion) => {
    if (isOptLimitReached) {
      openUpgradeModal("Your Resume Editor optimization limit has been reached. Upgrade your plan to continue.");
      return;
    }
    setEditing(s.id);
    setEditText(s.suggested);
  };

  const saveEdit = async (id: number) => {
    if (!editText.trim() || editText.trim().length < 5) {
      toast.error("Suggestion text must be at least 5 characters before applying.");
      return;
    }
    if (isOptLimitReached) {
      openUpgradeModal("Your Resume Editor optimization limit has been reached. Upgrade your plan to continue.");
      return;
    }

    setApplyingId(id);
    try {
      const targetS = suggestions.find((s) => s.id === id);
      const res = await consumeFeatureLimitApi("resume_optimization", {
        suggestionId: id,
        section: targetS?.section,
        type: "manual_edit_apply",
      });
      if (res.data) {
        setSubInfo(res.data);
      }
      if (!res.allowed) {
        openUpgradeModal(
          res.message || "Your Resume Editor limit has been reached. Upgrade your plan to continue."
        );
        return;
      }
    } finally {
      setApplyingId(null);
    }

    const updated = suggestions.map((s) =>
      s.id === id ? { ...s, suggested: editText, status: "accepted" as Status } : s
    );
    setSuggestions(updated);
    applySuggestionsToParsedResume(updated);
    persistSuggestionStatuses(updated);
    setLastAppliedText(editText);
    setEditing(null);
    toast.success("Edited suggestion applied to your resume!");
  };

  const parsedResumeRecordRef = useRef<ParsedResumeRecord | null>(parsedResumeRecord);
  parsedResumeRecordRef.current = parsedResumeRecord;
  const baseParsedResumeRef = useRef<ParsedResumeRecord | null>(baseParsedResume);
  baseParsedResumeRef.current = baseParsedResume;
  const sectionOrderRef = useRef<string[]>(sectionOrder);
  sectionOrderRef.current = sectionOrder;

  const handleStructuredResumeChange = useCallback((updated: ParsedResumeRecord) => {
    setParsedResumeRecord(updated);
    setBaseParsedResume(updated);
    if (updated.candidate_name) {
      setCandidateName(updated.candidate_name);
    }
    const nextOrder = getVisibleSectionKeys(updated, sectionOrderRef.current);
    setSectionOrder(nextOrder);
    setEditorSections(buildOrderedSectionsFromRecord(updated, nextOrder));

    const validation = validateParsedResumeRecord(updated);
    if (!validation.isValid) {
      if (resumeSyncTimerRef.current) {
        clearTimeout(resumeSyncTimerRef.current);
        resumeSyncTimerRef.current = null;
      }
      setDbSaveState("error");
      showValidationToast(
        validation.errors[0]?.message || "Please fix invalid resume fields."
      );
      return;
    }

    persistEditorStructuredState(updated, nextOrder, updated);
    syncStructuredResumeToMongo(updated);
  }, []);

  const handleMoveStructuredSection = useCallback((sectionKey: string, direction: "up" | "down") => {
    const currentRecord = parsedResumeRecordRef.current;
    if (!currentRecord) return;
    const currentOrder = getVisibleSectionKeys(currentRecord, sectionOrderRef.current);
    const idx = currentOrder.indexOf(sectionKey);
    if (idx === -1) return;
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= currentOrder.length) return;

    const nextOrder = [...currentOrder];
    const [moved] = nextOrder.splice(idx, 1);
    nextOrder.splice(targetIdx, 0, moved);

    const attachOrder = (rec: ParsedResumeRecord): ParsedResumeRecord => ({
      ...rec,
      parsed_data: {
        ...(rec.parsed_data || {}),
        section_order: nextOrder,
      },
    });

    const nextLive = attachOrder(currentRecord);
    const currentBase = baseParsedResumeRef.current;
    const nextBase = currentBase ? attachOrder(currentBase) : nextLive;

    setSectionOrder(nextOrder);
    setParsedResumeRecord(nextLive);
    setBaseParsedResume(nextBase);
    setEditorSections(buildOrderedSectionsFromRecord(nextLive, nextOrder));
    persistEditorStructuredState(nextLive, nextOrder, nextBase);
    syncStructuredResumeToMongo(nextLive);
  }, []);

  const handleRemoveStructuredSection = useCallback((sectionKey: string, sectionTitle: string) => {
    const currentRecord = parsedResumeRecordRef.current;
    if (!currentRecord) return;
    if (!confirm(`Remove "${sectionTitle}" section?`)) return;

    const stripKey = (rec: ParsedResumeRecord): ParsedResumeRecord => {
      const pd = rec.parsed_data ? { ...rec.parsed_data } : {};
      if (sectionKey === "summary") {
        return { ...rec, resume_summary: "", parsed_data: { ...pd, summary: "" } };
      }
      if (sectionKey === "experience") {
        return { ...rec, work_experience: [], parsed_data: { ...pd, work_experience: [] } };
      }
      if (sectionKey === "skills") {
        return { ...rec, skills: [], parsed_data: { ...pd, skills: [], skill_categories: [] } };
      }
      if (sectionKey === "projects") {
        return { ...rec, projects: [], parsed_data: { ...pd, projects: [] } };
      }
      if (sectionKey === "education") {
        return { ...rec, education: [], parsed_data: { ...pd, education: [] } };
      }
      if (sectionKey === "certifications") {
        return { ...rec, certifications: [], parsed_data: { ...pd, certifications: [] } };
      }
      if (sectionKey === "achievements") {
        return { ...rec, achievements: [], parsed_data: { ...pd, achievements: [] } };
      }
      if (sectionKey.startsWith("extra:")) {
        const extraIdx = Number(sectionKey.slice(6));
        const additional = [...(pd.additional_sections || [])];
        if (extraIdx < additional.length) {
          additional.splice(extraIdx, 1);
          return { ...rec, parsed_data: { ...pd, additional_sections: additional } };
        }
        const knownTitles = new Set([
          "professional summary",
          "summary",
          "work experience",
          "skills",
          "key skills",
          "technical skills",
          "projects",
          "education",
          "certifications",
          "achievements & awards",
          "achievements",
        ]);
        const fallbackIdx = extraIdx - additional.length;
        const fallbackList = (rec.resume_sections || []).filter((sec) => {
          if (sec.isHeader || !sec.content?.trim()) return false;
          const t = (sec.title || "").trim().toLowerCase();
          if (knownTitles.has(t)) return false;
          if (additional.some((a) => (a.title || "").trim().toLowerCase() === t)) return false;
          return true;
        });
        const targetFallback = fallbackList[fallbackIdx];
        if (targetFallback) {
          const targetTitle = (targetFallback.title || "").trim().toLowerCase();
          return {
            ...rec,
            resume_sections: (rec.resume_sections || []).filter(
              (rs) => (rs.title || "").trim().toLowerCase() !== targetTitle
            ),
          };
        }
      }
      return rec;
    };

    const nextLiveRaw = stripKey(currentRecord);
    const currentBase = baseParsedResumeRef.current;
    const nextBaseRaw = currentBase ? stripKey(currentBase) : nextLiveRaw;
    const nextOrder = getVisibleSectionKeys(
      nextLiveRaw,
      sectionOrderRef.current.filter((k) => k !== sectionKey)
    );
    const nextLive: ParsedResumeRecord = {
      ...nextLiveRaw,
      parsed_data: { ...(nextLiveRaw.parsed_data || {}), section_order: nextOrder },
    };
    const nextBase: ParsedResumeRecord = {
      ...nextBaseRaw,
      parsed_data: { ...(nextBaseRaw.parsed_data || {}), section_order: nextOrder },
    };

    setParsedResumeRecord(nextLive);
    setBaseParsedResume(nextBase);
    setSectionOrder(nextOrder);
    setEditorSections(buildOrderedSectionsFromRecord(nextLive, nextOrder));
    persistEditorStructuredState(nextLive, nextOrder, nextBase);
    syncStructuredResumeToMongo(nextLive);
    toast.info(`Removed "${sectionTitle}" section.`);
  }, []);

  const handleAddSection = () => {
    if (!parsedResumeRecord) return;
    const newSec = {
      title: "ADDITIONAL SECTION",
      content: "• Highlight key accomplishments, leadership, or specialized competencies",
    };

    const appendSection = (rec: ParsedResumeRecord): ParsedResumeRecord => {
      const pd = rec.parsed_data ? { ...rec.parsed_data } : {};
      const nextAdditional = [...(pd.additional_sections || []), newSec];
      return {
        ...rec,
        parsed_data: {
          ...pd,
          additional_sections: nextAdditional,
        },
      };
    };

    const nextLiveRaw = appendSection(parsedResumeRecord);
    const nextBaseRaw = baseParsedResume ? appendSection(baseParsedResume) : nextLiveRaw;
    const nextOrder = getVisibleSectionKeys(nextLiveRaw, sectionOrder);
    const nextLive: ParsedResumeRecord = {
      ...nextLiveRaw,
      parsed_data: { ...(nextLiveRaw.parsed_data || {}), section_order: nextOrder },
    };
    const nextBase: ParsedResumeRecord = {
      ...nextBaseRaw,
      parsed_data: { ...(nextBaseRaw.parsed_data || {}), section_order: nextOrder },
    };

    setParsedResumeRecord(nextLive);
    setBaseParsedResume(nextBase);
    setSectionOrder(nextOrder);
    setEditorSections(buildOrderedSectionsFromRecord(nextLive, nextOrder));
    persistEditorStructuredState(nextLive, nextOrder, nextBase);
    syncStructuredResumeToMongo(nextLive);
    toast.info("Added new section to your resume.");
  };

  const pendingSuggestionsCount = suggestions.filter((s) => s.status === "pending").length;
  const acceptedSuggestionsCount = suggestions.filter((s) => s.status === "accepted").length;
  const acceptedHighlightTerms = useMemo(
    () =>
      previewEditorMode === "viewing"
        ? []
        : suggestions
            .filter((s) => s.status === "accepted")
            .map((s) => s.suggested)
            .filter(Boolean),
    [previewEditorMode, suggestions]
  );
  const handlePreviewDocChange = useCallback((doc: ResumeDocument) => {
    activeTemplateDocRef.current = doc;
  }, []);

  const handleExportTemplatePdfRef = useRef(handleExportTemplatePdf);
  handleExportTemplatePdfRef.current = handleExportTemplatePdf;

  const handleToolbarExportPdf = useCallback(() => {
    return handleExportTemplatePdfRef.current(
      previewingTemplateId || selectedTemplateId || DEFAULT_TEMPLATE_ID
    );
  }, [previewingTemplateId, selectedTemplateId]);

  const handleToolbarAiCommand = useCallback(() => {
    suggestionsContainerRef.current?.scrollTo({
      top: 0,
      behavior: "smooth",
    });
    toast.info("Review or apply AI Refactor Suggestions in the left panel.");
  }, []);

  const handleDownload = async () => {
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
      await new Promise((r) => setTimeout(r, 0));
    }

    const recordToSave = latestRecordToSaveRef.current || parsedResumeRecord;
    if (recordToSave) {
      const savedOk = await saveResumeToMongoNow(recordToSave, false);
      if (!savedOk) return;
    }

    const nextVer = version + 1;
    const cleanBaseName = candidateName.replace(/[^a-zA-Z0-9_-]/g, "_").replace(/_+/g, "_");
    const fileName = `${cleanBaseName || "Resume"}_v${nextVer}`;

    if (exportFormat === "txt") {
      setSaved(true);
      setVersion((v) => v + 1);
      const { triggerBlobDownload } = await import("@/utils/resumeExport");
      const fullText = editorSections
        .map((sec) => `${sec.title.toUpperCase()}\n${sec.content}`)
        .join("\n\n----------------------------------------\n\n");
      const blob = new Blob([fullText], { type: "text/plain;charset=utf-8" });
      triggerBlobDownload(blob, `${fileName}.txt`);
      toast.success("Resume exported as TXT!");
      setTimeout(() => setSaved(false), 2500);
    } else if (exportFormat === "docx") {
      setSaved(true);
      setVersion((v) => v + 1);
      const { buildDocxBlob, triggerBlobDownload } = await import("@/utils/resumeExport");
      const blob = buildDocxBlob(editorSections);
      triggerBlobDownload(blob, `${fileName}.docx`);
      toast.success("Resume exported as DOCX!");
      setTimeout(() => setSaved(false), 2500);
    } else if (parsedResumeRecord) {
      await handleExportTemplatePdf(selectedTemplateId || DEFAULT_TEMPLATE_ID);
    } else {
      setSaved(true);
      setVersion((v) => v + 1);
      const { buildPdfBlob, triggerBlobDownload } = await import("@/utils/resumeExport");
      const blob = buildPdfBlob(editorSections);
      triggerBlobDownload(blob, `${fileName}.pdf`);
      toast.success("Resume exported as PDF!");
      setTimeout(() => setSaved(false), 2500);
    }
  };

  const formatOptions = [
    {
      id: "pdf" as const,
      label: "PDF Document",
      ext: ".pdf",
      icon: "📄",
      color: "#ef4444",
      desc: "Print-ready vector PDF file",
    },
    {
      id: "docx" as const,
      label: "Microsoft Word",
      ext: ".docx",
      icon: "📘",
      color: "#3b82f6",
      desc: "Editable DOCX file for Word",
    },
    {
      id: "txt" as const,
      label: "Plain Text",
      ext: ".txt",
      icon: "📃",
      color: "#a78bfa",
      desc: "Clean text for ATS software",
    },
  ];

  if (loading) {
    return (
      <div className="flex h-full min-h-[450px] flex-col items-center justify-center gap-3 text-slate-300">
        <SquareSpin size="lg" />
        <p className="text-sm font-medium">Loading Real Resume &amp; AI Suggestions...</p>
      </div>
    );
  }

  if (previewMode === "gallery" && parsedResumeRecord) {
    return (
      <div
        className="fade-in flex h-[calc(100dvh-100px)] min-h-[520px] w-full flex-col overflow-hidden lg:h-[calc(100dvh-48px)]"
      >
        <TemplateGalleryPanel
          fullWorkspace
          selectedTemplateId={selectedTemplateId}
          onSelectTemplate={handleSelectTemplate}
          onClose={() => setPreviewMode("editor")}
          resume={parsedResumeRecord}
          sectionOrder={sectionOrder}
          onDownloadPdf={handleExportTemplatePdf}
          isDownloadingPdf={exportingPdf}
          savingTemplateId={savingTemplateId}
        />
      </div>
    );
  }

  return (
    <div
      className="fade-in mx-auto flex w-full max-w-7xl flex-col lg:h-full lg:overflow-hidden 2xl:max-w-screen-2xl"
    >
      {/* Header */}
      <div
        className="mb-4  flex shrink-0 flex-col items-start justify-between gap-3 lg:flex-row lg:items-center"
      >
        <div className="min-w-0">
          <h1 className="m-0 text-2xl mt-6 font-extrabold tracking-tight text-white sm:text-3xl">
            Step 3: Resume <span className="gradient-text">Editor &amp; Refactor</span>
          </h1>
          <p className="mt-1.5 mb-0 text-xs text-slate-400/80 sm:text-sm">
            Refactor and tailor your existing resume with AI-driven suggestions and live real-time editing.
          </p>
        </div>
        <div className="flex w-full flex-col items-stretch gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <button
            className="btn-primary min-h-[44px] w-full px-4 py-2 text-[13px] sm:min-h-0 sm:w-auto"
            onClick={async () => {
              if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
                document.activeElement.blur();
                await new Promise((r) => setTimeout(r, 0));
              }
              const recordToSave = latestRecordToSaveRef.current || parsedResumeRecord;
              if (recordToSave) {
                const savedOk = await saveResumeToMongoNow(recordToSave, false);
                if (!savedOk) return;
              }
              try {
                const userId = getUserId();
                let sectionsToPersist = editorSections;
                if (recordToSave) {
                  const rebuilt = buildOrderedSectionsFromRecord(recordToSave, sectionOrder);
                  if (rebuilt.length > 0) {
                    sectionsToPersist = rebuilt;
                  }
                }
                persistFinalResumeSnapshot(sectionsToPersist, userId);
              } catch { }
              try {
                localStorage.setItem("jobprep_needs_ats_scan", "true");
              } catch { }
              handleNav("ats-analysis");
            }}
          >
            Step 4: Check ATS Score →
          </button>

          {/* Custom Glassmorphic Split Dropdown for Save & Download */}
          <div ref={dropdownRef} className="relative w-full sm:w-auto">
            <div
              className="flex w-full items-center gap-1.5 rounded-xl border border-violet-500/45 bg-[#0d0d28]/90 p-1 shadow-[0_8px_24px_rgba(0,0,0,0.45),0_0_20px_rgba(124,58,237,0.25)] backdrop-blur-md sm:inline-flex sm:w-auto"
            >
              {/* Format Dropdown Trigger */}
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={dropdownOpen}
                onClick={() => setDropdownOpen((prev) => !prev)}
                className="flex min-h-[40px] shrink-0 items-center gap-2 rounded-lg border border-white/12 bg-white/[0.07] px-3 py-1.5 text-xs font-bold text-slate-200 transition-all cursor-pointer hover:bg-white/[0.12] sm:min-h-0"
              >
                <span style={{ fontSize: 14 }}>
                  {formatOptions.find((f) => f.id === exportFormat)?.icon}
                </span>
                <span style={{ color: "#c4b5fd", fontFamily: "JetBrains Mono" }}>
                  {exportFormat.toUpperCase()}
                </span>
                <span
                  style={{
                    fontSize: 10,
                    color: "rgba(148, 163, 184, 0.7)",
                    transform: dropdownOpen ? "rotate(180deg)" : "rotate(0deg)",
                    transition: "transform 0.2s ease",
                  }}
                >
                  ▼
                </span>
              </button>

              {/* Save & Export Button */}
              <button
                type="button"
                className="btn-primary min-h-[40px] flex-1 justify-center gap-2 rounded-lg px-4 py-2 text-xs font-bold shadow-[0_0_16px_rgba(124,58,237,0.5)] sm:min-h-0 sm:flex-none sm:text-[13px]"
                onClick={handleDownload}
                disabled={editorSections.length === 0 || exportingPdf}
              >
                {exportingPdf ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Generating PDF...</span>
                  </>
                ) : (
                  <>
                    <span>💾</span>
                    <span>
                      {saved ? `✓ Saved v${version}!` : `Save & Export (${exportFormat.toUpperCase()})`}
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* Floating Glass Dropdown Menu */}
            {dropdownOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full z-[999] mt-2 w-[260px] max-w-[calc(100vw-2rem)] rounded-[14px] border border-violet-500/50 bg-[#0d0d2b] p-2 text-slate-100 shadow-[0_20px_50px_rgba(0,0,0,0.9),0_0_30px_rgba(124,58,237,0.4)]"
              >
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: "rgba(148, 163, 184, 0.6)",
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    padding: "6px 10px 4px",
                    fontFamily: "JetBrains Mono",
                  }}
                >
                  Select Export Format
                </div>

                {formatOptions.map((opt) => {
                  const isSelected = exportFormat === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportFormat(opt.id);
                        setDropdownOpen(false);
                      }}
                      className="w-full text-left hover:bg-violet-500/20 focus:bg-violet-500/20 focus:outline-none"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "10px 12px",
                        borderRadius: 10,
                        cursor: "pointer",
                        background: isSelected ? "rgba(124, 58, 237, 0.22)" : "transparent",
                        border: isSelected
                          ? "1px solid rgba(124, 58, 237, 0.4)"
                          : "1px solid transparent",
                        transition: "all 0.15s ease",
                        marginBottom: 4,
                      }}
                    >
                      <div
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          background: `${opt.color}20`,
                          border: `1px solid ${opt.color}40`,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 16,
                          flexShrink: 0,
                        }}
                      >
                        {opt.icon}
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ fontSize: 13, fontWeight: 700, color: "white" }}>
                            {opt.label}
                          </span>
                          <span
                            style={{
                              fontSize: 10,
                              color: opt.color,
                              fontFamily: "JetBrains Mono",
                              fontWeight: 600,
                            }}
                          >
                            {opt.ext}
                          </span>
                        </div>
                        <div style={{ fontSize: 11, color: "rgba(148, 163, 184, 0.7)" }}>
                          {opt.desc}
                        </div>
                      </div>
                      {isSelected && (
                        <span style={{ color: "#10b981", fontSize: 14, fontWeight: 800 }}>✓</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {editorSections.length === 0 ? (
        <div
          className="glass"
          style={{
            padding: "50px 30px",
            textAlign: "center",
            maxWidth: 620,
            margin: "40px auto",
            borderRadius: 20,
          }}
        >
          <div style={{ fontSize: 48, marginBottom: 16 }}>📄</div>
          <h2 style={{ fontSize: 22, fontWeight: 800, color: "white", marginBottom: 10 }}>
            No Resume Found to Edit
          </h2>
          <p
            style={{
              fontSize: 14,
              color: "rgba(148,163,184,0.75)",
              lineHeight: 1.6,
              marginBottom: 24,
            }}
          >
            Please complete Step 1 by uploading your resume and target job description. The AI will then extract your real resume sections and generate customized suggestions.
          </p>
          <button
            type="button"
            className="btn-primary"
            style={{ padding: "11px 24px", fontSize: 14 }}
            onClick={() => handleNav("job-resume")}
          >
            ← Go to Step 1: Upload Job &amp; Resume
          </button>
        </div>
      ) : (
        <div
          className="grid grid-cols-1 items-stretch gap-5 lg:h-[calc(100vh-170px)] lg:max-h-[calc(100vh-170px)] lg:min-h-0 lg:flex-1 lg:grid-cols-[2fr_3fr] lg:overflow-hidden"
        >
          {/* LEFT — AI Suggestions & Smart Refactor */}
          <div
            ref={suggestionsContainerRef}
            className="custom-scrollbar flex min-w-0 flex-col gap-4 lg:h-[calc(100vh-170px)] lg:max-h-[calc(100vh-170px)] lg:overflow-y-auto lg:pr-2"
          >


            {/* Limit Reached Banner */}
            {isOptLimitReached && (
              <div
                className="flex flex-col items-start justify-between gap-2.5 rounded-xl border border-red-500/40 bg-red-500/15 px-3.5 py-3 sm:flex-row sm:items-center"
              >
                <span style={{ fontSize: 12, color: "#fecaca", fontWeight: 600 }}>
                  {subInfo?.isExpired
                    ? "⚠️ Your subscription has expired. Upgrade to apply optimizations."
                    : isOptDisabled
                      ? `⚠️ Resume Editor AI optimizations are locked on the ${currentPlanName} plan.`
                      : `⚠️ Your ${currentPlanName} Resume Editor optimization limit (${optUsage?.limit ?? 0}) has been reached.`}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    openUpgradeModal("Your Resume Editor limit has been reached. Upgrade your plan to continue.")
                  }
                  className="min-h-[40px] w-full shrink-0 whitespace-nowrap rounded-lg bg-linear-to-br from-violet-600 to-pink-500 px-3 py-1.5 text-xs font-bold text-white cursor-pointer sm:min-h-0 sm:w-auto sm:text-[11px]"
                >
                  Upgrade Plan →
                </button>
              </div>
            )}

            {/* AI Suggestions List */}
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {suggestionsLoading ? (
                <div
                  className="glass"
                  style={{ padding: "30px 20px", textAlign: "center", color: "rgba(148,163,184,0.8)" }}
                >
                  <SquareSpin size="md" className="mx-auto mb-3" />
                  <p style={{ fontSize: 14, marginTop: 10 }}>
                    Analyzing your existing resume for real ATS improvements...
                  </p>
                </div>
              ) : suggestions.length === 0 ? (
                <div
                  className="glass"
                  style={{ padding: "30px 20px", textAlign: "center", color: "rgba(148,163,184,0.7)" }}
                >
                  <p style={{ fontSize: 14 }}>
                    No additional ATS rewrite suggestions needed for your current resume.
                  </p>
                </div>
              ) : (() => {
                const renderSuggestionCard = (s: Suggestion, isLocked: boolean) => {
                  const statusStyle =
                    s.status === "accepted"
                      ? {
                        borderColor: "rgba(16,185,129,0.35)",
                        background: "rgba(16,185,129,0.05)",
                      }
                      : s.status === "rejected"
                        ? {
                          borderColor: "rgba(239,68,68,0.25)",
                          background: "rgba(239,68,68,0.04)",
                          opacity: 0.65,
                        }
                        : {};

                  return (
                    <div
                      key={s.id}
                      className="glass"
                      style={{
                        padding: "20px 22px",
                        transition: "all 0.2s",
                        ...statusStyle,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: 14,
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <span className="tag tag-purple" style={{ padding: "4px 10px", fontSize: 11 }}>
                            {s.section}
                          </span>
                          <span
                            className={`tag ${s.impact === "high"
                              ? "tag-green"
                              : s.impact === "medium"
                                ? "tag-amber"
                                : "tag-cyan"
                              }`}
                            style={{ padding: "4px 10px", fontSize: 11 }}
                          >
                            {s.impact} impact
                          </span>
                          <span className="tag tag-cyan" style={{ padding: "4px 10px", fontSize: 11 }}>
                            {s.type}
                          </span>
                        </div>
                        {!isLocked && s.status !== "pending" && (
                          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                            <span
                              className={`tag ${s.status === "accepted" ? "tag-green" : "tag-red"}`}
                              style={{ padding: "4px 10px", fontSize: 11 }}
                            >
                              {s.status === "accepted"
                                ? "✓ Applied to Resume"
                                : "✗ Rejected"}
                            </span>
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <button
                                    type="button"
                                    className="btn-ghost"
                                    style={{
                                      padding: "3px 8px",
                                      fontSize: 11,
                                      borderColor: "rgba(239, 68, 68, 0.4)",
                                      color: "#fca5a5",
                                      fontWeight: 600,
                                      cursor: "pointer",
                                    }}
                                    onClick={() => updateStatus(s.id, "pending")}
                                  >
                                    ↩ Undo
                                  </button>
                                }
                              />
                              <TooltipContent side="top" sideOffset={6}>
                                Undo and revert this suggestion
                              </TooltipContent>
                            </Tooltip>
                          </div>
                        )}
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 14 }}>
                        <div
                          style={{
                            padding: "12px 14px",
                            borderRadius: 10,
                            background: "rgba(239,68,68,0.08)",
                            border: "1px solid rgba(239,68,68,0.15)",
                          }}
                        >
                          <div
                            style={{
                              fontSize: 11,
                              color: "rgba(239,68,68,0.8)",
                              fontFamily: "JetBrains Mono",
                              marginBottom: 6,
                              fontWeight: 700,
                            }}
                          >
                            BEFORE (CURRENT RESUME TEXT)
                          </div>
                          <div
                            style={{
                              fontSize: 13,
                              color: "rgba(226,232,240,0.75)",
                              lineHeight: 1.5,
                            }}
                          >
                            {s.original}
                          </div>
                        </div>
                        <div
                          style={{
                            padding: "12px 14px",
                            borderRadius: 10,
                            background: "rgba(16,185,129,0.08)",
                            border: "1px solid rgba(16,185,129,0.2)",
                          }}
                        >
                          <div
                            style={{
                              fontSize: 11,
                              color: "rgba(16,185,129,0.85)",
                              fontFamily: "JetBrains Mono",
                              marginBottom: 6,
                              fontWeight: 700,
                            }}
                          >
                            AI SUGGESTION (ENHANCED &amp; QUANTIFIED)
                          </div>
                          {!isLocked && editing === s.id ? (
                            <textarea
                              className="glass-textarea"
                              value={editText}
                              onChange={(e) => setEditText(e.target.value)}
                              rows={3}
                              style={{
                                fontSize: 13,
                                background: "rgba(255,255,255,0.04)",
                                border: "1px solid rgba(124,58,237,0.4)",
                              }}
                            />
                          ) : (
                            <div
                              style={{
                                fontSize: 13,
                                color: "rgba(226,232,240,0.9)",
                                lineHeight: 1.5,
                              }}
                            >
                              {s.suggested}
                            </div>
                          )}
                        </div>
                      </div>

                      {!isLocked && s.status === "pending" && (
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          {editing === s.id ? (
                            <>
                              <button
                                type="button"
                                className="btn-primary"
                                style={{ padding: "7px 16px", fontSize: 13 }}
                                onClick={() => saveEdit(s.id)}
                              >
                                Save Edit &amp; Apply
                              </button>
                              <button
                                type="button"
                                className="btn-ghost"
                                style={{ padding: "7px 16px", fontSize: 13 }}
                                onClick={() => setEditing(null)}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn-primary"
                                disabled={applyingId === s.id}
                                style={{
                                  padding: "7px 16px",
                                  fontSize: 13,
                                  background: isOptLimitReached
                                    ? "rgba(239, 68, 68, 0.2)"
                                    : "linear-gradient(135deg, #10b981, #059669)",
                                  border: isOptLimitReached ? "1px solid rgba(239,68,68,0.4)" : undefined,
                                  color: isOptLimitReached ? "#fca5a5" : undefined,
                                }}
                                onClick={() => updateStatus(s.id, "accepted")}
                              >
                                {applyingId === s.id
                                  ? "Applying..."
                                  : isOptLimitReached
                                    ? "🔒 Limit Reached"
                                    : "✓ Apply"}
                              </button>
                              <button
                                type="button"
                                className="btn-ghost"
                                style={{
                                  padding: "7px 16px",
                                  fontSize: 13,
                                  borderColor: "rgba(239,68,68,0.4)",
                                  color: "#fca5a5",
                                }}
                                onClick={() => updateStatus(s.id, "rejected")}
                              >
                                ✗ Reject
                              </button>
                              <button
                                type="button"
                                className="btn-ghost"
                                style={{ padding: "7px 16px", fontSize: 13 }}
                                onClick={() => startEdit(s)}
                              >
                                ✎ Edit
                              </button>
                            </>
                          )}
                        </div>
                      )}
                      {!isLocked && s.status !== "pending" && (
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ padding: "6px 14px", fontSize: 12 }}
                          onClick={() => updateStatus(s.id, "pending")}
                        >
                          Undo
                        </button>
                      )}
                    </div>
                  );
                };

                const visibleSuggestions = hasSubscription ? suggestions : suggestions.slice(0, 2);
                const lockedSuggestions = !hasSubscription ? suggestions.slice(2) : [];

                return (
                  <>
                    {visibleSuggestions.map((s) => renderSuggestionCard(s, false))}
                    {lockedSuggestions.length > 0 && (
                      <LockedBlurOverlay
                        isLocked
                        onOpenUpgradeModal={onOpenUpgradeModal}
                        customText="to unlock remaining suggestions"
                      >
                        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                          {lockedSuggestions.map((s) => renderSuggestionCard(s, true))}
                        </div>
                      </LockedBlurOverlay>
                    )}
                  </>
                );
              })()}
            </div>
          </div>

          {/* RIGHT — Real Resume Preview with Interactive Editor Icons & Inline Template Selection */}
          <div
            className="glass flex min-w-0 max-h-[85vh] flex-col overflow-hidden lg:h-[calc(100vh-170px)] lg:max-h-[calc(100vh-170px)]"
          >
            <div
              className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-1.5 sm:px-5"
            >
              <div className="min-w-0 flex-1 text-left">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="text-sm font-extrabold tracking-tight text-white sm:text-base leading-tight">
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
                <div className="truncate font-mono text-[10px] leading-tight text-slate-400/60">
                  {resumeFileName}
                </div>
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-2">

                {/* Template Selector Button aligned right of Resume Preview */}
                <button
                  type="button"
                  onClick={() =>
                    setPreviewMode((prev) =>
                      prev === "gallery" ? "editor" : "gallery"
                    )
                  }
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                    previewMode === "gallery"
                      ? "border-violet-400 bg-violet-600 text-white shadow-lg shadow-violet-600/25"
                      : "border-violet-500/45 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25 hover:text-white"
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-violet-200" />
                  <span>
                    {previewMode === "gallery"
                      ? "Browse Templates"
                      : `Template: ${getTemplate(selectedTemplateId || DEFAULT_TEMPLATE_ID).name}`}
                  </span>
                </button>
              </div>
            </div>

            {parsedResumeRecord && (
              <IsolatedResumeToolbarHeader
                previewRef={resumePreviewRef}
                mode={previewEditorMode}
                sections={editorSections}
                onModeChange={setPreviewEditorMode}
                onExportPdf={handleToolbarExportPdf}
                onAiCommand={handleToolbarAiCommand}
                registerSnapshotSetter={registerToolbarSnapshotSetter}
              />
            )}

            <div
              className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-4 sm:px-5"
            >
              {parsedResumeRecord && (
                <>
                  {previewingTemplateId &&
                    previewingTemplateId !== selectedTemplateId && (
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-500/35 bg-violet-500/10 px-3.5 py-2.5">
                        <div className="flex items-center gap-2 text-xs text-violet-100">
                          <button
                            type="button"
                            onClick={() => setPreviewMode("gallery")}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/20"
                          >
                            <ArrowLeft className="h-3 w-3" />
                            Templates
                          </button>
                          <span className="font-semibold">
                            Previewing {getTemplate(previewingTemplateId).name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={savingTemplateId === previewingTemplateId}
                            onClick={() => handleSelectTemplate(previewingTemplateId)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-cyan-500 px-3 py-1.5 text-[11px] font-bold text-white shadow transition hover:brightness-110 disabled:opacity-60"
                          >
                            {savingTemplateId === previewingTemplateId ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Check className="h-3 w-3" />
                            )}
                            Use This Template
                          </button>
                          <button
                            type="button"
                            disabled={exportingPdf}
                            onClick={() => handleExportTemplatePdf(previewingTemplateId)}
                            className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1.5 text-[11px] font-bold text-cyan-200 transition hover:bg-cyan-500/30 disabled:opacity-60"
                          >
                            {exportingPdf ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Download className="h-3 w-3" />
                            )}
                            PDF
                          </button>
                        </div>
                      </div>
                    )}

                  <TemplateResumePreview
                    ref={resumePreviewRef}
                    resume={parsedResumeRecord}
                    templateId={previewingTemplateId || selectedTemplateId || DEFAULT_TEMPLATE_ID}
                    sectionOrder={sectionOrder}
                    editable={previewEditorMode !== "viewing"}
                    highlightTerms={acceptedHighlightTerms}
                    latestAppliedTerm={lastAppliedText}
                    onResumeChange={handleStructuredResumeChange}
                    onDocChange={handlePreviewDocChange}
                    onToolbarStateChange={handleToolbarStateChange}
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
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
