import {
  getVisibleSectionKeys,
  type ParsedResumeRecord,
} from "@/components/ParsedResumePreviewModal";

export const DEFAULT_TEMPLATE_ID = "modern";

export interface StructuredResumeSectionItem {
  title: string;
  isHeader?: boolean;
  content: string;
}

const KNOWN_SECTION_TITLES = new Set([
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

export function buildOrderedSectionsFromRecord(
  record: ParsedResumeRecord,
  order?: string[]
): StructuredResumeSectionItem[] {
  const pd = record.parsed_data;
  const titles = pd?.section_titles || {};
  const sections: StructuredResumeSectionItem[] = [];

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
  const fallbackSections = (record.resume_sections || []).filter((sec) => {
    if (sec.isHeader || !sec.content?.trim()) return false;
    const t = (sec.title || "").trim().toLowerCase();
    if (KNOWN_SECTION_TITLES.has(t)) return false;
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

export function attachSectionOrderToRecord(
  record: ParsedResumeRecord,
  sectionOrder: string[]
): ParsedResumeRecord {
  return {
    ...record,
    parsed_data: {
      ...(record.parsed_data || {}),
      section_order: sectionOrder,
    },
  };
}

export function computeMovedSectionOrder(
  record: ParsedResumeRecord,
  currentOrder: string[],
  sectionKey: string,
  direction: "up" | "down"
): string[] | null {
  const effective = getVisibleSectionKeys(record, currentOrder);
  const idx = effective.indexOf(sectionKey);
  if (idx === -1) return null;
  const targetIdx = direction === "up" ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= effective.length) return null;

  const nextOrder = [...effective];
  const [moved] = nextOrder.splice(idx, 1);
  nextOrder.splice(targetIdx, 0, moved);
  return nextOrder;
}

export function stripSectionKeyFromRecord(
  rec: ParsedResumeRecord,
  sectionKey: string
): ParsedResumeRecord {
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
    const fallbackIdx = extraIdx - additional.length;
    const fallbackList = (rec.resume_sections || []).filter((sec) => {
      if (sec.isHeader || !sec.content?.trim()) return false;
      const t = (sec.title || "").trim().toLowerCase();
      if (KNOWN_SECTION_TITLES.has(t)) return false;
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
}

export function appendAdditionalSectionToRecord(
  rec: ParsedResumeRecord
): ParsedResumeRecord {
  const pd = rec.parsed_data ? { ...rec.parsed_data } : {};
  const nextAdditional = [
    ...(pd.additional_sections || []),
    {
      title: "ADDITIONAL SECTION",
      content: "• Highlight key accomplishments, leadership, or specialized competencies",
    },
  ];
  return {
    ...rec,
    parsed_data: {
      ...pd,
      additional_sections: nextAdditional,
    },
  };
}
