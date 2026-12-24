import { Types } from "mongoose";
import { JobResume } from "./resume.model";
import { extractResumeText } from "../../../services/pdf-parser.service";
import {
  buildContactInfoString,
  computeSha256,
  normalizeTextForHash,
  parseResumeText,
  type ParsedResumeData,
} from "../../../services/resume-parser.service";

const inFlightResumeParses = new Map<string, Promise<any>>();

export interface CreateResumeDto {
  resume_title?: string;
  candidate_name?: string;
  contact_info?: string;
  personal_details?: Record<string, any>;
  job_title?: string;
  latest_company_name?: string;
  total_experience?: number;
  resume_summary?: string;
  skills?: string[] | string;
  projects?: any[];
  education?: any[];
  work_experience?: any[];
  certifications?: any[];
  achievements?: string[];
  resume_sections?: any[];
  parsed_data?: ParsedResumeData | Record<string, any> | null;
  job_description_raw?: string;
  resume_raw_text?: string;
  ats_score?: number;
  is_pinned?: boolean;
  selected_template_id?: string;
}

export interface UpdateResumeDto extends Partial<CreateResumeDto> {}

function parseSkills(skillsInput?: string[] | string): string[] {
  if (!skillsInput) return [];
  if (Array.isArray(skillsInput)) {
    return skillsInput.map((s) => String(s).trim()).filter(Boolean);
  }
  if (typeof skillsInput === "string") {
    return skillsInput
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function buildSectionsFromResumeData(data: CreateResumeDto): any[] {
  const sections: any[] = [];

  if (data.candidate_name || data.contact_info || data.job_title) {
    sections.push({
      title: data.candidate_name || "Candidate",
      isHeader: true,
      content: [data.job_title, data.contact_info].filter(Boolean).join("\n"),
    });
  }

  if (data.resume_summary) {
    sections.push({
      title: "Professional Summary",
      content: data.resume_summary,
    });
  }

  if (Array.isArray(data.work_experience) && data.work_experience.length > 0) {
    const blocks = data.work_experience.map((exp: any) => {
      const company = exp.company || exp.employer || "";
      const position = exp.position || exp.role || exp.title || "";
      const duration = exp.duration || exp.dates || exp.year || "";
      const location = exp.location || "";
      const desc = exp.description || exp.responsibilities || exp.content || "";
      const rolePart = [position, company].filter(Boolean).join(" · ");
      const metaPart = [duration, location].filter(Boolean).join(" | ");
      const heading = [rolePart, metaPart].filter(Boolean).join(" — ");
      return [heading, desc].filter(Boolean).join("\n");
    });
    sections.push({
      title: "Work Experience",
      content: blocks.join("\n\n"),
    });
  }

  const skillsList = parseSkills(data.skills);
  if (skillsList.length > 0) {
    sections.push({
      title: "Skills",
      content: skillsList.join(", "),
      highlights: skillsList,
    });
  }

  if (Array.isArray(data.projects) && data.projects.length > 0) {
    const blocks = data.projects.map((proj: any) => {
      const name = proj.name || proj.title || "Project";
      const desc = proj.description || proj.content || "";
      const tech = proj.technologies || proj.techStack || "";
      const url = proj.url || "";
      return [
        name,
        tech ? `Technologies: ${Array.isArray(tech) ? tech.join(", ") : tech}` : "",
        url ? `Link: ${url}` : "",
        desc,
      ]
        .filter(Boolean)
        .join("\n");
    });
    sections.push({
      title: "Projects",
      content: blocks.join("\n\n"),
    });
  }

  if (Array.isArray(data.education) && data.education.length > 0) {
    const blocks = data.education.map((edu: any) => {
      const degree = edu.degree || edu.title || "";
      const institution = edu.institution || edu.school || edu.college || "";
      const year = edu.year || edu.duration || "";
      const gpa = edu.gpa || "";
      const details = edu.details || "";
      const degreePart = [degree, institution].filter(Boolean).join(" · ");
      const metaPart = [year, gpa ? `GPA/Score: ${gpa}` : ""].filter(Boolean).join(" | ");
      return [[degreePart, metaPart].filter(Boolean).join(" — "), details]
        .filter(Boolean)
        .join("\n");
    });
    sections.push({
      title: "Education",
      content: blocks.join("\n\n"),
    });
  }

  if (Array.isArray(data.certifications) && data.certifications.length > 0) {
    const lines = data.certifications.map((cert: any) => {
      if (typeof cert === "string") return cert;
      const base = [cert.name || cert.title, cert.issuer, cert.date]
        .filter(Boolean)
        .join(" · ");
      return cert.credential_url ? `${base} (${cert.credential_url})` : base;
    });
    sections.push({
      title: "Certifications",
      content: lines.filter(Boolean).join("\n"),
    });
  }

  if (Array.isArray(data.achievements) && data.achievements.length > 0) {
    sections.push({
      title: "Achievements & Awards",
      content: data.achievements
        .map((a) => (String(a).startsWith("•") ? String(a) : `• ${a}`))
        .join("\n"),
    });
  }

  return sections;
}

export async function getUserResumes(
  userId: string,
  options: { search?: string; sort?: string; summary?: boolean } = {}
) {
  if (!Types.ObjectId.isValid(userId)) {
    return [];
  }

  const userObjectId = new Types.ObjectId(userId);
  const realResumeFilter: Record<string, any> = {
    $or: [
      { is_parsed: true },
      { file_name: { $exists: true, $nin: ["", null] } },
      { resume_raw_text: { $exists: true, $nin: ["", null] } },
      { resume_summary: { $exists: true, $nin: ["", null] } },
      { "resume_sections.0": { $exists: true } },
      { "work_experience.0": { $exists: true } },
      { "skills.0": { $exists: true } },
      { "education.0": { $exists: true } },
      { "projects.0": { $exists: true } },
      { "certifications.0": { $exists: true } },
      { "achievements.0": { $exists: true } },
    ],
  };
  const conditions: Record<string, any>[] = [
    { user_id: userObjectId },
    realResumeFilter,
  ];

  if (options.search && options.search.trim()) {
    const clauses = options.search
      .trim()
      .split(/[+,&;]+/)
      .map((c) => c.trim())
      .filter(Boolean);

    for (const rawClause of clauses) {
      let remainder = rawClause;
      const clauseConditions: Record<string, any>[] = [];

      if (/\b(?:fresher|freshers|entry\s*level)\b/i.test(remainder)) {
        clauseConditions.push({
          $or: [
            { total_experience: { $lte: 0.99 } },
            { total_experience: { $exists: false } },
            { total_experience: null },
          ],
        });
        remainder = remainder.replace(/\b(?:fresher|freshers|entry\s*level)\b/gi, " ").trim();
      }

      const yearsMatch = /(\d+(?:\.\d+)?)\s*(\+)?\s*(?:year|years|yr|yrs)(?:\s*(?:of\s*)?(?:experience|exp))?/i.exec(
        remainder
      );
      if (yearsMatch) {
        const requested = Number(yearsMatch[1]);
        const isPlus = Boolean(yearsMatch[2]);
        if (isPlus) {
          clauseConditions.push({ total_experience: { $gte: requested } });
        } else if (requested === 0) {
          clauseConditions.push({
            $or: [
              { total_experience: { $lte: 0.5 } },
              { total_experience: { $exists: false } },
            ],
          });
        } else {
          clauseConditions.push({
            total_experience: { $gte: requested, $lt: requested + 1 },
          });
        }
        remainder = remainder.replace(yearsMatch[0], " ").trim();
      }

      if (remainder) {
        const escaped = remainder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const searchRegex = new RegExp(escaped, "i");
        clauseConditions.push({
          $or: [
            { resume_title: searchRegex },
            { job_title: searchRegex },
            { "parsed_data.job_title": searchRegex },
            { candidate_name: searchRegex },
            { "personal_details.full_name": searchRegex },
            { latest_company_name: searchRegex },
            { "work_experience.company": searchRegex },
            { "work_experience.position": searchRegex },
            { "parsed_data.work_experience.company": searchRegex },
            { "parsed_data.work_experience.position": searchRegex },
            { skills: searchRegex },
            { "parsed_data.skills": searchRegex },
            { "parsed_data.skill_categories.items": searchRegex },
            { "projects.technologies": searchRegex },
            { "parsed_data.projects.technologies": searchRegex },
            { resume_summary: searchRegex },
          ],
        });
      }

      if (clauseConditions.length > 0) {
        conditions.push(...clauseConditions);
      }
    }
  }

  const query: Record<string, any> =
    conditions.length === 1 ? conditions[0] : { $and: conditions };

  const projection = options.summary
    ? "_id resume_title candidate_name job_title latest_company_name total_experience ats_score is_pinned selected_template_id file_name createdAt updatedAt"
    : "-resume_raw_text -job_description_raw -file_hash -text_hash";

  const resumes = await JobResume.find(query)
    .select(projection)
    .sort({ is_pinned: -1, updatedAt: -1, createdAt: -1 })
    .lean();

  return resumes;
}

export async function getResumeById(userId: string, resumeId: string) {
  if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(resumeId)) {
    return null;
  }

  const resume = await JobResume.findOne({
    _id: new Types.ObjectId(resumeId),
    user_id: new Types.ObjectId(userId),
  }).lean();

  return resume;
}

export async function createResume(userId: string, data: CreateResumeDto) {
  if (!Types.ObjectId.isValid(userId)) {
    throw new Error("Invalid user ID");
  }

  const skillsList = parseSkills(data.skills);
  const sections =
    Array.isArray(data.resume_sections) && data.resume_sections.length > 0
      ? data.resume_sections
      : buildSectionsFromResumeData(data);

  const doc = await JobResume.create({
    user_id: new Types.ObjectId(userId),
    resume_title: data.resume_title?.trim() || "My Resume",
    candidate_name: data.candidate_name?.trim() || "",
    contact_info: data.contact_info?.trim() || "",
    personal_details: data.personal_details || undefined,
    job_title: data.job_title?.trim() || "",
    latest_company_name: data.latest_company_name?.trim() || "",
    total_experience:
      typeof data.total_experience === "number" ? data.total_experience : 0,
    resume_summary: data.resume_summary?.trim() || "",
    skills: skillsList,
    projects: Array.isArray(data.projects) ? data.projects : [],
    education: Array.isArray(data.education) ? data.education : [],
    work_experience: Array.isArray(data.work_experience) ? data.work_experience : [],
    certifications: Array.isArray(data.certifications) ? data.certifications : [],
    achievements: Array.isArray(data.achievements) ? data.achievements : [],
    resume_sections: sections,
    parsed_data: data.parsed_data || null,
    job_description_raw: data.job_description_raw || "",
    resume_raw_text: data.resume_raw_text || "",
    ats_score: typeof data.ats_score === "number" ? data.ats_score : 0,
    is_pinned: Boolean(data.is_pinned),
    selected_template_id: typeof data.selected_template_id === "string" ? data.selected_template_id.trim() : "",
  });

  return doc;
}

export async function updateResume(
  userId: string,
  resumeId: string,
  data: UpdateResumeDto
) {
  if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(resumeId)) {
    return null;
  }

  const existing = await JobResume.findOne({
    _id: new Types.ObjectId(resumeId),
    user_id: new Types.ObjectId(userId),
  });

  if (!existing) {
    return null;
  }

  if (data.resume_title !== undefined) existing.resume_title = data.resume_title.trim();
  if (data.candidate_name !== undefined) existing.candidate_name = data.candidate_name.trim();
  if (data.contact_info !== undefined) existing.contact_info = data.contact_info.trim();
  if (data.personal_details !== undefined) (existing as any).personal_details = data.personal_details;
  if (data.job_title !== undefined) existing.job_title = data.job_title.trim();
  if (data.latest_company_name !== undefined) existing.latest_company_name = data.latest_company_name.trim();
  if (data.total_experience !== undefined) existing.total_experience = Number(data.total_experience) || 0;
  if (data.resume_summary !== undefined) existing.resume_summary = data.resume_summary.trim();
  if (data.skills !== undefined) existing.skills = parseSkills(data.skills);
  if (data.projects !== undefined) existing.projects = data.projects;
  if (data.education !== undefined) existing.education = data.education;
  if (data.work_experience !== undefined) (existing as any).work_experience = data.work_experience;
  if (data.certifications !== undefined) (existing as any).certifications = data.certifications;
  if (data.achievements !== undefined) (existing as any).achievements = data.achievements;
  if (data.job_description_raw !== undefined) existing.job_description_raw = data.job_description_raw;
  if (data.resume_raw_text !== undefined) existing.resume_raw_text = data.resume_raw_text;
  if (data.ats_score !== undefined) (existing as any).ats_score = Number(data.ats_score) || 0;
  if (data.is_pinned !== undefined) (existing as any).is_pinned = Boolean(data.is_pinned);
  if (data.selected_template_id !== undefined) {
    (existing as any).selected_template_id = String(data.selected_template_id || "").trim();
  }

  const structuredChanged =
    data.candidate_name !== undefined ||
    data.contact_info !== undefined ||
    data.personal_details !== undefined ||
    data.job_title !== undefined ||
    data.skills !== undefined ||
    data.work_experience !== undefined ||
    data.education !== undefined ||
    data.projects !== undefined ||
    data.certifications !== undefined ||
    data.achievements !== undefined ||
    data.resume_summary !== undefined;

  if (Array.isArray(data.resume_sections) && data.resume_sections.length > 0) {
    existing.resume_sections = data.resume_sections;
  } else if (structuredChanged) {
    const rebuilt = buildSectionsFromResumeData({
      candidate_name: existing.candidate_name ?? undefined,
      contact_info: existing.contact_info ?? undefined,
      job_title: existing.job_title ?? undefined,
      resume_summary: existing.resume_summary ?? undefined,
      skills: existing.skills,
      work_experience: (existing as any).work_experience,
      education: existing.education,
      projects: existing.projects,
      certifications: (existing as any).certifications,
      achievements: (existing as any).achievements,
    });
    const extraSections = Array.isArray((existing as any).parsed_data?.additional_sections)
      ? (existing as any).parsed_data.additional_sections.filter((s: any) => s?.title && s?.content)
      : [];
    existing.resume_sections = [...rebuilt, ...extraSections];
  }

  if (data.parsed_data !== undefined) {
    (existing as any).parsed_data = data.parsed_data;
  } else if (structuredChanged && (existing as any).parsed_data) {
    const prevParsed = (existing as any).parsed_data || {};
    const prevPd = prevParsed.personal_details || {};
    const nextPd = {
      ...prevPd,
      ...((existing as any).personal_details || {}),
      full_name: existing.candidate_name || prevPd.full_name || "",
    };
    const contactInfoStr =
      existing.contact_info || buildContactInfoString(nextPd);

    (existing as any).parsed_data = {
      ...prevParsed,
      personal_details: nextPd,
      contact_info: contactInfoStr,
      job_title: existing.job_title || "",
      latest_company_name: existing.latest_company_name || "",
      total_experience: existing.total_experience || 0,
      summary: existing.resume_summary || "",
      skills: existing.skills || [],
      work_experience: (existing as any).work_experience || [],
      education: existing.education || [],
      projects: existing.projects || [],
      certifications: (existing as any).certifications || [],
      achievements: (existing as any).achievements || [],
      sections: existing.resume_sections || [],
    };
  }

  await existing.save();
  return existing;
}

export async function deleteResume(userId: string, resumeId: string): Promise<boolean> {
  if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(resumeId)) {
    return false;
  }

  const result = await JobResume.deleteOne({
    _id: new Types.ObjectId(resumeId),
    user_id: new Types.ObjectId(userId),
  });

  return (result.deletedCount ?? 0) > 0;
}

export async function togglePinResume(userId: string, resumeId: string) {
  if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(resumeId)) {
    return null;
  }

  const resume = await JobResume.findOne({
    _id: new Types.ObjectId(resumeId),
    user_id: new Types.ObjectId(userId),
  });

  if (!resume) {
    return null;
  }

  (resume as any).is_pinned = !(resume as any).is_pinned;
  await resume.save();
  return resume;
}

export async function duplicateResume(userId: string, resumeId: string) {
  if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(resumeId)) {
    return null;
  }

  const original = await JobResume.findOne({
    _id: new Types.ObjectId(resumeId),
    user_id: new Types.ObjectId(userId),
  }).lean();

  if (!original) {
    return null;
  }

  const duplicateData: any = {
    ...original,
    _id: undefined,
    resume_title: `${original.resume_title || "Resume"} (Copy)`,
    user_id: new Types.ObjectId(userId),
    file_hash: "",
    text_hash: "",
    is_pinned: false,
    createdAt: undefined,
    updatedAt: undefined,
  };

  const newResume = await JobResume.create(duplicateData);
  return newResume;
}

export async function uploadAndCreateResume(
  userId: string,
  file: Express.Multer.File,
  options: { title?: string; jobTitle?: string } = {}
): Promise<{ resume: any; alreadyParsed: boolean }> {
  if (!Types.ObjectId.isValid(userId)) {
    throw new Error("Invalid user ID");
  }

  const userObjectId = new Types.ObjectId(userId);
  const fileHash = computeSha256(file.buffer);
  const lockKey = `${userId}:${fileHash}`;

  // Reuse in-flight parse if the exact same resume is already being processed
  const pending = inFlightResumeParses.get(lockKey);
  if (pending) {
    const resume = await pending;
    return { resume, alreadyParsed: true };
  }

  // 1. Deduplicate by exact file SHA-256 hash before extracting or invoking LLM
  const existingByFile = await JobResume.findOne({
    user_id: userObjectId,
    file_hash: fileHash,
    is_parsed: true,
  })
    .sort({ updatedAt: -1 })
    .lean();

  if (existingByFile && (existingByFile as any).parsed_data) {
    return { resume: existingByFile, alreadyParsed: true };
  }

  const parsePromise = (async () => {
    const rawText = await extractResumeText(file);
    const textHash = computeSha256(normalizeTextForHash(rawText));

    // 2. Deduplicate by normalized text hash (e.g., same resume re-exported to PDF/DOCX)
    const existingByText = await JobResume.findOne({
      user_id: userObjectId,
      text_hash: textHash,
      is_parsed: true,
    })
      .sort({ updatedAt: -1 })
      .lean();

    if (existingByText && (existingByText as any).parsed_data) {
      return { resume: existingByText, alreadyParsed: true };
    }

    const parsed = await parseResumeText(rawText, file.originalname);
    const candidateName = parsed.personal_details.full_name || "";
    const cleanFileName = file.originalname.replace(/\.[^/.]+$/, "").trim();
    const rawJobTitle = (options.jobTitle?.trim() || parsed.job_title || "").trim();
    const isPlaceholderRole = /^(?:target\s*role|resume|n\/a|na|none|not\s*specified|untitled)$/i.test(rawJobTitle);
    const resolvedJobTitle = isPlaceholderRole ? "" : rawJobTitle;
    const title = options.title?.trim() || "[Company Name] - [Job Title]";

    const doc = await JobResume.create({
      user_id: userObjectId,
      resume_title: title,
      candidate_name: candidateName,
      contact_info: parsed.contact_info,
      personal_details: parsed.personal_details,
      job_title: resolvedJobTitle,
      latest_company_name: parsed.latest_company_name,
      total_experience: parsed.total_experience,
      resume_summary: parsed.summary,
      skills: parsed.skills,
      work_experience: parsed.work_experience,
      education: parsed.education,
      projects: parsed.projects,
      certifications: parsed.certifications,
      achievements: parsed.achievements,
      resume_sections: parsed.sections,
      parsed_data: parsed,
      resume_raw_text: rawText,
      file_name: file.originalname,
      file_size: file.size,
      file_hash: fileHash,
      text_hash: textHash,
      is_parsed: true,
      parsed_at: new Date(),
      job_description_raw: "",
      ats_score: 0,
      is_pinned: false,
    });

    return { resume: doc.toObject(), alreadyParsed: false };
  })();

  inFlightResumeParses.set(lockKey, parsePromise.then((r) => r.resume));

  try {
    return await parsePromise;
  } finally {
    inFlightResumeParses.delete(lockKey);
  }
}
