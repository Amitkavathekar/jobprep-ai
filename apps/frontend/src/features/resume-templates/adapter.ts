import type { ParsedResumeRecord } from "@/components/ParsedResumePreviewModal";
import {
  filterNonDuplicateExtras,
  getVisibleSectionKeys,
  type ParsedResumeRecord,
} from "@/components/ParsedResumePreviewModal";
import {
  applyTemplateToMetadata,
} from "@/features/resume-templates/engine/lib/templateApply";
import {
  defaultMetadata,
  ensureIds,
} from "@/features/resume-templates/engine/data/defaults";
import { getTemplate } from "@/features/resume-templates/engine/templates/registry";
import { htmlEscape } from "@/features/resume-templates/engine/lib/utils";
import type { ResumeContent, ResumeDocument } from "@/features/resume-templates/engine/types/document";
import type { Profile } from "@/features/resume-templates/engine/types/resume";

const KNOWN_TITLES = new Set([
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

function cleanPlainField(raw?: string): string {
  if (!raw) return "";
  return String(raw)
    .replace(/<\/?(?:span|b|strong|i|em|u|s|del|strike|font|div|p|br|a)\b[^>]*>/gi, "")
    .trim();
}

function splitDurationRange(raw?: string): { startDate: string; endDate: string } {
  const clean = (raw || "").trim();
  if (!clean) return { startDate: "", endDate: "" };

  // Split on common range separators: " - ", " – ", " — ", " to "
  const parts = clean.split(/\s+(?:—|–|-|to)\s+/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return {
      startDate: parts[0],
      endDate: parts.slice(1).join(" - "),
    };
  }
  return { startDate: clean, endDate: clean };
}

function splitRichDescription(
  raw?: string,
  hasTechKeywords = false
): { summaryHtml: string; highlights: string[] } {
  const lines = String(raw || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { summaryHtml: "", highlights: [] };

  const bulletRegex = /^[•\-*▪▫‣●◦>]\s*/;
  const hasBullets = lines.some((l) => bulletRegex.test(l));

  if (!hasBullets && lines.length === 1) {
    const single = lines[0].replace(/^Description\s*:\s*/i, "").trim();
    return { summaryHtml: single ? `<p>${htmlEscape(single)}</p>` : "", highlights: [] };
  }

  const summaryLines: string[] = [];
  const highlights: string[] = [];
  for (const line of lines) {
    const withoutBullet = line.replace(bulletRegex, "").trim();
    if (!withoutBullet) continue;
    if (/^(?:Key\s+Contributions|Key\s+Responsibilities|Responsibilities)\s*:?$/i.test(withoutBullet)) {
      continue;
    }
    if (hasTechKeywords && /^(?:Tech\s*Stack|Technologies)\s*:/i.test(withoutBullet)) {
      continue;
    }
    const descMatch = withoutBullet.match(/^Description\s*:\s*(.+)$/i);
    if (descMatch?.[1]?.trim()) {
      summaryLines.push(`<p>${htmlEscape(descMatch[1].trim())}</p>`);
      continue;
    }
    if (bulletRegex.test(line) || hasBullets || lines.length > 1) {
      highlights.push(htmlEscape(withoutBullet));
    } else {
      summaryLines.push(`<p>${htmlEscape(withoutBullet)}</p>`);
    }
  }
  return {
    summaryHtml: summaryLines.join(""),
    highlights,
  };
}

function toSummaryHtml(raw?: string): string {
  const lines = String(raw || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return "";
  return lines.map((l) => `<p>${htmlEscape(l)}</p>`).join("");
}

function detectNetworkName(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes("linkedin.com")) return "LinkedIn";
  if (lower.includes("github.com")) return "GitHub";
  if (lower.includes("gitlab.com")) return "GitLab";
  if (lower.includes("twitter.com") || lower.includes("x.com")) return "X";
  if (lower.includes("dribbble.com")) return "Dribbble";
  if (lower.includes("behance.net")) return "Behance";
  if (lower.includes("medium.com")) return "Medium";
  if (lower.includes("stackoverflow.com")) return "Stack Overflow";
  if (lower.includes("leetcode.com")) return "LeetCode";
  if (lower.includes("kaggle.com")) return "Kaggle";
  return "Website";
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function mapParsedResumeToCVAurumDocument(
  record: ParsedResumeRecord,
  templateId: string,
  sectionOrder?: string[]
): ResumeDocument {
  const pd = record.parsed_data || undefined;
  const personal = record.personal_details || pd?.personal_details;

  const name = cleanPlainField(
    record.candidate_name ||
      personal?.full_name ||
      record.resume_title ||
      ""
  );
  const label = cleanPlainField(record.job_title || pd?.job_title || "");
  const contactRaw = record.contact_info || pd?.contact_info || "";

  let email = (personal?.email || "").trim();
  let phone = (personal?.phone || "").trim();
  let city = (personal?.location || "").trim();
  let website = (personal?.portfolio || "").trim();
  const profiles: Profile[] = [];
  const seenUrls = new Set<string>();

  const addProfile = (network: string, rawUrl: string) => {
    const clean = (rawUrl || "").trim();
    if (!clean) return;
    const normalized = normalizeUrl(clean);
    const key = normalized.toLowerCase();
    if (seenUrls.has(key)) return;
    seenUrls.add(key);
    profiles.push({
      network,
      username: "",
      url: normalized,
    });
  };

  if (personal?.linkedin) addProfile("LinkedIn", personal.linkedin);
  if (personal?.github) addProfile("GitHub", personal.github);
  if (Array.isArray(personal?.other_links)) {
    for (const link of personal.other_links) {
      if (link && link.trim()) {
        addProfile(detectNetworkName(link), link);
      }
    }
  }

  // Fallback extraction from contact_info string if structured fields are missing
  if (contactRaw && (!email || !phone || !city)) {
    const tokens = contactRaw
      .split(/[·|\n•]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    for (const token of tokens) {
      if (!email && /@/.test(token)) {
        email = token.replace(/^mailto:/i, "").trim();
      } else if (
        !phone &&
        /\+?\d[\d\s()-]{6,}/.test(token) &&
        !/@/.test(token) &&
        !/^https?:/i.test(token)
      ) {
        phone = token;
      } else if (/^https?:\/\//i.test(token) || /linkedin\.com|github\.com|www\./i.test(token)) {
        const net = detectNetworkName(token);
        if (net === "Website" && !website) {
          website = normalizeUrl(token);
        } else {
          addProfile(net, token);
        }
      } else if (!city && token.length > 1 && token.length < 60 && !token.includes(label)) {
        city = token;
      }
    }
  }

  const summary = toSummaryHtml(record.resume_summary || pd?.summary || "");

  const workList = (
    record.work_experience && record.work_experience.length > 0
      ? record.work_experience
      : pd?.work_experience || []
  ).map((w, idx) => {
    const { startDate, endDate } = splitDurationRange(w.duration);
    const { summaryHtml, highlights } = splitRichDescription(w.description);
    return {
      id: `work-${idx}`,
      name: cleanPlainField(w.company),
      position: cleanPlainField(w.position),
      url: "",
      location: cleanPlainField(w.location),
      startDate,
      endDate,
      summary: summaryHtml,
      highlights,
    };
  });

  const projectList = (
    record.projects && record.projects.length > 0
      ? record.projects
      : pd?.projects || []
  ).map((p, idx) => {
    const { startDate, endDate } = splitDurationRange(p.duration);
    const keywords = p.technologies
      ? String(p.technologies)
          .split(/[,;]+/)
          .map((t) => t.trim())
          .filter(Boolean)
      : [];
    const { summaryHtml, highlights } = splitRichDescription(p.description, keywords.length > 0);
    return {
      id: `proj-${idx}`,
      name: cleanPlainField(p.name),
      description: summaryHtml,
      url: p.url ? normalizeUrl(p.url) : "",
      startDate,
      endDate,
      highlights,
      keywords,
    };
  });

  const educationList = (
    record.education && record.education.length > 0
      ? record.education
      : pd?.education || []
  ).map((e, idx) => {
    const { startDate, endDate } = splitDurationRange(e.year);
    return {
      id: `edu-${idx}`,
      institution: e.institution || "",
      url: "",
      area: "",
      studyType: e.degree || "",
      location: "",
      startDate,
      endDate,
      score: e.gpa || "",
      summary: toSummaryHtml(e.details),
      courses: [],
    };
  });

  const skillCategories = pd?.skill_categories || [];
  const flatSkills =
    record.skills && record.skills.length > 0 ? record.skills : pd?.skills || [];
  const skillsList =
    skillCategories.length > 0
      ? skillCategories
          .filter((c) => (c.items || []).length > 0)
          .map((c, idx) => ({
            id: `skill-${idx}`,
            name: c.category || "",
            level: "",
            keywords: (c.items || []).map((s) => String(s).trim()).filter(Boolean),
          }))
      : flatSkills.length > 0
        ? [
            {
              id: "skill-0",
              name: "",
              level: "",
              keywords: flatSkills.map((s) => String(s).trim()).filter(Boolean),
            },
          ]
        : [];

  const certList = (
    record.certifications && record.certifications.length > 0
      ? record.certifications
      : pd?.certifications || []
  ).map((c, idx) => ({
    id: `cert-${idx}`,
    name: c.name || "",
    date: c.date || "",
    issuer: c.issuer || "",
    url: c.credential_url ? normalizeUrl(c.credential_url) : "",
  }));

  const awardList = (
    record.achievements && record.achievements.length > 0
      ? record.achievements
      : pd?.achievements || []
  )
    .map((a) => String(a || "").replace(/^[•\-*]\s*/, "").trim())
    .filter(Boolean)
    .map((title, idx) => ({
      id: `award-${idx}`,
      title,
      date: "",
      awarder: "",
      summary: "",
    }));

  // Handle additional / fallback sections -> languages or custom sections (deduplicated against structured sections)
  const additionalSections = filterNonDuplicateExtras(record, pd?.additional_sections || []);
  const fallbackSections = filterNonDuplicateExtras(
    record,
    (record.resume_sections || []).filter((sec) => {
      if (sec.isHeader || !sec.content?.trim()) return false;
      const t = (sec.title || "").trim().toLowerCase();
      if (KNOWN_TITLES.has(t)) return false;
      if (additionalSections.some((a) => (a.title || "").trim().toLowerCase() === t)) {
        return false;
      }
      return true;
    })
  );
  const extraList = [...additionalSections, ...fallbackSections];

  const languagesList: ResumeContent["languages"] = [];
  const customSections: ResumeContent["custom"] = [];
  const extraKeyToCvaKey = new Map<string, string>();

  extraList.forEach((sec, idx) => {
    const title = (sec.title || "Additional Section").trim();
    const contentText = (sec.content || "").trim();
    if (!contentText) return;

    if (/^languages?$/i.test(title) && languagesList.length === 0) {
      const tokens = contentText
        .split(/[\n,;]+/)
        .map((s) => s.replace(/^[•\-*]\s*/, "").trim())
        .filter(Boolean);
      for (let li = 0; li < tokens.length; li++) {
        const m = tokens[li].match(/^([^(–\-:]+?)\s*(?:\(([^)]+)\)|[-–:]\s*(.+))$/);
        if (m) {
          languagesList.push({
            id: `lang-${li}`,
            language: m[1].trim(),
            fluency: (m[2] || m[3] || "").trim(),
          });
        } else {
          languagesList.push({
            id: `lang-${li}`,
            language: tokens[li],
            fluency: "",
          });
        }
      }
      extraKeyToCvaKey.set(`extra:${idx}`, "languages");
      return;
    }

    const customId = `extra-${idx}`;
    const { summaryHtml, highlights } = splitRichDescription(contentText);
    customSections.push({
      id: customId,
      name: title,
      items: [
        {
          id: `${customId}-item-0`,
          name: "",
          subtitle: "",
          date: "",
          location: "",
          url: "",
          summary: summaryHtml,
          highlights,
        },
      ],
    });
    extraKeyToCvaKey.set(`extra:${idx}`, `custom-${customId}`);
  });

  const content: ResumeContent = ensureIds({
    basics: {
      name,
      label,
      image: "",
      email,
      phone,
      url: website ? normalizeUrl(website) : "",
      summary,
      location: { city },
      profiles,
    },
    work: workList,
    volunteer: [],
    education: educationList,
    awards: awardList,
    certificates: certList,
    publications: [],
    skills: skillsList,
    languages: languagesList,
    interests: [],
    references: [],
    projects: projectList,
    custom: customSections,
  });

  const tpl = getTemplate(templateId || "clarity");
  const metadata = applyTemplateToMetadata(defaultMetadata(), tpl.defaults);

  // Support A4 pages & multi-page resumes without forcing aggressive single-page shrinking
  metadata.page.format = "A4";
  metadata.page.autoFit = false;

  // Map JobPrep's visible section order into CVAurum section keys while preserving two-column aside placement
  const visibleKeys = getVisibleSectionKeys(record, sectionOrder);
  const sectionKeyMap: Record<string, string> = {
    summary: "summary",
    experience: "work",
    skills: "skills",
    projects: "projects",
    education: "education",
    certifications: "certificates",
    achievements: "awards",
  };

  const orderedCvaKeys: string[] = [];
  for (const jk of visibleKeys) {
    const mapped = sectionKeyMap[jk] || extraKeyToCvaKey.get(jk);
    if (mapped && !orderedCvaKeys.includes(mapped)) {
      orderedCvaKeys.push(mapped);
    }
  }

  // Respect section title overrides if user customized them
  const customTitles = pd?.section_titles || {};
  const headings: Record<string, string> = {};
  for (const [jk, cvaKey] of Object.entries(sectionKeyMap)) {
    if (customTitles[jk]) {
      headings[cvaKey] = customTitles[jk];
    }
  }
  metadata.layout.headings = headings;

  if (metadata.layout.columns === 2) {
    const asideSet = new Set(metadata.layout.aside);
    const footerSet = new Set(metadata.layout.footer);
    const nextMain: string[] = [];
    const nextAside: string[] = [];
    for (const k of orderedCvaKeys) {
      if (footerSet.has(k)) continue;
      if (asideSet.has(k)) nextAside.push(k);
      else nextMain.push(k);
    }
    metadata.layout.main = nextMain;
    metadata.layout.aside = nextAside;
  } else {
    const footerSet = new Set(metadata.layout.footer);
    metadata.layout.main = orderedCvaKeys.filter((k) => !footerSet.has(k));
    metadata.layout.aside = [];
  }

  return {
    id: record._id || "resume",
    title: record.resume_title || name || "Resume",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    jobDescription: "",
    content,
    metadata,
  };
}

function htmlToPlainText(html?: string): string {
  if (!html) return "";
  return String(html)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function joinDateRange(startDate?: string, endDate?: string): string {
  const s = (startDate || "").trim();
  const e = (endDate || "").trim();
  if (!s && !e) return "";
  if (!s) return e;
  if (!e) return s;
  if (s === e) return s;
  return `${s} - ${e}`;
}

function mergeSummaryAndHighlights(summaryHtml?: string, highlights?: string[]): string {
  const lines: string[] = [];
  const summaryText = htmlToPlainText(summaryHtml);
  if (summaryText) {
    lines.push(summaryText);
  }
  for (const h of highlights || []) {
    const clean = htmlToPlainText(h).replace(/^[•\-*▪▫‣●◦>\s]+/, "").trim();
    if (clean) {
      lines.push(`• ${clean}`);
    }
  }
  return lines.join("\n").trim();
}

const CVA_TO_JOBPREP_SECTION_KEY: Record<string, string> = {
  summary: "summary",
  work: "experience",
  skills: "skills",
  projects: "projects",
  education: "education",
  certificates: "certifications",
  awards: "achievements",
};

export function applyCVAurumDocumentToParsedResume(
  prevRecord: ParsedResumeRecord,
  nextDoc: ResumeDocument
): ParsedResumeRecord {
  const c = nextDoc.content;
  const b = c.basics;
  const prevPd = prevRecord.parsed_data || {};
  const prevPersonal = prevRecord.personal_details || prevPd.personal_details || {};

  const fullName = cleanPlainField(b.name);
  const jobTitle = cleanPlainField(b.label);
  const email = cleanPlainField(b.email);
  const phone = cleanPlainField(b.phone);
  const city = [b.location?.city, b.location?.region]
    .map((v) => cleanPlainField(v))
    .filter(Boolean)
    .join(", ");
  const portfolio = cleanPlainField(b.url);

  let linkedin = Array.isArray(b.profiles) ? "" : prevPersonal.linkedin || "";
  let github = Array.isArray(b.profiles) ? "" : prevPersonal.github || "";
  const otherLinks: string[] = [];
  for (const prof of b.profiles || []) {
    const net = (prof.network || "").toLowerCase();
    const u = (prof.url || "").trim();
    if (!u) continue;
    if (net.includes("linkedin")) linkedin = u;
    else if (net.includes("github")) github = u;
    else otherLinks.push(u);
  }

  const nextPersonal = {
    ...prevPersonal,
    full_name: fullName || prevPersonal.full_name,
    email,
    phone,
    location: city,
    portfolio,
    linkedin,
    github,
    other_links: Array.isArray(b.profiles) ? otherLinks : prevPersonal.other_links,
  };

  const nextContactParts = [email, phone, city, portfolio, linkedin, github, ...otherLinks]
    .map((v) => (v || "").trim())
    .filter(Boolean);
  const nextContactInfo =
    nextContactParts.length > 0 ? nextContactParts.join(" · ") : prevRecord.contact_info || "";

  const nextSummary = htmlToPlainText(b.summary);

  const nextWork = (c.work || []).map((w) => ({
    position: cleanPlainField(w.position),
    company: cleanPlainField(w.name),
    location: cleanPlainField(w.location),
    duration: joinDateRange(w.startDate, w.endDate),
    description: mergeSummaryAndHighlights(w.summary, w.highlights),
  }));

  const nextProjects = (c.projects || []).map((p) => {
    const primaryUrl =
      cleanPlainField(p.url) ||
      (p.links || []).map((l) => cleanPlainField(l.url)).find(Boolean) ||
      "";
    return {
      name: cleanPlainField(p.name),
      duration: joinDateRange(p.startDate, p.endDate),
      technologies: (p.keywords || []).map((k) => cleanPlainField(k)).filter(Boolean).join(", "),
      description: mergeSummaryAndHighlights(p.description, p.highlights),
      url: primaryUrl || undefined,
    };
  });

  const nextEducation = (c.education || []).map((e) => ({
    degree: [e.studyType, e.area].map((v) => cleanPlainField(v)).filter(Boolean).join(" — "),
    institution: cleanPlainField(e.institution),
    year: joinDateRange(e.startDate, e.endDate),
    gpa: cleanPlainField(e.score),
    details: htmlToPlainText(e.summary),
  }));

  const skillGroups = (c.skills || [])
    .map((s) => ({
      category: (s.name || "").trim(),
      items: (s.keywords || []).map((k) => k.trim()).filter(Boolean),
    }))
    .filter((g) => g.items.length > 0 || g.category);

  const nextFlatSkills = Array.from(
    new Set(skillGroups.flatMap((g) => g.items).filter(Boolean))
  );
  const hadSkillCategories =
    Array.isArray(prevPd.skill_categories) && prevPd.skill_categories.length > 0;
  const hasNamedCategories = skillGroups.some((g) => Boolean(g.category));
  const nextSkillCategories =
    hadSkillCategories || hasNamedCategories
      ? skillGroups.map((g) => ({
          category: g.category || "Core Skills",
          items: g.items,
        }))
      : prevPd.skill_categories;

  const nextCerts = (c.certificates || []).map((cert) => ({
    name: (cert.name || "").trim(),
    issuer: (cert.issuer || "").trim(),
    date: (cert.date || "").trim(),
    credential_url: (cert.url || "").trim() || undefined,
  }));

  const nextAchievements = (c.awards || [])
    .map((a) => [a.title, a.awarder, a.date].map((v) => (v || "").trim()).filter(Boolean).join(" — "))
    .filter(Boolean);

  const nextSectionTitles: Record<string, string> = { ...(prevPd.section_titles || {}) };
  const headings = nextDoc.metadata.layout.headings || {};
  for (const [cvaKey, jpKey] of Object.entries(CVA_TO_JOBPREP_SECTION_KEY)) {
    if (headings[cvaKey]) {
      nextSectionTitles[jpKey] = headings[cvaKey];
    } else if (nextSectionTitles[jpKey]) {
      delete nextSectionTitles[jpKey];
    }
  }

  // Sync languages and custom sections back to additional_sections
  const nextAdditionalSections: Array<{ title?: string; content?: string }> = [];
  if ((c.languages || []).length > 0) {
    const langItems = c.languages
      .map((l) => {
        const lang = (l.language || "").trim();
        const fl = (l.fluency || "").trim();
        if (!lang) return "";
        return fl ? `${lang} (${fl})` : lang;
      })
      .filter(Boolean);
    if (langItems.length > 0) {
      nextAdditionalSections.push({
        title: headings.languages || "Languages",
        content: langItems.join(", "),
      });
    }
  }
  for (const customSec of c.custom || []) {
    const itemTexts = (customSec.items || [])
      .map((item) => {
        const head = [item.name, item.subtitle, item.date, item.location]
          .map((v) => (v || "").trim())
          .filter(Boolean)
          .join(" · ");
        const body = mergeSummaryAndHighlights(item.summary, item.highlights);
        return [head, body].filter(Boolean).join("\n");
      })
      .filter(Boolean);
    if (customSec.name || itemTexts.length > 0) {
      nextAdditionalSections.push({
        title: (customSec.name || "Additional Section").trim(),
        content: itemTexts.join("\n\n"),
      });
    }
  }

  return {
    ...prevRecord,
    candidate_name: fullName,
    job_title: jobTitle,
    contact_info: nextContactInfo,
    personal_details: nextPersonal,
    resume_summary: nextSummary,
    skills: nextFlatSkills,
    work_experience: nextWork,
    projects: nextProjects,
    education: nextEducation,
    certifications: nextCerts,
    achievements: nextAchievements,
    parsed_data: {
      ...prevPd,
      personal_details: nextPersonal,
      contact_info: nextContactInfo,
      job_title: jobTitle,
      summary: nextSummary,
      skills: nextFlatSkills,
      skill_categories: nextSkillCategories,
      work_experience: nextWork,
      projects: nextProjects,
      education: nextEducation,
      certifications: nextCerts,
      achievements: nextAchievements,
      additional_sections:
        nextAdditionalSections.length > 0
          ? nextAdditionalSections
          : prevPd.additional_sections && (c.languages?.length || c.custom?.length)
            ? prevPd.additional_sections
            : [],
      section_titles: nextSectionTitles,
    },
  };
}
