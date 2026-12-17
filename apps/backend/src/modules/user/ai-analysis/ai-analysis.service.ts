import { Types } from "mongoose";
import { groq, GROQ_MODEL } from "../../../config/groq.config";
import { extractResumeText } from "../../../services/pdf-parser.service";
import {
  buildSectionsFromParsedResume,
  parseResumeText,
  repairTruncatedJSON,
  type ParsedResumeData,
} from "../../../services/resume-parser.service";
import { AiAnalysis } from "./ai-analysis.model";
import "./match-level.model";
import { JobResume } from "../resume/resume.model";
import { updateResume, uploadAndCreateResume } from "../resume/resume.service";

export interface AIAnalysisOutput {
  id: string;
  jobResumeId?: string;
  selectedTemplateId?: string;
  score: number;
  matchLevel: string;
  appliedSuggestionIds?: number[];
  workingPoints: string[];
  keywords: {
    matched: string[];
    partial: string[];
    missing: string[];
  };
  gaps: Array<{
    area: string;
    severity: "high" | "medium" | "low";
    detail: string;
  }>;
  suggestions: Array<{
    id: number;
    text: string;
    impact: "high" | "medium" | "low";
    category: string;
  }>;
  resumeSections: Array<{
    title: string;
    isHeader?: boolean;
    content: string;
    highlights?: string[];
  }>;
  parsedResume?: any;
  resumeFileName: string;
  jobDescription?: string;
  createdAt: string;
}

export function formatSectionContentWithBullets(lines: string[]): string {
  const result: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Remove any existing bullet or list characters: •, -, *, o, ▪, ▫, –, —, >
    const cleanLine = line.replace(/^[•\-\*o▪▫–—>]\s*/, "").trim();
    if (!cleanLine) continue;

    // Check if line contains multiple sentences (e.g. ended with . ! ? followed by space and capital letter or number)
    const sentences = cleanLine
      .split(/(?<=[.!?])\s+(?=[A-Z0-9])/g)
      .map((s) => s.trim())
      .filter(Boolean);

    if (sentences.length > 1) {
      for (const sentence of sentences) {
        result.push(`• ${sentence}`);
      }
    } else {
      result.push(`• ${cleanLine}`);
    }
  }

  return result.join("\n");
}

export function parseResumeSectionsFromRawText(
  rawText: string,
  fallbackFileName: string,
  matchedKeywords: string[] = [],
): Array<{ title: string; isHeader?: boolean; content: string; highlights?: string[] }> {
  const sections: Array<{
    title: string;
    isHeader?: boolean;
    content: string;
    highlights?: string[];
  }> = [];

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return [
      {
        title: fallbackFileName.replace(/\.[^/.]+$/, ""),
        isHeader: true,
        content: "Email and contact details extracted from uploaded document.",
      },
    ];
  }

  // Section Heading matchers
  const SECTION_HEADINGS_DEF = [
    {
      regex: /^(?:PROFESSIONAL\s+|EXECUTIVE\s+|CAREER\s+)?(?:SUMMARY|PROFILE|OBJECTIVE|BIO|ABOUT\s+ME|OVERVIEW)$/i,
      title: "Summary",
    },
    {
      regex: /^(?:TECHNICAL\s+|CORE\s+|KEY\s+|IT\s+)?(?:SKILLS|COMPETENCIES|TECHNOLOGIES|TECH\s+STACK|EXPERTISE|TOOLING|TOOLS|AREAS\s+OF\s+EXPERTISE)$/i,
      title: "Technical Skills",
    },
    {
      regex: /^(?:WORK\s+|PROFESSIONAL\s+|EMPLOYMENT\s+|CAREER\s+|RELEVANT\s+)?(?:EXPERIENCE|HISTORY|BACKGROUND|INTERNSHIPS?)$/i,
      title: "Work Experience",
    },
    {
      regex: /^(?:KEY\s+|ACADEMIC\s+|FEATURED\s+|TECHNICAL\s+|SELECTED\s+|CAPSTONE\s+)?PROJECTS?$/i,
      title: "Projects",
    },
    {
      regex: /^(?:EDUCATION|ACADEMIC\s+BACKGROUND|EDUCATIONAL\s+QUALIFICATIONS|ACADEMIC\s+QUALIFICATIONS|QUALIFICATIONS|ACADEMICS|EDUCATION\s+&\s+TRAINING)$/i,
      title: "Education",
    },
    {
      regex: /^(?:CERTIFICATIONS?|CERTIFICATES?|LICENSES?\s+&\s+CERTIFICATIONS?|COURSES?|TRAINING|CREDENTIALS)$/i,
      title: "Certifications",
    },
    {
      regex: /^(?:HONORS?\s+&\s+)?(?:AWARDS?|ACHIEVEMENTS?|ACCOMPLISHMENTS?|KEY\s+HIGHLIGHTS|RECOGNITIONS?)$/i,
      title: "Achievements & Awards",
    },
    {
      regex: /^(?:PUBLICATIONS?|RESEARCH\s+PAPERS?|PATENTS?|CONFERENCES?)$/i,
      title: "Publications & Research",
    },
    {
      regex: /^(?:LANGUAGES?|KNOWN\s+LANGUAGES?|LANGUAGE\s+PROFICIENCIES?)$/i,
      title: "Languages",
    },
    {
      regex: /^(?:EXTRACURRICULAR\s+ACTIVITIES?|VOLUNTEER(?:ING)?|LEADERSHIP|ACTIVITIES|INTERESTS?|HOBBIES?|DECLARATION|ADDITIONAL\s+INFORMATION)$/i,
      title: "Additional Information",
    },
  ];

  function detectHeading(line: string): string | null {
    const clean = line
      .replace(/^[•\-*▪▫‣●◦>\s]+/, "")
      .replace(/[:\-–—\s]+$/, "")
      .trim();
    if (!clean || clean.length > 55) return null;
    if (clean.includes("@") || clean.includes("http") || clean.includes(".com")) return null;

    // 1. Exact or keyword match from definitions
    for (const def of SECTION_HEADINGS_DEF) {
      if (def.regex.test(clean)) return def.title;
    }

    // 2. Contains major heading words
    if (/^(?=.*(?:skills?|technolog)).*$/i.test(clean)) return "Technical Skills";
    if (/^(?=.*(?:experience|employment|work\s*history)).*$/i.test(clean)) return "Work Experience";
    if (/^(?=.*projects?).*$/i.test(clean)) return "Projects";
    if (/^(?=.*(?:education|academic|qualifications)).*$/i.test(clean)) return "Education";
    if (/^(?=.*(?:certificat|license|courses?)).*$/i.test(clean)) return "Certifications";
    if (/^(?=.*(?:awards?|achievements?|honors?)).*$/i.test(clean)) return "Achievements & Awards";

    // 3. Short standalone ALL CAPS line that looks like a custom heading (excluding degree/school/sub-labels)
    if (
      clean.length >= 3 &&
      clean.length <= 40 &&
      clean === clean.toUpperCase() &&
      /^[A-Z0-9\s&/\-]+$/.test(clean) &&
      clean.split(/\s+/).length <= 4 &&
      !/\b(?:CERTIFICATE|BACHELOR|MASTER|DIPLOMA|DEGREE|SSC|HSC|CBSE|ICSE|UNIVERSITY|COLLEGE|INSTITUTE|SCHOOL|BOARD|TECH\s+STACK|KEY\s+CONTRIBUTIONS|DESCRIPTION|SAAS)\b/i.test(clean) &&
      !clean.match(/\b(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|\d{4})\b/)
    ) {
      return clean;
    }

    return null;
  }

  // 1. Find the first section heading line
  let firstHeadingIdx = -1;
  let firstHeadingTitle = "";
  for (let i = 0; i < lines.length; i++) {
    const h = detectHeading(lines[i]);
    if (h) {
      firstHeadingIdx = i;
      firstHeadingTitle = h;
      break;
    }
  }

  // If no heading was found anywhere in the resume, treat line 0 as header, and rest as Experience & Details
  const headerLinesCount = firstHeadingIdx !== -1 ? firstHeadingIdx : Math.min(3, lines.length);
  const headerLines = lines.slice(0, headerLinesCount);

  // Extract Candidate Name from header lines
  let candidateName = "";
  for (const line of headerLines) {
    if (
      !line.includes("@") &&
      !line.includes("http") &&
      !line.includes(".com") &&
      !line.match(/\d{4,}/) &&
      line.length >= 2 &&
      line.length < 50
    ) {
      candidateName = line.replace(/^[•\-\s|]+/, "").trim();
      break;
    }
  }

  if (!candidateName) {
    candidateName = fallbackFileName
      .replace(/\.[^/.]+$/, "")
      .replace(/[-_]/g, " ")
      .trim();
  }

  // Remaining header lines form contact info
  const contactLines = headerLines.filter((l) => l !== candidateName);
  const contactInfo =
    contactLines.length > 0
      ? contactLines.join(" · ")
      : "Contact details extracted from uploaded resume.";

  sections.push({
    title: candidateName,
    isHeader: true,
    content: contactInfo,
  });

  // 2. Parse all subsequent sections without losing ANY lines
  const startIdx = firstHeadingIdx !== -1 ? firstHeadingIdx : headerLinesCount;
  let currentTitle = firstHeadingTitle || "Overview";
  let currentLines: string[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i];

    // If we're at the exact first heading line itself, skip heading text and collect lines
    if (i === firstHeadingIdx) {
      continue;
    }

    const heading = detectHeading(line);
    if (heading) {
      // Save previous section if it has lines
      if (currentLines.length > 0) {
        sections.push({
          title: currentTitle,
          content: formatSectionContentWithBullets(currentLines),
          highlights: matchedKeywords,
        });
        currentLines = [];
      }
      currentTitle = heading;
    } else {
      currentLines.push(line);
    }
  }

  if (currentLines.length > 0) {
    sections.push({
      title: currentTitle,
      content: formatSectionContentWithBullets(currentLines),
      highlights: matchedKeywords,
    });
  }

  return sections;
}

function buildParsedResumeViewFromDoc(
  jr: any,
  sections: Array<{ title: string; isHeader?: boolean; content: string; highlights?: string[] }>,
  rawText: string
) {
  const pd: ParsedResumeData | null = jr?.parsed_data || null;
  const candidateName = jr?.candidate_name || pd?.personal_details?.full_name || "";
  const contactInfo = jr?.contact_info || pd?.contact_info || "";
  const personalDetails = jr?.personal_details || pd?.personal_details || null;
  const jobTitle = jr?.job_title || pd?.job_title || "";
  const latestCompanyName = jr?.latest_company_name || pd?.latest_company_name || "";
  const totalExperienceYears =
    typeof jr?.total_experience === "number"
      ? jr.total_experience
      : pd?.total_experience || 0;
  const summary = jr?.resume_summary || pd?.summary || "";
  const skills =
    Array.isArray(jr?.skills) && jr.skills.length > 0 ? jr.skills : pd?.skills || [];
  const skillCategories = pd?.skill_categories || [];
  const workExperience =
    Array.isArray(jr?.work_experience) && jr.work_experience.length > 0
      ? jr.work_experience
      : pd?.work_experience || [];
  const education =
    Array.isArray(jr?.education) && jr.education.length > 0
      ? jr.education
      : pd?.education || [];
  const projects =
    Array.isArray(jr?.projects) && jr.projects.length > 0
      ? jr.projects
      : pd?.projects || [];
  const certifications =
    Array.isArray(jr?.certifications) && jr.certifications.length > 0
      ? jr.certifications
      : pd?.certifications || [];
  const achievements =
    Array.isArray(jr?.achievements) && jr.achievements.length > 0
      ? jr.achievements
      : pd?.achievements || [];
  const rawAdditionalSections = pd?.additional_sections || [];
  const normExtraStr = (v: unknown) =>
    String(v || "")
      .replace(/^[•\-*▪▫‣●◦>\s]+/, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  const structuredTextCorpus = normExtraStr(
    [
      summary,
      ...workExperience.flatMap((w: any) => [w?.position, w?.company, w?.duration, w?.description]),
      ...projects.flatMap((p: any) => [p?.name, p?.technologies, p?.duration, p?.description]),
      ...education.flatMap((e: any) => [e?.degree, e?.institution, e?.year, e?.gpa, e?.details]),
      ...certifications.flatMap((c: any) => [c?.name, c?.issuer, c?.date]),
      ...achievements,
    ]
      .filter(Boolean)
      .join("\n")
  );
  const additionalSections = rawAdditionalSections.filter((sec: any) => {
    const content = String(sec?.content || "").trim();
    if (!sec?.title || !content) return false;
    const lines = content
      .split(/\r?\n/)
      .map(normExtraStr)
      .filter((l) => l.length >= 12);
    if (lines.length > 0 && structuredTextCorpus) {
      const overlap = lines.filter((l) => structuredTextCorpus.includes(l)).length;
      if (overlap >= 2 && overlap / lines.length >= 0.3) return false;
    }
    return true;
  });

  return {
    // Exact ParsedResumeRecord fields used by ParsedResumePreviewModal
    _id: jr?._id?.toString(),
    selected_template_id: jr?.selected_template_id || "",
    resume_title: jr?.resume_title || "",
    file_name: jr?.file_name || "",
    candidate_name: candidateName,
    job_title: jobTitle,
    contact_info: contactInfo,
    personal_details: personalDetails,
    resume_summary: summary,
    skills,
    work_experience: workExperience,
    projects,
    education,
    certifications,
    achievements,
    resume_sections:
      Array.isArray(jr?.resume_sections) && jr.resume_sections.length > 0
        ? jr.resume_sections
        : sections,
    parsed_data: pd || {
      personal_details: personalDetails,
      contact_info: contactInfo,
      job_title: jobTitle,
      latest_company_name: latestCompanyName,
      total_experience: totalExperienceYears,
      summary,
      skills,
      skill_categories: skillCategories,
      work_experience: workExperience,
      education,
      projects,
      certifications,
      achievements,
      additional_sections: additionalSections,
      sections,
    },
    // Backward-compatible camelCase fields for Resume Editor & ATS Analysis
    candidateName,
    contactInfo,
    personalDetails,
    jobTitle,
    latestCompanyName,
    totalExperienceYears,
    summary,
    skillCategories,
    workExperience,
    additionalSections,
    sections,
    rawText,
  };
}

export async function analyzeJdAndResume(
  fileOrInput:
    | Express.Multer.File
    | { file?: Express.Multer.File; resumeId?: string },
  jobDescription: string,
  userId?: string,
): Promise<AIAnalysisOutput> {
  const inputFile =
    "originalname" in fileOrInput ? fileOrInput : fileOrInput.file;
  const requestedResumeId =
    "originalname" in fileOrInput ? undefined : fileOrInput.resumeId;

  const userObjectId =
    userId && Types.ObjectId.isValid(userId)
      ? new Types.ObjectId(userId)
      : undefined;

  let jobResumeDoc: any = null;

  // 1. Reuse already pre-parsed resume from MongoDB when resumeId is provided
  if (requestedResumeId && Types.ObjectId.isValid(requestedResumeId) && userObjectId) {
    jobResumeDoc = await JobResume.findOne({
      _id: new Types.ObjectId(requestedResumeId),
      user_id: userObjectId,
    });
  }

  // 2. Otherwise pre-parse / deduplicate using uploadAndCreateResume
  if (!jobResumeDoc && inputFile && userId && Types.ObjectId.isValid(userId)) {
    const { resume } = await uploadAndCreateResume(userId, inputFile);
    jobResumeDoc = await JobResume.findById(resume._id);
  }

  let resumeText = jobResumeDoc?.resume_raw_text || "";
  const resumeFileName =
    jobResumeDoc?.file_name || inputFile?.originalname || "Resume";

  if (!resumeText && inputFile) {
    resumeText = await extractResumeText(inputFile);
  }

  if (!resumeText || resumeText.trim().length < 15) {
    throw new Error("Could not find parsed resume content. Please re-upload your resume.");
  }

  // Ensure structured parsed_data exists on the JobResume document (for legacy docs)
  let parsedData: ParsedResumeData | null = jobResumeDoc?.parsed_data || null;
  if (!parsedData) {
    parsedData = await parseResumeText(resumeText, resumeFileName);
    if (jobResumeDoc) {
      jobResumeDoc.candidate_name = parsedData.personal_details.full_name;
      jobResumeDoc.contact_info = parsedData.contact_info;
      jobResumeDoc.personal_details = parsedData.personal_details;
      jobResumeDoc.job_title = jobResumeDoc.job_title || parsedData.job_title;
      jobResumeDoc.latest_company_name =
        jobResumeDoc.latest_company_name || parsedData.latest_company_name;
      jobResumeDoc.total_experience =
        jobResumeDoc.total_experience || parsedData.total_experience;
      jobResumeDoc.resume_summary =
        jobResumeDoc.resume_summary || parsedData.summary;
      jobResumeDoc.skills =
        Array.isArray(jobResumeDoc.skills) && jobResumeDoc.skills.length > 0
          ? jobResumeDoc.skills
          : parsedData.skills;
      jobResumeDoc.work_experience =
        Array.isArray(jobResumeDoc.work_experience) &&
          jobResumeDoc.work_experience.length > 0
          ? jobResumeDoc.work_experience
          : parsedData.work_experience;
      jobResumeDoc.education =
        Array.isArray(jobResumeDoc.education) && jobResumeDoc.education.length > 0
          ? jobResumeDoc.education
          : parsedData.education;
      jobResumeDoc.projects =
        Array.isArray(jobResumeDoc.projects) && jobResumeDoc.projects.length > 0
          ? jobResumeDoc.projects
          : parsedData.projects;
      jobResumeDoc.certifications =
        Array.isArray(jobResumeDoc.certifications) &&
          jobResumeDoc.certifications.length > 0
          ? jobResumeDoc.certifications
          : parsedData.certifications;
      jobResumeDoc.achievements =
        Array.isArray(jobResumeDoc.achievements) &&
          jobResumeDoc.achievements.length > 0
          ? jobResumeDoc.achievements
          : parsedData.achievements;
      jobResumeDoc.resume_sections = parsedData.sections;
      jobResumeDoc.parsed_data = parsedData;
      jobResumeDoc.is_parsed = true;
      jobResumeDoc.parsed_at = new Date();
    }
  }

  // 3. Run JD vs Resume AI matching analysis (reusing pre-parsed resume content)
  const prompt = `
You are an expert ATS & AI Resume Analyst.
Perform a thorough, accurate, evidence-based analysis of the candidate's real resume against the target job description.
Base every point strictly on actual skills, projects, tools, metrics, and experience present in the resume vs requirements in the job description.

TARGET JOB DESCRIPTION:
"""
${jobDescription}
"""

CANDIDATE RESUME TEXT:
"""
${resumeText}
"""

STRICT COUNT REQUIREMENTS:
- "working_points" MUST contain EXACTLY 5 distinct, strong bullet points citing specific matching skills, projects, or experience from the resume.
- "gaps" MUST contain EXACTLY 5 distinct skill, tool, domain, or depth gaps between the JD and the resume.
- "suggestions" MUST contain EXACTLY 5 distinct, quantified, actionable resume bullet recommendations tailored to the candidate's actual experience/projects and the JD (id 1 to 5).

Return a valid JSON object matching this EXACT schema:
{
  "match_score": <integer from 0 to 100 based on exact skills match and requirement depth>,
  "match_level": "<High Match if score >= 75, Moderate Match if score >= 50 and < 75, Low Match if score < 50>",
  "working_points": [
    "<working point 1 citing real resume strength matching JD>",
    "<working point 2>",
    "<working point 3>",
    "<working point 4>",
    "<working point 5>"
  ],
  "keywords": {
    "matched": ["<specific skills, tools, frameworks found in BOTH resume and JD>"],
    "partial": ["<skills implied or related but not fully matching JD depth>"],
    "missing": ["<skills or tools required in the JD but absent in the resume>"]
  },
  "gaps": [
    {
      "area": "<skill area 1, e.g. Cloud Infrastructure, System Design, Backend Depth, Testing>",
      "severity": "<high | medium | low>",
      "detail": "<specific explanation of gap relative to the JD>"
    },
    { "area": "<skill area 2>", "severity": "<high | medium | low>", "detail": "<detail 2>" },
    { "area": "<skill area 3>", "severity": "<high | medium | low>", "detail": "<detail 3>" },
    { "area": "<skill area 4>", "severity": "<high | medium | low>", "detail": "<detail 4>" },
    { "area": "<skill area 5>", "severity": "<high | medium | low>", "detail": "<detail 5>" }
  ],
  "suggestions": [
    {
      "id": 1,
      "section": "<Professional Summary | Work Experience | Projects | Skills | Education | Certifications>",
      "text": "<quantified, actionable resume bullet recommendation 1 tailored to this resume & JD>",
      "impact": "<high | medium | low>",
      "category": "<Impact | Keywords | Gaps | Leadership>"
    },
    { "id": 2, "section": "<target resume section>", "text": "<suggestion 2>", "impact": "<high | medium | low>", "category": "<Impact | Keywords | Gaps | Leadership>" },
    { "id": 3, "section": "<target resume section>", "text": "<suggestion 3>", "impact": "<high | medium | low>", "category": "<Impact | Keywords | Gaps | Leadership>" },
    { "id": 4, "section": "<target resume section>", "text": "<suggestion 4>", "impact": "<high | medium | low>", "category": "<Impact | Keywords | Gaps | Leadership>" },
    { "id": 5, "section": "<target resume section>", "text": "<suggestion 5>", "impact": "<high | medium | low>", "category": "<Impact | Keywords | Gaps | Leadership>" }
  ]
}

Return ONLY the JSON object without markdown fences.
`;

  let parsed: any = {};

  try {
    const completion = await groq.chat.completions.create({
      model: GROQ_MODEL,
      messages: [
        {
          role: "system",
          content:
            "You are a professional ATS and AI resume reviewer. Always respond with strict, valid JSON without Markdown code fences, and strictly obey array length requirements (exactly 5 working_points, 5 gaps, and 5 suggestions).",
        },
        {
          role: "user",
          content: prompt,
        },
      ],
      temperature: 0.2,
      response_format: { type: "json_object" },
      max_tokens: 6144,
    });

    const rawContent = completion.choices[0]?.message?.content || "{}";

    try {
      const cleaned = rawContent
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "")
        .trim();
      parsed = JSON.parse(cleaned);
    } catch {
      const repaired = repairTruncatedJSON(rawContent);
      parsed = JSON.parse(repaired);
    }
  } catch (err) {
    console.error("Groq AI analysis error:", err);
    parsed = {};
  }

  const normalizeWorkingPoints = (items: any[]): string[] =>
    items
      .filter((p: any) => typeof p === "string" && p.trim().length > 0)
      .map((p: string) => p.replace(/^[•\-*]\s*/, "").trim());

  const normalizeGaps = (items: any[]) =>
    items
      .filter((g: any) => g && (g.area || g.detail))
      .map((g: any) => ({
        area: String(g.area || "Skill Gap").trim(),
        severity: (["high", "medium", "low"].includes(String(g.severity).toLowerCase())
          ? String(g.severity).toLowerCase()
          : "medium") as "high" | "medium" | "low",
        detail: String(g.detail || "").trim(),
      }));

  const inferSuggestionSection = (rawSection: unknown, text: string): string => {
    const mapSection = (val: string): string => {
      const v = val.toLowerCase();
      if (/technical\s+skills|skills\s+list|skills\s+section/.test(v)) return "Skills";
      if (/professional\s+summary|summary\s+section/.test(v)) return "Professional Summary";
      if (/work\s+experience|experience\s+section/.test(v)) return "Work Experience";
      if (/projects?\s+section|projects?\s+list|project\s+impact/.test(v)) return "Projects";
      if (/summary|profile|headline|objective|about/.test(v)) return "Professional Summary";
      if (/skill|stack|technolog|framework|language|tool|librar/.test(v)) return "Skills";
      if (/project|portfolio|github|repo/.test(v)) return "Projects";
      if (/work|experience|intern|employment|career|role/.test(v)) return "Work Experience";
      if (/education|degree|university|college|academic|gpa/.test(v)) return "Education";
      if (/certif|license|credential/.test(v)) return "Certifications";
      if (/achiev|award|honor|accomplish/.test(v)) return "Achievements";
      return "";
    };
    if (typeof rawSection === "string" && rawSection.trim()) {
      const mapped = mapSection(rawSection);
      if (mapped) return mapped;
      return rawSection.trim();
    }
    return mapSection(text) || "Work Experience";
  };

  const normalizeSuggestions = (items: any[]) =>
    items
      .filter((s: any) => s && typeof s.text === "string" && s.text.trim().length > 0)
      .map((s: any, idx: number) => {
        const cleanText = cleanSuggestionText(String(s.text));
        return {
          id: idx + 1,
          section: inferSuggestionSection(s.section, cleanText),
          text: cleanText,
          impact: (["high", "medium", "low"].includes(String(s.impact).toLowerCase())
            ? String(s.impact).toLowerCase()
            : "medium") as "high" | "medium" | "low",
          category: String(s.category || "Impact").trim(),
        };
      })
      .filter((s) => s.text.length > 0);

  let workingPoints = Array.isArray(parsed.working_points)
    ? normalizeWorkingPoints(parsed.working_points)
    : [];

  let gaps = Array.isArray(parsed.gaps) ? normalizeGaps(parsed.gaps) : [];

  let suggestions = Array.isArray(parsed.suggestions)
    ? normalizeSuggestions(parsed.suggestions)
    : [];

  // If the AI returned fewer than 5 items for any section, request only the missing real items from Groq
  if (
    process.env.GROQ_API_KEY &&
    (workingPoints.length < 5 || gaps.length < 5 || suggestions.length < 5)
  ) {
    try {
      const needWorking = Math.max(0, 5 - workingPoints.length);
      const needGaps = Math.max(0, 5 - gaps.length);
      const needSuggestions = Math.max(0, 5 - suggestions.length);

      const completionPrompt = `
You previously started analyzing this resume against the job description. Provide ONLY the additional real, non-duplicate items needed so each section reaches 5 items total.
Base every item strictly on the real resume and job description below.

TARGET JOB DESCRIPTION:
"""
${jobDescription}
"""

CANDIDATE RESUME TEXT:
"""
${resumeText}
"""

EXISTING ITEMS (DO NOT DUPLICATE):
- working_points (${workingPoints.length}): ${JSON.stringify(workingPoints)}
- gaps (${gaps.length}): ${JSON.stringify(gaps)}
- suggestions (${suggestions.length}): ${JSON.stringify(suggestions)}

Return ONLY valid JSON:
{
  "additional_working_points": [<exactly ${needWorking} new specific working points>],
  "additional_gaps": [<exactly ${needGaps} new specific gap objects with {"area","severity","detail"}>],
  "additional_suggestions": [<exactly ${needSuggestions} new specific suggestion objects with {"section","text","impact","category"}>]
}
`;

      const fillRes = await groq.chat.completions.create({
        model: GROQ_MODEL,
        messages: [
          {
            role: "system",
            content:
              "You are an expert ATS resume analyst. Return strict JSON only with the exact requested counts.",
          },
          { role: "user", content: completionPrompt },
        ],
        temperature: 0.2,
        response_format: { type: "json_object" },
        max_tokens: 2048,
      });

      const fillRaw = fillRes.choices[0]?.message?.content || "{}";
      const fillParsed = JSON.parse(
        fillRaw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim()
      );

      if (needWorking > 0 && Array.isArray(fillParsed.additional_working_points)) {
        workingPoints = [
          ...workingPoints,
          ...normalizeWorkingPoints(fillParsed.additional_working_points),
        ];
      }
      if (needGaps > 0 && Array.isArray(fillParsed.additional_gaps)) {
        gaps = [...gaps, ...normalizeGaps(fillParsed.additional_gaps)];
      }
      if (needSuggestions > 0 && Array.isArray(fillParsed.additional_suggestions)) {
        suggestions = normalizeSuggestions([
          ...suggestions,
          ...normalizeSuggestions(fillParsed.additional_suggestions),
        ]);
      }
    } catch (fillErr) {
      console.warn("Could not complete 5-item AI analysis fill:", fillErr);
    }
  }

  workingPoints = workingPoints.slice(0, 5);
  gaps = gaps.slice(0, 5);
  suggestions = suggestions.slice(0, 5).map((s, idx) => ({ ...s, id: idx + 1 }));

  const score =
    typeof parsed.match_score === "number"
      ? Math.max(0, Math.min(100, Math.round(parsed.match_score)))
      : 75;

  const matchLevelStr =
    parsed.match_level ||
    (score >= 75 ? "High Match" : score >= 50 ? "Moderate Match" : "Low Match");

  const keywords = {
    matched: Array.isArray(parsed.keywords?.matched)
      ? parsed.keywords.matched.filter((k: any) => typeof k === "string")
      : [],
    partial: Array.isArray(parsed.keywords?.partial)
      ? parsed.keywords.partial.filter((k: any) => typeof k === "string")
      : [],
    missing: Array.isArray(parsed.keywords?.missing)
      ? parsed.keywords.missing.filter((k: any) => typeof k === "string")
      : [],
  };

  // Build canonical Resume Preview sections directly from the pre-parsed structured data
  const baseSections = parsedData
    ? buildSectionsFromParsedResume(parsedData, keywords.matched)
    : Array.isArray(jobResumeDoc?.resume_sections) &&
      jobResumeDoc.resume_sections.length > 0
      ? jobResumeDoc.resume_sections
      : parseResumeSectionsFromRawText(resumeText, resumeFileName, keywords.matched);

  const resumeSections = baseSections.map((sec: any) =>
    sec.isHeader
      ? sec
      : {
        ...sec,
        highlights: Array.from(
          new Set([...(sec.highlights || []), ...keywords.matched])
        ),
      }
  );

  // Persist updates to existing JobResume (never duplicate) and save AiAnalysis
  let analysisDocId = "";
  let jobResumeId = jobResumeDoc?._id?.toString() || "";

  try {
    if (jobResumeDoc) {
      jobResumeDoc.job_description_raw = jobDescription;
      await jobResumeDoc.save();
    } else {
      const rawJobTitle = (parsedData?.job_title || "").trim();
      const validJobTitle = /^(?:target\s*role|resume|n\/a|na|none|not\s*specified|untitled)$/i.test(rawJobTitle)
        ? ""
        : rawJobTitle;
      const createdJr = await JobResume.create({
        user_id: userObjectId,
        job_description_raw: jobDescription,
        resume_title: `${parsedData?.personal_details?.full_name ||
          resumeFileName.replace(/\.[^/.]+$/, "").trim() ||
          "Candidate"
          } - ${validJobTitle || "[Job Role]"} - [Company Name]`,
        resume_summary: parsedData?.summary || "",
        total_experience: parsedData?.total_experience || 0,
        job_title: parsedData?.job_title || "",
        latest_company_name: parsedData?.latest_company_name || "",
        candidate_name: parsedData?.personal_details?.full_name || "",
        contact_info: parsedData?.contact_info || "",
        personal_details: parsedData?.personal_details,
        resume_raw_text: resumeText,
        resume_sections: resumeSections,
        skills: parsedData?.skills || [],
        work_experience: parsedData?.work_experience || [],
        projects: parsedData?.projects || [],
        education: parsedData?.education || [],
        certifications: parsedData?.certifications || [],
        achievements: parsedData?.achievements || [],
        parsed_data: parsedData,
        file_name: resumeFileName,
        is_parsed: Boolean(parsedData),
        parsed_at: new Date(),
        ats_score: 0,
      });
      jobResumeDoc = createdJr;
      jobResumeId = createdJr._id.toString();
    }

    const parsedResumeSnapshot = buildParsedResumeViewFromDoc(
      jobResumeDoc,
      resumeSections,
      resumeText
    );

    const aiAnalysis = await AiAnalysis.create({
      user_id: userObjectId,
      job_resume_id: jobResumeDoc._id,
      match_score: score,
      base_match_score: score,
      match_level: matchLevelStr,
      working_points: workingPoints,
      matched_keywords: keywords.matched,
      missing_keywords: keywords.missing,
      partial_keywords: keywords.partial,
      base_matched_keywords: keywords.matched,
      base_missing_keywords: keywords.missing,
      base_partial_keywords: keywords.partial,
      applied_suggestion_ids: [],
      gaps,
      suggestions,
      parsed_resume: parsedResumeSnapshot,
      job_description: jobDescription,
      resume_file_name: resumeFileName,
    });

    analysisDocId = aiAnalysis._id.toString();

    return {
      id: analysisDocId,
      jobResumeId,
      score,
      matchLevel: matchLevelStr,
      appliedSuggestionIds: [],
      workingPoints,
      keywords,
      gaps,
      suggestions,
      resumeSections,
      parsedResume: parsedResumeSnapshot,
      resumeFileName,
      jobDescription,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    console.error("Failed to persist resume preview to MongoDB:", err);
  }

  return {
    id: analysisDocId,
    jobResumeId,
    selectedTemplateId: jobResumeDoc?.selected_template_id || "",
    score,
    matchLevel: matchLevelStr,
    workingPoints,
    keywords,
    gaps,
    suggestions,
    resumeSections,
    parsedResume: buildParsedResumeViewFromDoc(
      jobResumeDoc || { parsed_data: parsedData },
      resumeSections,
      resumeText
    ),
    resumeFileName,
    jobDescription,
    createdAt: new Date().toISOString(),
  };
}

export async function getLatestAnalysis(userId?: string): Promise<AIAnalysisOutput | null> {
  if (!userId || !Types.ObjectId.isValid(userId)) {
    return null;
  }
  const query = { user_id: new Types.ObjectId(userId), is_cleared: { $ne: true } };
  const doc: any = await AiAnalysis.findOne(query)
    .sort({ created_at: -1 })
    .populate("match_level_id");

  if (!doc) return null;

  const matchedKeywords = Array.isArray(doc.matched_keywords) ? doc.matched_keywords : [];
  const jr: any = doc.job_resume_id
    ? await JobResume.findById(doc.job_resume_id).lean()
    : null;

  let sections: any[] = [];
  if (jr?.parsed_data) {
    const cleanedPd = {
      ...jr.parsed_data,
      additional_sections: (() => {
        const rawExtras = Array.isArray(jr.parsed_data.additional_sections)
          ? jr.parsed_data.additional_sections
          : [];
        if (rawExtras.length === 0) return [];
        const normStr = (v: unknown) =>
          String(v || "")
            .replace(/^[•\-*▪▫‣●◦>\s]+/, "")
            .replace(/\s+/g, " ")
            .trim()
            .toLowerCase();
        const corpus = normStr(
          [
            jr.resume_summary || jr.parsed_data.summary,
            ...(jr.work_experience || jr.parsed_data.work_experience || []).flatMap((w: any) => [
              w?.position,
              w?.company,
              w?.description,
            ]),
            ...(jr.projects || jr.parsed_data.projects || []).flatMap((p: any) => [
              p?.name,
              p?.technologies,
              p?.description,
            ]),
            ...(jr.education || jr.parsed_data.education || []).flatMap((e: any) => [
              e?.degree,
              e?.institution,
              e?.details,
            ]),
          ]
            .filter(Boolean)
            .join("\n")
        );
        return rawExtras.filter((sec: any) => {
          const lines = String(sec?.content || "")
            .split(/\r?\n/)
            .map(normStr)
            .filter((l) => l.length >= 12);
          if (lines.length === 0 || !corpus) return Boolean(sec?.title && sec?.content);
          const overlap = lines.filter((l) => corpus.includes(l)).length;
          return !(overlap >= 2 && overlap / lines.length >= 0.3);
        });
      })(),
    };
    sections = buildSectionsFromParsedResume(cleanedPd, matchedKeywords);
  } else if (
    Array.isArray(doc.parsed_resume?.sections) &&
    doc.parsed_resume.sections.length > 0
  ) {
    sections = doc.parsed_resume.sections;
  } else if (Array.isArray(jr?.resume_sections) && jr.resume_sections.length > 0) {
    sections = jr.resume_sections;
  } else {
    const rawText = doc.parsed_resume?.rawText || jr?.resume_raw_text || "";
    if (rawText && rawText.length > 50) {
      sections = parseResumeSectionsFromRawText(
        rawText,
        doc.resume_file_name || jr?.file_name || "Resume",
        matchedKeywords
      );
    }
  }

  const rawText = doc.parsed_resume?.rawText || jr?.resume_raw_text || "";
  const parsedResume = jr
    ? buildParsedResumeViewFromDoc(jr, sections, rawText)
    : doc.parsed_resume || null;

  return {
    id: doc._id.toString(),
    jobResumeId: doc.job_resume_id?.toString(),
    selectedTemplateId: jr?.selected_template_id || "",
    score: typeof doc.match_score === "number" ? doc.match_score : 0,
    matchLevel:
      doc.match_level ||
      doc.match_level_id?.name ||
      (doc.match_score >= 80 ? "High Match" : doc.match_score >= 60 ? "Good Match" : "Moderate Match"),
    appliedSuggestionIds: Array.isArray(doc.applied_suggestion_ids)
      ? doc.applied_suggestion_ids.filter((id: any) => typeof id === "number")
      : [],
    workingPoints: Array.isArray(doc.working_points) ? doc.working_points : [],
    keywords: {
      matched: Array.isArray(doc.matched_keywords) ? doc.matched_keywords : [],
      partial: Array.isArray(doc.partial_keywords) ? doc.partial_keywords : [],
      missing: Array.isArray(doc.missing_keywords) ? doc.missing_keywords : [],
    },
    gaps: Array.isArray(doc.gaps) ? doc.gaps : [],
    suggestions: Array.isArray(doc.suggestions) ? doc.suggestions : [],
    parsedResume,
    resumeSections: sections,
    resumeFileName: doc.resume_file_name || jr?.file_name || "Resume_Analyzed.pdf",
    jobDescription: doc.job_description || jr?.job_description_raw || "",
    createdAt: doc.created_at?.toISOString() || new Date().toISOString(),
  };
}

export async function clearLatestAnalysis(userId?: string): Promise<void> {
  if (!userId || !Types.ObjectId.isValid(userId)) {
    return;
  }
  const userObjectId = new Types.ObjectId(userId);
  await Promise.all([
    AiAnalysis.updateMany(
      { user_id: userObjectId, is_cleared: { $ne: true } },
      { $set: { is_cleared: true } }
    ),
    JobResume.updateMany(
      { user_id: userObjectId, job_description_raw: { $exists: true, $ne: "" } },
      { $set: { job_description_raw: "" } }
    ),
  ]);
}

function stripLeadingBracketTag(text: string): string {
  return String(text || "")
    .replace(/^(?:\[\s*[^\]]+\s*\]\s*)+/g, "")
    .trim();
}

function cleanSuggestionText(text: string): string {
  const trimmed = String(text || "").trim();
  const bulletMatch = trimmed.match(/^([•\-*]\s*)/);
  const body = bulletMatch ? trimmed.slice(bulletMatch[0].length) : trimmed;
  const stripped = stripLeadingBracketTag(body);
  return bulletMatch ? `${bulletMatch[1]}${stripped}`.trim() : stripped;
}

export interface EditorSuggestionItem {
  id: number;
  section: string;
  type: "Impact" | "Keywords" | "Action Verbs" | "Alignment" | "ATS Clarity";
  original: string;
  suggested: string;
  impact: "high" | "medium" | "low";
}

function collectEditableResumeSnippets(
  parsedResume: any,
  sections: Array<{ title: string; isHeader?: boolean; content: string }>
): Array<{ section: string; text: string }> {
  const snippets: Array<{ section: string; text: string }> = [];
  const seen = new Set<string>();

  const pushSnippet = (section: string, raw: string) => {
    const clean = raw.trim();
    if (clean.length < 15) return;
    if (/^technologies\s*:/i.test(clean)) return;
    const key = `${section}:::${clean}`;
    if (!seen.has(key)) {
      seen.add(key);
      snippets.push({ section, text: clean });
    }
  };

  if (parsedResume && typeof parsedResume === "object") {
    const pd = parsedResume.parsed_data || {};
    const summary = String(
      parsedResume.resume_summary || parsedResume.summary || pd.summary || ""
    ).trim();
    if (summary) {
      pushSnippet("Professional Summary", summary);
    }

    const workExp =
      (Array.isArray(parsedResume.work_experience) && parsedResume.work_experience.length > 0
        ? parsedResume.work_experience
        : Array.isArray(parsedResume.workExperience) && parsedResume.workExperience.length > 0
          ? parsedResume.workExperience
          : pd.work_experience) || [];

    for (const exp of workExp) {
      const desc = String(exp?.description || "").trim();
      if (!desc) continue;
      for (const line of desc.split(/\r?\n/)) {
        const cleanLine = line.trim();
        if (cleanLine) pushSnippet("Work Experience", cleanLine);
      }
    }

    const skillCats =
      (Array.isArray(parsedResume.skillCategories) && parsedResume.skillCategories.length > 0
        ? parsedResume.skillCategories
        : pd.skill_categories) || [];
    if (skillCats.length > 0) {
      for (const cat of skillCats) {
        const items = Array.isArray(cat?.items) ? cat.items.filter(Boolean) : [];
        if (items.length > 0) {
          pushSnippet("Skills", items.join(", "));
        }
      }
    } else {
      const skills = Array.isArray(parsedResume.skills)
        ? parsedResume.skills
        : Array.isArray(pd.skills)
          ? pd.skills
          : [];
      if (skills.length > 0) {
        pushSnippet("Skills", skills.join(", "));
      }
    }

    const projects =
      (Array.isArray(parsedResume.projects) && parsedResume.projects.length > 0
        ? parsedResume.projects
        : pd.projects) || [];
    for (const proj of projects) {
      const desc = String(proj?.description || "").trim();
      if (!desc) continue;
      for (const line of desc.split(/\r?\n/)) {
        const cleanLine = line.trim();
        if (cleanLine) pushSnippet("Projects", cleanLine);
      }
    }
  }

  if (snippets.length === 0 && Array.isArray(sections)) {
    for (const sec of sections) {
      if (sec.isHeader || !sec.content) continue;
      for (const line of sec.content.split(/\r?\n/)) {
        pushSnippet(sec.title || "Resume", line);
      }
    }
  }

  return snippets;
}

export async function generateEditorSuggestions(
  userId: string,
  input: {
    parsedResume?: any;
    sections?: Array<{ title: string; isHeader?: boolean; content: string }>;
    jobDescription?: string;
    missingKeywords?: string[];
    matchedKeywords?: string[];
    gaps?: Array<{ area: string; severity: string; detail: string }>;
  }
): Promise<EditorSuggestionItem[]> {
  let jobDescription = (input.jobDescription || "").trim();
  let missingKeywords = Array.isArray(input.missingKeywords) ? input.missingKeywords : [];
  let matchedKeywords = Array.isArray(input.matchedKeywords) ? input.matchedKeywords : [];
  let gaps = Array.isArray(input.gaps) ? input.gaps : [];
  let parsedResume = input.parsedResume || null;
  let sections = Array.isArray(input.sections) ? input.sections : [];

  if ((!jobDescription || !parsedResume) && Types.ObjectId.isValid(userId)) {
    const latest: any = await AiAnalysis.findOne({
      user_id: new Types.ObjectId(userId),
      is_cleared: { $ne: true },
    })
      .sort({ created_at: -1 })
      .lean();

    if (latest) {
      if (!jobDescription) jobDescription = latest.job_description || "";
      if (missingKeywords.length === 0 && Array.isArray(latest.missing_keywords)) {
        missingKeywords = latest.missing_keywords;
      }
      if (matchedKeywords.length === 0 && Array.isArray(latest.matched_keywords)) {
        matchedKeywords = latest.matched_keywords;
      }
      if (gaps.length === 0 && Array.isArray(latest.gaps)) {
        gaps = latest.gaps;
      }
      if (!parsedResume && latest.parsed_resume) {
        parsedResume = latest.parsed_resume;
      }
      if (sections.length === 0 && Array.isArray(latest.parsed_resume?.sections)) {
        sections = latest.parsed_resume.sections;
      }
    }
  }

  const snippets = collectEditableResumeSnippets(parsedResume, sections);
  if (snippets.length === 0 || !process.env.GROQ_API_KEY) {
    return [];
  }

  const snippetLinesPrompt = snippets
    .map((s, idx) => `${idx + 1}. [${s.section}] ${s.text}`)
    .join("\n");

  const prompt = `
You are an expert ATS Resume Optimization Coach.
Inspect the candidate's CURRENT RESUME SNIPPETS below and compare them against the TARGET JOB DESCRIPTION and ATS GAPS.
Identify 5 concrete, high-impact ATS improvements specifically for what is currently written in the candidate's resume.

TARGET JOB DESCRIPTION:
"""
${jobDescription || "General software engineering / target role ATS optimization"}
"""

MISSING / TARGET ATS KEYWORDS: ${JSON.stringify(missingKeywords.slice(0, 20))}
MATCHED KEYWORDS: ${JSON.stringify(matchedKeywords.slice(0, 20))}
IDENTIFIED GAPS: ${JSON.stringify(gaps.slice(0, 5))}

CANDIDATE'S CURRENT RESUME SNIPPETS (ONLY pick "original" verbatim from this list):
${snippetLinesPrompt}

STRICT RULES:
1. Return EXACTLY 5 suggestions (or fewer only if fewer than 5 snippets exist). Do NOT target the same snippet twice.
2. Each suggestion's "original" MUST match one of the snippets above CHARACTER-FOR-CHARACTER (verbatim, including any leading "• " if present in the snippet, and WITHOUT the bracketed "[Section Name]" label).
3. Each suggestion's "suggested" MUST be a realistic, ATS-optimized rewrite of THAT exact "original" text:
   - Incorporate relevant missing/JD keywords only where truthful to the candidate's actual work/skills.
   - Replace weak/passive phrasing with strong ATS action verbs, clearer technical specificity, and better role alignment.
   - NEVER invent fake percentages, numbers, metrics (no fabricated "38%", "42%", "34%", etc.), or unrelated tools not supported by the candidate's resume/skills.
   - NEVER include bracketed section prefixes like "[Professional Summary]", "[Work Experience]", "[Projects]", or "[Skills]" in "original" or "suggested".
   - Preserve leading "• " if the "original" starts with "• ".
4. For "Skills", only suggest adding/organizing relevant ATS skills or clearer grouping aligned with the JD—never remove the candidate's real skills.
5. "type" must be one of: "Impact", "Keywords", "Action Verbs", "Alignment", "ATS Clarity".
6. "impact" must be one of: "high", "medium", "low".

Return ONLY valid JSON:
{
  "suggestions": [
    {
      "id": 1,
      "section": "<exact section name from the bracket, e.g. Professional Summary, Work Experience, Projects, Skills>",
      "type": "<Impact | Keywords | Action Verbs | Alignment | ATS Clarity>",
      "impact": "<high | medium | low>",
      "original": "<exact verbatim snippet text>",
      "suggested": "<improved ATS-optimized replacement text>"
    }
  ]
}
`;

  try {
    const completion = await groq.chat.completions.create({
      model: GROQ_MODEL,
      temperature: 0.2,
      max_tokens: 3000,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "You are a precision ATS resume editor. Never fabricate metrics or numbers. Always quote 'original' verbatim from the provided snippets and return valid JSON only.",
        },
        { role: "user", content: prompt },
      ],
    });

    const raw = completion.choices[0]?.message?.content || "{}";
    let parsed: any = {};
    try {
      const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = JSON.parse(repairTruncatedJSON(raw));
    }

    const rawItems: any[] = Array.isArray(parsed.suggestions) ? parsed.suggestions : [];
    const results: EditorSuggestionItem[] = [];
    const usedOriginals = new Set<string>();

    const normalizeForMatch = (val: string) =>
      val.replace(/^[•\-*]\s*/, "").replace(/\s+/g, " ").trim().toLowerCase();

    for (const item of rawItems) {
      if (!item || typeof item.original !== "string" || typeof item.suggested !== "string") {
        continue;
      }
      const rawOrig = cleanSuggestionText(item.original);
      const rawSuggested = cleanSuggestionText(item.suggested);
      if (!rawOrig || !rawSuggested || rawOrig === rawSuggested) continue;

      // Snap original to exact verbatim snippet so replacement on right-side preview is 100% exact
      let matchedSnippet = snippets.find((sn) => sn.text === rawOrig);
      if (!matchedSnippet) {
        const normOrig = normalizeForMatch(rawOrig);
        matchedSnippet = snippets.find(
          (sn) =>
            normalizeForMatch(sn.text) === normOrig ||
            normalizeForMatch(sn.text).includes(normOrig) ||
            normOrig.includes(normalizeForMatch(sn.text))
        );
      }
      if (!matchedSnippet) continue;
      if (usedOriginals.has(matchedSnippet.text)) continue;

      usedOriginals.add(matchedSnippet.text);

      // Ensure bullet prefix consistency with matched snippet
      let finalSuggested = rawSuggested;
      if (matchedSnippet.text.startsWith("• ") && !finalSuggested.startsWith("• ")) {
        finalSuggested = `• ${finalSuggested.replace(/^[•\-*]\s*/, "")}`;
      }

      const validTypes = ["Impact", "Keywords", "Action Verbs", "Alignment", "ATS Clarity"] as const;
      const type = validTypes.includes(item.type) ? item.type : "Alignment";
      const impact = (["high", "medium", "low"].includes(String(item.impact).toLowerCase())
        ? String(item.impact).toLowerCase()
        : "medium") as "high" | "medium" | "low";

      results.push({
        id: results.length + 1,
        section: matchedSnippet.section,
        type,
        original: matchedSnippet.text,
        suggested: finalSuggested,
        impact,
      });

      if (results.length >= 5) break;
    }

    return results;
  } catch (err) {
    console.error("Groq editor suggestions error:", err);
    return [];
  }
}

function buildPlainTextFromParsedAndSections(
  parsedResume: any,
  sections: Array<{ title?: string; isHeader?: boolean; content?: string }>
): string {
  const parts: string[] = [];

  if (Array.isArray(sections) && sections.length > 0) {
    for (const sec of sections) {
      if (sec?.content) {
        parts.push(`${sec.title || ""}\n${sec.content}`);
      }
    }
  }

  if (parsedResume && typeof parsedResume === "object") {
    const pd = parsedResume.parsed_data || {};
    const collect = (v: unknown) => {
      if (typeof v === "string" && v.trim()) parts.push(v.trim());
    };
    collect(parsedResume.candidate_name || parsedResume.candidateName);
    collect(parsedResume.job_title || parsedResume.jobTitle || pd.job_title);
    collect(parsedResume.resume_summary || parsedResume.summary || pd.summary);

    const skills = Array.isArray(parsedResume.skills)
      ? parsedResume.skills
      : Array.isArray(pd.skills)
        ? pd.skills
        : [];
    if (skills.length > 0) parts.push(skills.join(", "));

    const workExp = parsedResume.work_experience || parsedResume.workExperience || pd.work_experience || [];
    for (const w of workExp) {
      collect([w?.position, w?.company, w?.duration, w?.description].filter(Boolean).join(" "));
    }
    const projects = parsedResume.projects || pd.projects || [];
    for (const p of projects) {
      collect([p?.name, p?.technologies, p?.description].filter(Boolean).join(" "));
    }
    const achievements = parsedResume.achievements || pd.achievements || [];
    for (const a of achievements) {
      collect(String(a || ""));
    }
  }

  return parts.join("\n\n");
}

function resumeContainsKeyword(resumeTextLower: string, keyword: string): boolean {
  const clean = keyword.trim().toLowerCase();
  if (!clean) return false;
  if (/^[a-z0-9\s]+$/.test(clean)) {
    const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    return new RegExp(`\\b${escaped}\\b`, "i").test(resumeTextLower);
  }
  return resumeTextLower.includes(clean);
}

export async function syncAnalysisResumeChanges(
  userId: string,
  input: {
    analysisId?: string;
    parsedResume?: any;
    sections?: Array<{ title: string; isHeader?: boolean; content: string; highlights?: string[] }>;
    appliedSuggestionIds?: number[];
  }
): Promise<AIAnalysisOutput | null> {
  if (!userId || !Types.ObjectId.isValid(userId)) {
    return null;
  }

  const userObjectId = new Types.ObjectId(userId);
  const query: Record<string, any> = {
    user_id: userObjectId,
    is_cleared: { $ne: true },
  };
  if (input.analysisId && Types.ObjectId.isValid(input.analysisId)) {
    query._id = new Types.ObjectId(input.analysisId);
  }

  const doc: any = await AiAnalysis.findOne(query).sort({ created_at: -1 });
  if (!doc) return null;

  // Preserve original baseline score and keyword lists on first sync so Undo restores accurately
  if (typeof doc.base_match_score !== "number") {
    doc.base_match_score = typeof doc.match_score === "number" ? doc.match_score : 75;
  }
  if (!Array.isArray(doc.base_matched_keywords)) {
    doc.base_matched_keywords = Array.isArray(doc.matched_keywords) ? [...doc.matched_keywords] : [];
  }
  if (!Array.isArray(doc.base_partial_keywords)) {
    doc.base_partial_keywords = Array.isArray(doc.partial_keywords) ? [...doc.partial_keywords] : [];
  }
  if (!Array.isArray(doc.base_missing_keywords)) {
    doc.base_missing_keywords = Array.isArray(doc.missing_keywords) ? [...doc.missing_keywords] : [];
  }

  const appliedIds = Array.isArray(input.appliedSuggestionIds)
    ? Array.from(
      new Set(
        input.appliedSuggestionIds.filter((id): id is number => typeof id === "number" && Number.isFinite(id))
      )
    )
    : Array.isArray(doc.applied_suggestion_ids)
      ? doc.applied_suggestion_ids
      : [];

  const nextSections = Array.isArray(input.sections) ? input.sections : doc.parsed_resume?.sections || [];
  const pr = input.parsedResume && typeof input.parsedResume === "object" ? input.parsedResume : null;
  const fullResumeText = buildPlainTextFromParsedAndSections(pr, nextSections);
  const resumeTextLower = fullResumeText.toLowerCase();

  // Re-evaluate baseline partial & missing keywords against updated resume text
  const baseMatched: string[] = doc.base_matched_keywords || [];
  const basePartial: string[] = doc.base_partial_keywords || [];
  const baseMissing: string[] = doc.base_missing_keywords || [];

  const matchedSet = new Set<string>(baseMatched);
  const nextPartial: string[] = [];
  const nextMissing: string[] = [];

  let newlyMatchedPartial = 0;
  for (const kw of basePartial) {
    if (resumeContainsKeyword(resumeTextLower, kw)) {
      matchedSet.add(kw);
      newlyMatchedPartial++;
    } else {
      nextPartial.push(kw);
    }
  }

  let newlyMatchedMissing = 0;
  for (const kw of baseMissing) {
    if (resumeContainsKeyword(resumeTextLower, kw)) {
      matchedSet.add(kw);
      newlyMatchedMissing++;
    } else {
      nextMissing.push(kw);
    }
  }

  const nextMatched = Array.from(matchedSet);

  // Recalculate Step 2 JD Match Score deterministically based on applied suggestions + newly matched keywords
  const baseScore = doc.base_match_score;
  const totalKeywordGap = baseMissing.length + basePartial.length * 0.5;
  const keywordGainRatio =
    totalKeywordGap > 0
      ? Math.min(1, (newlyMatchedMissing + newlyMatchedPartial * 0.5) / totalKeywordGap)
      : 0;

  const allSuggestions: Array<{ id: number; impact?: string }> = Array.isArray(doc.suggestions)
    ? doc.suggestions
    : [];
  const impactWeight = (impact?: string) =>
    impact === "high" ? 3 : impact === "low" ? 1 : 2;
  const totalSuggestionWeight = allSuggestions.reduce(
    (sum, s) => sum + impactWeight(s.impact),
    0
  );
  const appliedSuggestionWeight = allSuggestions
    .filter((s) => appliedIds.includes(s.id))
    .reduce((sum, s) => sum + impactWeight(s.impact), 0);
  const suggestionGainRatio =
    totalSuggestionWeight > 0
      ? Math.min(1, appliedSuggestionWeight / totalSuggestionWeight)
      : 0;

  const combinedProgress =
    totalKeywordGap > 0
      ? 0.55 * keywordGainRatio + 0.45 * suggestionGainRatio
      : suggestionGainRatio;

  const headroom = Math.max(0, 100 - baseScore);
  const nextScore = Math.min(
    100,
    Math.max(baseScore, Math.round(baseScore + headroom * 0.75 * combinedProgress))
  );
  const nextMatchLevel =
    nextScore >= 75 ? "High Match" : nextScore >= 50 ? "Moderate Match" : "Low Match";

  // Persist updated resume fields to JobResume in MongoDB
  if (doc.job_resume_id && pr) {
    const pd = pr.parsed_data || {};
    const rebuiltRawText = nextSections
      .filter((s: any) => s?.content)
      .map((s: any) => `${String(s.title || "").toUpperCase()}\n${s.content}`)
      .join("\n\n");

    await updateResume(userId, doc.job_resume_id.toString(), {
      candidate_name: pr.candidate_name ?? pd.personal_details?.full_name,
      job_title: pr.job_title ?? pd.job_title,
      contact_info: pr.contact_info ?? pd.contact_info,
      personal_details: pr.personal_details ?? pd.personal_details,
      resume_summary: pr.resume_summary ?? pd.summary,
      skills: pr.skills ?? pd.skills,
      work_experience: pr.work_experience ?? pd.work_experience,
      projects: pr.projects ?? pd.projects,
      education: pr.education ?? pd.education,
      certifications: pr.certifications ?? pd.certifications,
      achievements: pr.achievements ?? pd.achievements,
      resume_sections: nextSections.length > 0 ? nextSections : undefined,
      parsed_data: pd,
      resume_raw_text: rebuiltRawText || undefined,
    });
  }

  doc.match_score = nextScore;
  doc.match_level = nextMatchLevel;
  doc.matched_keywords = nextMatched;
  doc.partial_keywords = nextPartial;
  doc.missing_keywords = nextMissing;
  doc.applied_suggestion_ids = appliedIds;
  if (pr) {
    doc.parsed_resume = {
      ...(doc.parsed_resume || {}),
      ...pr,
      sections: nextSections,
    };
  }
  await doc.save();

  return getLatestAnalysis(userId);
}
