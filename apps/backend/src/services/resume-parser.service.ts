import crypto from "crypto";
import { groq, GROQ_MODEL } from "../config/groq.config";

export interface PersonalDetails {
  full_name: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  portfolio: string;
  other_links: string[];
}

export interface WorkExperienceEntry {
  position: string;
  company: string;
  duration: string;
  location: string;
  description: string;
}

export interface EducationEntry {
  degree: string;
  institution: string;
  year: string;
  gpa: string;
  details: string;
}

export interface ProjectEntry {
  name: string;
  technologies: string;
  url: string;
  duration: string;
  description: string;
}

export interface CertificationEntry {
  name: string;
  issuer: string;
  date: string;
  credential_url: string;
}

export interface SkillCategoryEntry {
  category: string;
  items: string[];
}

export interface AdditionalSectionEntry {
  title: string;
  content: string;
}

export interface ResumeSectionEntry {
  title: string;
  isHeader?: boolean;
  content: string;
  highlights?: string[];
}

export interface ParsedResumeData {
  personal_details: PersonalDetails;
  contact_info: string;
  job_title: string;
  latest_company_name: string;
  total_experience: number;
  summary: string;
  skills: string[];
  skill_categories: SkillCategoryEntry[];
  work_experience: WorkExperienceEntry[];
  education: EducationEntry[];
  projects: ProjectEntry[];
  certifications: CertificationEntry[];
  achievements: string[];
  additional_sections: AdditionalSectionEntry[];
  sections: ResumeSectionEntry[];
}

export function computeSha256(input: Buffer | string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function normalizeTextForHash(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\s+/g, " ").trim();
}

export function repairTruncatedJSON(jsonStr: string): string {
  let str = jsonStr.trim();
  if (str.endsWith("\\")) str = str.slice(0, -1);

  let inString = false;
  let quoteEscaped = false;
  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    if (char === "\\" && inString) {
      quoteEscaped = !quoteEscaped;
    } else if (char === '"' && !quoteEscaped) {
      inString = !inString;
    } else {
      quoteEscaped = false;
    }
  }

  if (inString) str += '"';
  str = str.replace(/,\s*$/, "");
  str = str.replace(/,\s*("[^"]*"\s*:\s*)?$/, "");

  const stack: string[] = [];
  inString = false;
  quoteEscaped = false;

  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    if (char === "\\" && inString) {
      quoteEscaped = !quoteEscaped;
    } else if (char === '"' && !quoteEscaped) {
      inString = !inString;
    } else if (!inString) {
      if (char === "{" || char === "[") {
        stack.push(char);
      } else if (char === "}" && stack[stack.length - 1] === "{") {
        stack.pop();
      } else if (char === "]" && stack[stack.length - 1] === "[") {
        stack.pop();
      }
    } else {
      quoteEscaped = false;
    }
  }

  while (stack.length > 0) {
    const open = stack.pop();
    str = str.replace(/,\s*$/, "");
    if (open === "{") str += "}";
    else if (open === "[") str += "]";
  }

  return str;
}

type CanonicalSectionKind =
  | "summary"
  | "skills"
  | "experience"
  | "projects"
  | "education"
  | "certifications"
  | "achievements"
  | "other";

const HEADING_RULES: Array<{
  regex: RegExp;
  kind: CanonicalSectionKind;
  defaultTitle: string;
}> = [
  {
    regex:
      /^(?:PROFESSIONAL\s+|EXECUTIVE\s+|CAREER\s+)?(?:SUMMARY|PROFILE|OBJECTIVE|BIO|ABOUT\s+ME|OVERVIEW)$/i,
    kind: "summary",
    defaultTitle: "Professional Summary",
  },
  {
    regex:
      /^(?:TECHNICAL\s+|CORE\s+|KEY\s+|IT\s+)?(?:SKILLS|COMPETENCIES|TECHNOLOGIES|TECH\s+STACK|EXPERTISE|TOOLING|TOOLS|AREAS\s+OF\s+EXPERTISE|SKILLS\s*&\s*TOOLS)$/i,
    kind: "skills",
    defaultTitle: "Skills",
  },
  {
    regex:
      /^(?:WORK\s+|PROFESSIONAL\s+|EMPLOYMENT\s+|CAREER\s+|RELEVANT\s+|INDUSTRY\s+)?(?:EXPERIENCE|WORK\s+HISTORY|EMPLOYMENT\s+HISTORY|BACKGROUND|INTERNSHIPS?)$/i,
    kind: "experience",
    defaultTitle: "Work Experience",
  },
  {
    regex:
      /^(?:KEY\s+|ACADEMIC\s+|FEATURED\s+|TECHNICAL\s+|SELECTED\s+|PERSONAL\s+|CAPSTONE\s+)?PROJECTS?$/i,
    kind: "projects",
    defaultTitle: "Projects",
  },
  {
    regex:
      /^(?:EDUCATION|ACADEMIC\s+BACKGROUND|EDUCATIONAL\s+QUALIFICATIONS|ACADEMIC\s+QUALIFICATIONS|QUALIFICATIONS|ACADEMICS|EDUCATION\s+&\s+TRAINING)$/i,
    kind: "education",
    defaultTitle: "Education",
  },
  {
    regex:
      /^(?:CERTIFICATIONS?|CERTIFICATES?|LICENSES?\s*&\s*CERTIFICATIONS?|COURSES?(?:\s*&\s*CERTIFICATIONS?)?|TRAINING|CREDENTIALS)$/i,
    kind: "certifications",
    defaultTitle: "Certifications",
  },
  {
    regex:
      /^(?:HONORS?\s*&\s*)?(?:AWARDS?|ACHIEVEMENTS?|ACCOMPLISHMENTS?|KEY\s+HIGHLIGHTS|RECOGNITIONS?|HONORS?\s*&\s*AWARDS?)$/i,
    kind: "achievements",
    defaultTitle: "Achievements & Awards",
  },
  {
    regex:
      /^(?:PUBLICATIONS?|RESEARCH\s+PAPERS?|PATENTS?|CONFERENCES?|LANGUAGES?|KNOWN\s+LANGUAGES?|LANGUAGE\s+PROFICIENCIES?|EXTRACURRICULAR\s+ACTIVITIES?|VOLUNTEER(?:ING)?|LEADERSHIP|ACTIVITIES|INTERESTS?|HOBBIES?|DECLARATION|ADDITIONAL\s+INFORMATION)$/i,
    kind: "other",
    defaultTitle: "",
  },
];

const NON_SECTION_ALL_CAPS_RE =
  /\b(?:CERTIFICATE|BACHELOR|MASTER|DIPLOMA|DEGREE|SSC|HSC|CBSE|ICSE|UNIVERSITY|COLLEGE|INSTITUTE|SCHOOL|BOARD|TECH\s+STACK|KEY\s+CONTRIBUTIONS|KEY\s+RESPONSIBILITIES|DESCRIPTION|SAAS|SYSTEM|WEBSITE|PORTAL|PLATFORM|APPLICATION|PVT|LTD|INC|LLC)\b/i;

function detectHeading(
  line: string,
  allowCustomAllCaps = true
): { title: string; kind: CanonicalSectionKind } | null {
  const clean = line
    .replace(/^[•\-*▪▫‣●◦>\s]+/, "")
    .replace(/[:\-–—\s]+$/, "")
    .trim();
  if (!clean || clean.length > 60) return null;
  if (clean.includes("@") || clean.includes("http") || clean.includes(".com")) {
    return null;
  }

  for (const rule of HEADING_RULES) {
    if (rule.regex.test(clean)) {
      return {
        title: rule.defaultTitle || clean,
        kind: rule.kind,
      };
    }
  }

  if (
    allowCustomAllCaps &&
    clean.length >= 3 &&
    clean.length <= 40 &&
    clean === clean.toUpperCase() &&
    /^[A-Z0-9\s&/\-]+$/.test(clean) &&
    clean.split(/\s+/).length <= 4 &&
    !NON_SECTION_ALL_CAPS_RE.test(clean) &&
    !clean.match(/\b(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|\d{4})\b/)
  ) {
    return { title: clean, kind: "other" };
  }

  return null;
}

function extractContactsFromText(rawText: string): {
  email: string;
  phone: string;
  linkedin: string;
  github: string;
  portfolio: string;
  other_links: string[];
} {
  const emailMatch = rawText.match(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
  );

  // Avoid matching date ranges like "2020 - 2024" as phone numbers
  const phoneCandidates =
    rawText.match(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4,5}/g) ||
    [];
  const phone =
    phoneCandidates.find((candidate) => {
      const digits = candidate.replace(/\D/g, "");
      if (digits.length < 7 || digits.length > 15) return false;
      if (/^(?:19|20)\d{2}[\s.-]*(?:19|20)\d{2}$/.test(candidate.trim())) {
        return false;
      }
      return true;
    })?.trim() || "";

  const linkedinMatch = rawText.match(
    /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9_.-]+\/?/i
  );
  const githubMatch = rawText.match(
    /(?:https?:\/\/)?(?:www\.)?github\.com\/[A-Za-z0-9_.-]+\/?/i
  );

  const allUrls = rawText.match(/https?:\/\/[^\s|,;)>\]]+/gi) || [];
  const otherUrls: string[] = [];
  let portfolio = "";

  for (const rawUrl of allUrls) {
    const url = rawUrl.replace(/[.,;]+$/, "");
    if (/linkedin\.com/i.test(url) || /github\.com/i.test(url)) continue;
    if (!portfolio) {
      portfolio = url;
    } else if (!otherUrls.includes(url)) {
      otherUrls.push(url);
    }
  }

  return {
    email: emailMatch ? emailMatch[0].trim() : "",
    phone,
    linkedin: linkedinMatch ? linkedinMatch[0].trim() : "",
    github: githubMatch ? githubMatch[0].trim() : "",
    portfolio,
    other_links: otherUrls,
  };
}

interface DeterministicSplit {
  candidateName: string;
  headerLines: string[];
  sections: Array<{ title: string; kind: CanonicalSectionKind; lines: string[] }>;
}

function splitRawTextDeterministically(
  rawText: string,
  fileName?: string
): DeterministicSplit {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return {
      candidateName: "",
      headerLines: [],
      sections: [],
    };
  }

  let firstHeadingIdx = -1;
  let firstHeading: { title: string; kind: CanonicalSectionKind } | null = null;

  for (let i = 0; i < lines.length; i++) {
    // Do not treat top header lines (such as an ALL-CAPS candidate name) as a custom section heading
    const detected = detectHeading(lines[i], false);
    if (detected) {
      firstHeadingIdx = i;
      firstHeading = detected;
      break;
    }
  }

  const headerEnd = firstHeadingIdx !== -1 ? firstHeadingIdx : Math.min(4, lines.length);
  const headerLines = lines.slice(0, headerEnd);

  let candidateName = "";
  for (const line of headerLines) {
    if (
      !line.includes("@") &&
      !line.includes("http") &&
      !/linkedin\.com|github\.com/i.test(line) &&
      !line.match(/\d{4,}/) &&
      line.length >= 2 &&
      line.length <= 50
    ) {
      candidateName = line.replace(/^[•\-\s|]+/, "").trim();
      break;
    }
  }

  if (!candidateName && fileName) {
    candidateName = fileName.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ").trim();
  }

  const sections: Array<{ title: string; kind: CanonicalSectionKind; lines: string[] }> =
    [];

  if (firstHeadingIdx !== -1 && firstHeading) {
    let currentTitle = firstHeading.title;
    let currentKind = firstHeading.kind;
    let currentLines: string[] = [];

    for (let i = firstHeadingIdx + 1; i < lines.length; i++) {
      const line = lines[i];
      const nextHeading = detectHeading(line);
      if (nextHeading) {
        if (currentLines.length > 0) {
          sections.push({
            title: currentTitle,
            kind: currentKind,
            lines: currentLines,
          });
          currentLines = [];
        }
        currentTitle = nextHeading.title;
        currentKind = nextHeading.kind;
      } else {
        currentLines.push(line);
      }
    }

    if (currentLines.length > 0) {
      sections.push({
        title: currentTitle,
        kind: currentKind,
        lines: currentLines,
      });
    }
  } else if (lines.length > headerEnd) {
    sections.push({
      title: "Resume Content",
      kind: "other",
      lines: lines.slice(headerEnd),
    });
  }

  return { candidateName, headerLines, sections };
}

function cleanString(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

function normalizeDescriptionBullets(raw: unknown): string {
  const clean = cleanString(raw);
  if (!clean) return "";
  // Split inline bullet chains (common in multi-page PDF extraction) onto separate lines
  return clean
    .replace(/([^\n])\s+([•▪▫‣●◦]\s+)/g, "$1\n$2")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function cleanStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of val) {
    if (typeof item === "string") {
      const trimmed = item.trim();
      if (trimmed && !seen.has(trimmed.toLowerCase())) {
        seen.add(trimmed.toLowerCase());
        out.push(trimmed);
      }
    }
  }
  return out;
}

export function buildContactInfoString(details: PersonalDetails): string {
  return [
    details.email,
    details.phone,
    details.location,
    details.linkedin,
    details.github,
    details.portfolio,
    ...(details.other_links || []),
  ]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean)
    .join(" · ");
}

export function buildSectionsFromParsedResume(
  parsed: ParsedResumeData,
  matchedKeywords: string[] = []
): ResumeSectionEntry[] {
  const sections: ResumeSectionEntry[] = [];
  const p = parsed.personal_details;
  const contactText = parsed.contact_info || buildContactInfoString(p);

  if (p.full_name || parsed.job_title || contactText) {
    const headerLines = [parsed.job_title, contactText].filter(Boolean).join("\n");
    sections.push({
      title: p.full_name || "Candidate",
      isHeader: true,
      content: headerLines,
    });
  }

  if (parsed.summary) {
    sections.push({
      title: "Professional Summary",
      content: parsed.summary,
      highlights: matchedKeywords,
    });
  }

  if (parsed.work_experience.length > 0) {
    const blocks = parsed.work_experience.map((exp) => {
      const rolePart = [exp.position, exp.company].filter(Boolean).join(" · ");
      const metaPart = [exp.duration, exp.location].filter(Boolean).join(" | ");
      const heading = [rolePart, metaPart].filter(Boolean).join(" — ");
      return [heading, exp.description].filter(Boolean).join("\n");
    });
    sections.push({
      title: "Work Experience",
      content: blocks.join("\n\n"),
      highlights: matchedKeywords,
    });
  }

  if (parsed.skill_categories.length > 0) {
    const lines = parsed.skill_categories
      .filter((c) => c.items.length > 0)
      .map((c) => (c.category ? `${c.category}: ${c.items.join(", ")}` : c.items.join(", ")));
    if (lines.length > 0) {
      sections.push({
        title: "Skills",
        content: lines.join("\n"),
        highlights: matchedKeywords,
      });
    }
  } else if (parsed.skills.length > 0) {
    sections.push({
      title: "Skills",
      content: parsed.skills.join(", "),
      highlights: matchedKeywords,
    });
  }

  if (parsed.projects.length > 0) {
    const blocks = parsed.projects.map((proj) => {
      const titleLine = [proj.name, proj.duration].filter(Boolean).join(" · ");
      const techLine = proj.technologies ? `Technologies: ${proj.technologies}` : "";
      const urlLine = proj.url ? `Link: ${proj.url}` : "";
      return [titleLine, techLine, urlLine, proj.description].filter(Boolean).join("\n");
    });
    sections.push({
      title: "Projects",
      content: blocks.join("\n\n"),
      highlights: matchedKeywords,
    });
  }

  if (parsed.education.length > 0) {
    const blocks = parsed.education.map((edu) => {
      const degreePart = [edu.degree, edu.institution].filter(Boolean).join(" · ");
      const metaPart = [edu.year, edu.gpa ? `GPA/Score: ${edu.gpa}` : ""]
        .filter(Boolean)
        .join(" | ");
      const header = [degreePart, metaPart].filter(Boolean).join(" — ");
      return [header, edu.details].filter(Boolean).join("\n");
    });
    sections.push({
      title: "Education",
      content: blocks.join("\n\n"),
      highlights: matchedKeywords,
    });
  }

  if (parsed.certifications.length > 0) {
    const lines = parsed.certifications.map((cert) => {
      const base = [cert.name, cert.issuer, cert.date].filter(Boolean).join(" · ");
      return cert.credential_url ? `${base} (${cert.credential_url})` : base;
    });
    sections.push({
      title: "Certifications",
      content: lines.join("\n"),
      highlights: matchedKeywords,
    });
  }

  if (parsed.achievements.length > 0) {
    sections.push({
      title: "Achievements & Awards",
      content: parsed.achievements
        .map((a) => (a.startsWith("•") ? a : `• ${a}`))
        .join("\n"),
      highlights: matchedKeywords,
    });
  }

  for (const extra of parsed.additional_sections) {
    if (extra.title && extra.content) {
      sections.push({
        title: extra.title,
        content: extra.content,
        highlights: matchedKeywords,
      });
    }
  }

  return sections;
}

function parseSkillsFromLines(lines: string[]): {
  skills: string[];
  skill_categories: SkillCategoryEntry[];
} {
  const skills: string[] = [];
  const skill_categories: SkillCategoryEntry[] = [];
  const seen = new Set<string>();

  for (const rawLine of lines) {
    const line = rawLine.replace(/^[•\-\*▪▫]\s*/, "").trim();
    if (!line) continue;

    const colonIdx = line.indexOf(":");
    if (colonIdx > 0 && colonIdx < 35) {
      const category = line.slice(0, colonIdx).trim();
      const rest = line.slice(colonIdx + 1).trim();
      const items = rest
        .split(/[,|•·]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (items.length > 0) {
        skill_categories.push({ category, items });
        for (const item of items) {
          if (!seen.has(item.toLowerCase())) {
            seen.add(item.toLowerCase());
            skills.push(item);
          }
        }
        continue;
      }
    }

    const items = line
      .split(/[,|•·]/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s.length <= 50);
    for (const item of items) {
      if (!seen.has(item.toLowerCase())) {
        seen.add(item.toLowerCase());
        skills.push(item);
      }
    }
  }

  return { skills, skill_categories };
}

function buildDeterministicFallback(
  rawText: string,
  fileName?: string
): ParsedResumeData {
  const split = splitRawTextDeterministically(rawText, fileName);
  const contacts = extractContactsFromText(rawText);

  const personal_details: PersonalDetails = {
    full_name: split.candidateName,
    email: contacts.email,
    phone: contacts.phone,
    location: "",
    linkedin: contacts.linkedin,
    github: contacts.github,
    portfolio: contacts.portfolio,
    other_links: contacts.other_links,
  };

  let summary = "";
  let skills: string[] = [];
  let skill_categories: SkillCategoryEntry[] = [];
  const work_experience: WorkExperienceEntry[] = [];
  const education: EducationEntry[] = [];
  const projects: ProjectEntry[] = [];
  const certifications: CertificationEntry[] = [];
  const achievements: string[] = [];
  const additional_sections: AdditionalSectionEntry[] = [];

  for (const sec of split.sections) {
    const content = sec.lines.join("\n");
    switch (sec.kind) {
      case "summary":
        summary = summary ? `${summary}\n${content}` : content;
        break;
      case "skills": {
        const parsedSkills = parseSkillsFromLines(sec.lines);
        skills = Array.from(new Set([...skills, ...parsedSkills.skills]));
        skill_categories = [...skill_categories, ...parsedSkills.skill_categories];
        break;
      }
      case "experience":
        work_experience.push({
          position: sec.lines[0] || sec.title,
          company: "",
          duration: "",
          location: "",
          description: sec.lines.slice(1).join("\n") || content,
        });
        break;
      case "projects":
        projects.push({
          name: sec.lines[0] || sec.title,
          technologies: "",
          url: "",
          duration: "",
          description: sec.lines.slice(1).join("\n") || content,
        });
        break;
      case "education":
        for (const line of sec.lines) {
          education.push({
            degree: line.replace(/^[•\-\*▪▫]\s*/, "").trim(),
            institution: "",
            year: "",
            gpa: "",
            details: "",
          });
        }
        break;
      case "certifications":
        for (const line of sec.lines) {
          const clean = line.replace(/^[•\-\*▪▫]\s*/, "").trim();
          if (clean) {
            certifications.push({
              name: clean,
              issuer: "",
              date: "",
              credential_url: "",
            });
          }
        }
        break;
      case "achievements":
        for (const line of sec.lines) {
          const clean = line.replace(/^[•\-\*▪▫]\s*/, "").trim();
          if (clean) achievements.push(clean);
        }
        break;
      default:
        additional_sections.push({
          title: sec.title,
          content,
        });
        break;
    }
  }

  const parsed: ParsedResumeData = {
    personal_details,
    contact_info: buildContactInfoString(personal_details),
    job_title: "",
    latest_company_name: "",
    total_experience: 0,
    summary,
    skills,
    skill_categories,
    work_experience,
    education,
    projects,
    certifications,
    achievements,
    additional_sections,
    sections: [],
  };
  parsed.sections = buildSectionsFromParsedResume(parsed);
  return parsed;
}

async function parseWithGroq(rawText: string): Promise<Record<string, any> | null> {
  if (!process.env.GROQ_API_KEY) return null;

  const prompt = `
Extract ALL available information from the candidate resume text below into structured JSON.

STRICT RULES:
1. Extract ONLY information explicitly present in the resume text. NEVER invent, guess, modify, embellish, or generate fake data.
2. If a field is NOT present in the resume, use "" for strings, [] for arrays, and 0 for numbers.
3. Preserve EVERY work experience entry, EVERY bullet point, EVERY project, EVERY skill, EVERY education entry, EVERY certification, and EVERY achievement across ALL pages (including 2+ page resumes) completely without summarizing away or omitting details from later pages.
4. For "work_experience[].description" and "projects[].description", keep every bullet point on its own line separated by "\n" (prefixing bullet items with "• "). Do NOT merge separate bullet points onto one line with semicolons.
5. Put any remaining resume sections (such as Languages, Publications, Volunteer Work, Extracurriculars, Interests, Declaration, etc.) into "additional_sections" so no information is lost. Never put the candidate name or contact header into "additional_sections".

CANDIDATE RESUME TEXT:
"""
${rawText}
"""

Return ONLY valid JSON matching this exact schema:
{
  "personal_details": {
    "full_name": "",
    "email": "",
    "phone": "",
    "location": "",
    "linkedin": "",
    "github": "",
    "portfolio": "",
    "other_links": []
  },
  "job_title": "",
  "latest_company_name": "",
  "total_experience": 0,
  "summary": "",
  "skills": [],
  "skill_categories": [
    {
      "category": "",
      "items": []
    }
  ],
  "work_experience": [
    {
      "position": "",
      "company": "",
      "duration": "",
      "location": "",
      "description": ""
    }
  ],
  "education": [
    {
      "degree": "",
      "institution": "",
      "year": "",
      "gpa": "",
      "details": ""
    }
  ],
  "projects": [
    {
      "name": "",
      "technologies": "",
      "url": "",
      "duration": "",
      "description": ""
    }
  ],
  "certifications": [
    {
      "name": "",
      "issuer": "",
      "date": "",
      "credential_url": ""
    }
  ],
  "achievements": [],
  "additional_sections": [
    {
      "title": "",
      "content": ""
    }
  ]
}
`;

  const completion = await groq.chat.completions.create({
    model: GROQ_MODEL,
    temperature: 0,
    max_tokens: 8192,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content:
          "You are a deterministic, high-precision resume parser. Extract exact structured JSON from the resume without omitting, altering, or inventing any information. Return valid JSON only.",
      },
      {
        role: "user",
        content: prompt,
      },
    ],
  });

  const rawContent = completion.choices[0]?.message?.content;
  if (!rawContent) return null;

  const cleaned = rawContent
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    return JSON.parse(repairTruncatedJSON(cleaned));
  }
}

function filterDuplicateAdditionalSections(
  extras: AdditionalSectionEntry[],
  structured: {
    summary: string;
    work_experience: WorkExperienceEntry[];
    projects: ProjectEntry[];
    education: EducationEntry[];
    certifications: CertificationEntry[];
    achievements: string[];
  }
): AdditionalSectionEntry[] {
  if (!extras.length) return [];

  const norm = (v: string) =>
    v
      .replace(/^[•\-*▪▫‣●◦>\s]+/, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();

  const structuredCorpus = norm(
    [
      structured.summary,
      ...structured.work_experience.flatMap((w) => [w.position, w.company, w.duration, w.location, w.description]),
      ...structured.projects.flatMap((p) => [p.name, p.technologies, p.duration, p.description]),
      ...structured.education.flatMap((e) => [e.degree, e.institution, e.year, e.gpa, e.details]),
      ...structured.certifications.flatMap((c) => [c.name, c.issuer, c.date]),
      ...structured.achievements,
    ]
      .filter(Boolean)
      .join("\n")
  );

  const structuredTitles = new Set(
    [
      ...structured.education.flatMap((e) => [e.degree, e.institution]),
      ...structured.projects.map((p) => p.name),
      ...structured.work_experience.flatMap((w) => [w.position, w.company]),
      ...structured.certifications.map((c) => c.name),
    ]
      .map((s) => norm(s || ""))
      .filter((s) => s.length >= 4)
  );

  return extras.filter((sec) => {
    const titleNorm = norm(sec.title || "");
    if (!titleNorm || !sec.content?.trim()) return false;
    if (structuredTitles.has(titleNorm) || NON_SECTION_ALL_CAPS_RE.test(sec.title)) {
      // Check if content overlaps structured entries
      const lines = sec.content
        .split(/\r?\n/)
        .map(norm)
        .filter((l) => l.length >= 10);
      if (lines.length === 0) return false;
      const matches = lines.filter((l) => structuredCorpus.includes(l)).length;
      if (matches >= 1) return false;
    }

    const contentLines = sec.content
      .split(/\r?\n/)
      .map(norm)
      .filter((l) => l.length >= 12);
    if (contentLines.length > 0 && structuredCorpus) {
      const overlapCount = contentLines.filter((l) => structuredCorpus.includes(l)).length;
      if (overlapCount >= 2 && overlapCount / contentLines.length >= 0.3) {
        return false;
      }
    }
    return true;
  });
}

export async function parseResumeText(
  rawText: string,
  fileName?: string
): Promise<ParsedResumeData> {
  const fallback = buildDeterministicFallback(rawText, fileName);

  let aiData: Record<string, any> | null = null;
  try {
    aiData = await parseWithGroq(rawText);
  } catch (err) {
    console.warn("Groq structured resume parsing failed, using deterministic fallback:", err);
  }

  if (!aiData || typeof aiData !== "object") {
    return fallback;
  }

  const aiPd = aiData.personal_details && typeof aiData.personal_details === "object"
    ? aiData.personal_details
    : {};
  const fbPd = fallback.personal_details;

  const personal_details: PersonalDetails = {
    full_name: cleanString(aiPd.full_name) || fbPd.full_name,
    email: cleanString(aiPd.email) || fbPd.email,
    phone: cleanString(aiPd.phone) || fbPd.phone,
    location: cleanString(aiPd.location) || fbPd.location,
    linkedin: cleanString(aiPd.linkedin) || fbPd.linkedin,
    github: cleanString(aiPd.github) || fbPd.github,
    portfolio: cleanString(aiPd.portfolio) || fbPd.portfolio,
    other_links: cleanStringArray([
      ...(Array.isArray(aiPd.other_links) ? aiPd.other_links : []),
      ...fbPd.other_links,
    ]).filter(
      (link) =>
        link !== cleanString(aiPd.linkedin) &&
        link !== cleanString(aiPd.github) &&
        link !== cleanString(aiPd.portfolio)
    ),
  };

  const skill_categories: SkillCategoryEntry[] = Array.isArray(aiData.skill_categories)
    ? aiData.skill_categories
        .map((c: any) => ({
          category: cleanString(c?.category),
          items: cleanStringArray(c?.items),
        }))
        .filter((c: SkillCategoryEntry) => c.items.length > 0)
    : [];

  const skillsFromCategories = skill_categories.flatMap((c) => c.items);
  const aiSkills = cleanStringArray([
    ...(Array.isArray(aiData.skills) ? aiData.skills : []),
    ...skillsFromCategories,
  ]);
  const skills = aiSkills.length > 0 ? aiSkills : fallback.skills;

  const work_experience: WorkExperienceEntry[] = Array.isArray(aiData.work_experience)
    ? aiData.work_experience
        .map((w: any) => ({
          position: cleanString(w?.position || w?.role || w?.title),
          company: cleanString(w?.company || w?.employer),
          duration: cleanString(w?.duration || w?.dates),
          location: cleanString(w?.location),
          description: normalizeDescriptionBullets(w?.description || w?.responsibilities),
        }))
        .filter(
          (w: WorkExperienceEntry) =>
            w.position || w.company || w.description
        )
    : [];

  const education: EducationEntry[] = Array.isArray(aiData.education)
    ? aiData.education
        .map((e: any) => ({
          degree: cleanString(e?.degree || e?.title),
          institution: cleanString(e?.institution || e?.school || e?.college),
          year: cleanString(e?.year || e?.duration || e?.dates),
          gpa: cleanString(e?.gpa || e?.score || e?.grade),
          details: cleanString(e?.details),
        }))
        .filter((e: EducationEntry) => e.degree || e.institution)
    : [];

  const projects: ProjectEntry[] = Array.isArray(aiData.projects)
    ? aiData.projects
        .map((p: any) => ({
          name: cleanString(p?.name || p?.title),
          technologies: Array.isArray(p?.technologies)
            ? p.technologies.map((t: any) => String(t).trim()).filter(Boolean).join(", ")
            : cleanString(p?.technologies || p?.techStack),
          url: cleanString(p?.url || p?.link),
          duration: cleanString(p?.duration || p?.dates),
          description: normalizeDescriptionBullets(p?.description),
        }))
        .filter((p: ProjectEntry) => p.name || p.description)
    : [];

  const certifications: CertificationEntry[] = Array.isArray(aiData.certifications)
    ? aiData.certifications
        .map((c: any) =>
          typeof c === "string"
            ? { name: c.trim(), issuer: "", date: "", credential_url: "" }
            : {
                name: cleanString(c?.name || c?.title || c?.course_name),
                issuer: cleanString(c?.issuer || c?.organization),
                date: cleanString(c?.date || c?.year || c?.issue_date),
                credential_url: cleanString(c?.credential_url || c?.url),
              }
        )
        .filter((c: CertificationEntry) => c.name)
    : [];

  const achievements: string[] = cleanStringArray(aiData.achievements);

  const additional_sections: AdditionalSectionEntry[] = Array.isArray(
    aiData.additional_sections
  )
    ? aiData.additional_sections
        .map((s: any) => ({
          title: cleanString(s?.title),
          content: cleanString(s?.content),
        }))
        .filter((s: AdditionalSectionEntry) => s.title && s.content)
    : [];

  // Ensure deterministic fallback sections aren't silently dropped if AI missed an entire category
  const finalWorkExp =
    work_experience.length > 0 ? work_experience : fallback.work_experience;
  const finalEducation = education.length > 0 ? education : fallback.education;
  const finalProjects = projects.length > 0 ? projects : fallback.projects;
  const finalCerts =
    certifications.length > 0 ? certifications : fallback.certifications;
  const finalAchievements =
    achievements.length > 0 ? achievements : fallback.achievements;

  const extraTitlesLower = new Set(
    additional_sections.map((s) => s.title.toLowerCase())
  );
  for (const fbExtra of fallback.additional_sections) {
    if (!extraTitlesLower.has(fbExtra.title.toLowerCase())) {
      additional_sections.push(fbExtra);
    }
  }

  const dedupedAdditionalSections = filterDuplicateAdditionalSections(additional_sections, {
    summary: cleanString(aiData.summary) || fallback.summary,
    work_experience: finalWorkExp,
    projects: finalProjects,
    education: finalEducation,
    certifications: finalCerts,
    achievements: finalAchievements,
  });

  const rawExp = Number(aiData.total_experience);
  const total_experience =
    Number.isFinite(rawExp) && rawExp > 0 ? Math.round(rawExp * 10) / 10 : 0;

  const job_title =
    cleanString(aiData.job_title) || finalWorkExp[0]?.position || "";
  const latest_company_name =
    cleanString(aiData.latest_company_name) || finalWorkExp[0]?.company || "";
  const summary = cleanString(aiData.summary) || fallback.summary;
  const contact_info = buildContactInfoString(personal_details);

  const parsed: ParsedResumeData = {
    personal_details,
    contact_info,
    job_title,
    latest_company_name,
    total_experience,
    summary,
    skills,
    skill_categories:
      skill_categories.length > 0 ? skill_categories : fallback.skill_categories,
    work_experience: finalWorkExp,
    education: finalEducation,
    projects: finalProjects,
    certifications: finalCerts,
    achievements: finalAchievements,
    additional_sections: dedupedAdditionalSections,
    sections: [],
  };

  parsed.sections = buildSectionsFromParsedResume(parsed);
  return parsed;
}
