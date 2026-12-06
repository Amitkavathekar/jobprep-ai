
import { groq, GROQ_MODEL, GROQ_MAX_TOKENS } from "../../../config/groq.config";
import { extractResumeText } from "../../../services/pdf-parser.service";
import { repairTruncatedJSON } from "../../../services/resume-parser.service";
import { validateATSRequest } from "./ats.validation";
import {
  extractJobTitleFromJd,
  isGenericRoleName,
} from "../../../shared/utils/jd-parser.util";

export interface ATSAnalysisResult {
  targetJobRole: string;
  company?: string;
  score: number;
  summary: string;
  matchedSkills: string[];
  missingSkills: string[];
  strengths: string[];
  weaknesses: string[];
  recommendations: string[];
  keywordSuggestions: string[];
}

// Convert AI response into our expected structure
function parseAIResponse(content: string): ATSAnalysisResult {
  let data: Record<string, unknown>;

  try {
    const cleaned = content
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();

    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = JSON.parse(repairTruncatedJSON(cleaned));
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Invalid JSON object");
    }

    data = parsed as Record<string, unknown>;
  } catch {
    throw new Error(
      "AI returned invalid or incomplete JSON. Please try again."
    );
  }

  const getString = (value: unknown): string =>
    typeof value === "string" ? value : "";

  const getArray = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      : [];

  const matchedSkills = getArray(data.matchedSkills);
  const missingSkills = getArray(data.missingSkills);
  const totalSkills = matchedSkills.length + missingSkills.length;
  const computedFallbackScore =
    totalSkills > 0 ? Math.round((matchedSkills.length / totalSkills) * 100) : 0;

  return {
    targetJobRole: getString(data.targetJobRole).trim(),
    company: getString(data.company).trim() || undefined,
    score:
      typeof data.score === "number" && Number.isFinite(data.score)
        ? Math.max(0, Math.min(100, Math.round(data.score)))
        : computedFallbackScore,
    summary: getString(data.summary) || "ATS analysis completed.",
    matchedSkills,
    missingSkills,
    strengths: getArray(data.strengths),
    weaknesses: getArray(data.weaknesses),
    recommendations: getArray(data.recommendations),
    keywordSuggestions: getArray(data.keywordSuggestions),
  };
}

// Main ATS analysis function
export async function analyzeResume(
  fileOrText: Express.Multer.File | string,
  requestedRole: unknown,
  jobDescription?: string,
): Promise<ATSAnalysisResult> {

  // 1. Validate job role
  const targetJobRole = validateATSRequest(requestedRole);

  // 2. Extract resume text
  const resumeText =
    typeof fileOrText === "string"
      ? fileOrText.trim()
      : await extractResumeText(fileOrText);

  // 3. Validate resume content
  if (!resumeText || resumeText.length < 15) {
    throw new Error("Resume content is empty or too short.");
  }

  // 4. Prepare job description
  const jdContext = jobDescription?.trim()
    ? `JOB DESCRIPTION:\n${jobDescription.trim().slice(0, 6000)}`
    : "No job description provided.";

  // 5. Create AI prompt
  const prompt = `
You are an experienced ATS (Applicant Tracking System) resume analyzer.

Evaluate the exact FINAL RESUME below strictly against the TARGET ROLE and JOB DESCRIPTION.

TARGET ROLE:
${targetJobRole}

${jdContext}

RESUME:
${resumeText.slice(0, 12000)}

Calculate "score" (0 to 100) objectively using this weighted rubric:
- Job Description & Role Keyword Alignment (45 points): exact technical skills, tools, frameworks, and domain requirements from the JD present in the resume.
- Relevant Experience & Responsibility Fit (25 points): alignment of work history, projects, and seniority with the JD/target role.
- Quantifiable Impact & Action Verbs (15 points): measurable outcomes (%, numbers, scale) and strong action-oriented bullet points.
- ATS Structure & Completeness (15 points): clear contact info, summary, experience, skills, education, and standard date formatting.

Analyze strictly based on the actual resume text and job description above:
1. "targetJobRole": Extract the exact job title/role from the JOB DESCRIPTION (or TARGET ROLE if no JD is given). Do NOT use generic placeholders like "Target Role".
2. "company": Company name if explicitly mentioned in the JOB DESCRIPTION, otherwise "".
3. "score": Integer from 0 to 100 computed from the weighted rubric above.
2. "matchedSkills": All specific technical skills, tools, frameworks, and domain competencies required by the JD/role that ARE explicitly present in the resume (up to 15 items).
3. "missingSkills": Specific technical skills, tools, or qualifications required by the JD/role that are NOT present in the resume (up to 15 items).
4. "strengths": Up to 5 concrete strengths found in this resume relative to the JD/role.
5. "weaknesses": Up to 5 concrete gaps or weaknesses compared to the JD/role.
6. "recommendations": Up to 5 specific, actionable recommendations tailored to close gaps between this resume and the JD.
7. "keywordSuggestions": Up to 10 high-impact keywords from the JD to strengthen ATS match.

Only consider skills actually mentioned in the resume as matched. Do not invent skills or weaknesses not grounded in the text.

Return ONLY valid JSON in this format:

{
  "targetJobRole": "<exact job title from JD or target role>",
  "company": "<company name from JD or empty string>",
  "score": <0-100>,
  "summary": "<concise 1-2 sentence assessment>",
  "matchedSkills": [],
  "missingSkills": [],
  "strengths": [],
  "weaknesses": [],
  "recommendations": [],
  "keywordSuggestions": []
}
`;

  const messages = [
    {
      role: "system" as const,
      content:
        "You are an ATS analyzer. Return complete valid JSON only without markdown fences or commentary.",
    },
    {
      role: "user" as const,
      content: prompt,
    },
  ];

  // 6. Call Groq AI (temperature: 0 for consistent, deterministic scoring)
  let completion;
  try {
    completion = await groq.chat.completions.create({
      model: GROQ_MODEL,
      temperature: 0,
      max_tokens: Math.max(4096, GROQ_MAX_TOKENS),
      response_format: { type: "json_object" },
      messages,
    });
  } catch (err: any) {
    const isJsonValidateError =
      err?.error?.code === "json_validate_failed" ||
      String(err?.message || "").includes("json_validate_failed");
    if (!isJsonValidateError) {
      throw err;
    }
    completion = await groq.chat.completions.create({
      model: GROQ_MODEL,
      temperature: 0,
      max_tokens: Math.max(4096, GROQ_MAX_TOKENS),
      messages,
    });
  }

  // 7. Get AI response
  let content = completion.choices[0]?.message?.content;

  if (!content) {
    throw new Error("AI returned an empty response.");
  }

  const firstBrace = content.indexOf("{");
  const lastBrace = content.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    content = content.slice(firstBrace, lastBrace + 1);
  }

  // 8. Parse AI response
  const analysis = parseAIResponse(content);

  // 9. Resolve actual JD job title instead of generic role names
  const jdExtracted = extractJobTitleFromJd(jobDescription);
  if (jobDescription?.trim()) {
    if (!isGenericRoleName(analysis.targetJobRole)) {
      analysis.targetJobRole = analysis.targetJobRole.trim();
    } else if (!isGenericRoleName(jdExtracted.jobTitle)) {
      analysis.targetJobRole = jdExtracted.jobTitle;
    } else if (!isGenericRoleName(targetJobRole)) {
      analysis.targetJobRole = targetJobRole;
    } else {
      analysis.targetJobRole = targetJobRole;
    }
    if (!analysis.company && jdExtracted.company) {
      analysis.company = jdExtracted.company;
    }
  } else {
    analysis.targetJobRole = !isGenericRoleName(targetJobRole)
      ? targetJobRole
      : !isGenericRoleName(analysis.targetJobRole)
      ? analysis.targetJobRole.trim()
      : targetJobRole;
  }

  return analysis;
}
