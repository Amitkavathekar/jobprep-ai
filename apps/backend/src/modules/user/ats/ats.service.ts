
import { groq, GROQ_MODEL, GROQ_MAX_TOKENS } from "../../../config/groq.config";
import { extractResumeText } from "../../../services/pdf-parser.service";
import { repairTruncatedJSON } from "../../../services/resume-parser.service";
import { validateATSRequest } from "./ats.validation";

export interface ATSAnalysisResult {
  targetJobRole: string;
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
    targetJobRole: getString(data.targetJobRole),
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

Evaluate the exact RESUME below against the TARGET ROLE and JOB DESCRIPTION.

TARGET ROLE:
${targetJobRole}

${jdContext}

RESUME:
${resumeText.slice(0, 12000)}

Analyze strictly based on the actual resume text above:
1. "score": Realistic ATS compatibility score from 0 to 100 reflecting keyword alignment, relevant experience, quantifiable impact, and section completeness.
2. "matchedSkills": All specific technical skills, tools, frameworks, and domain competencies required by the JD/role that ARE explicitly present in the resume (up to 15 items).
3. "missingSkills": Specific technical skills, tools, or qualifications required by the JD/role that are NOT present in the resume (up to 15 items).
4. "strengths": Up to 5 concrete strengths found in this resume.
5. "weaknesses": Up to 5 concrete gaps or weaknesses compared to the JD/role.
6. "recommendations": Up to 5 specific, actionable recommendations tailored to this resume and JD.
7. "keywordSuggestions": Up to 10 high-impact keywords from the JD to strengthen ATS match.

Only consider skills actually mentioned in the resume as matched. Do not invent skills or weaknesses not grounded in the text.

Return ONLY valid JSON in this format:

{
  "targetJobRole": "${targetJobRole}",
  "score": <0-100>,
  "summary": "<concise assessment>",
  "matchedSkills": [],
  "missingSkills": [],
  "strengths": [],
  "weaknesses": [],
  "recommendations": [],
  "keywordSuggestions": []
}
`;

  // 6. Call Groq AI
  const completion = await groq.chat.completions.create({
    model: GROQ_MODEL,
    temperature: 0.2,
    max_tokens: Math.max(1500, GROQ_MAX_TOKENS),
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content: "You are an ATS analyzer. Return complete valid JSON only without markdown fences.",
      },
      {
        role: "user",
        content: prompt,
      },
    ],
  });

  // 7. Get AI response
  const content = completion.choices[0]?.message?.content;

  if (!content) {
    throw new Error("AI returned an empty response.");
  }

  // 8. Parse AI response
  const analysis = parseAIResponse(content);

  // 9. Set validated job role
  analysis.targetJobRole = targetJobRole;

  return analysis;
}
