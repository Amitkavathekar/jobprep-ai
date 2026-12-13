import { Types } from "mongoose";
import { groq, GROQ_MODEL } from "../../../config/groq.config";
import { computeSha256, repairTruncatedJSON } from "../../../services/resume-parser.service";
import { JobResume } from "../resume/resume.model";
import { AiAnalysis } from "../ai-analysis/ai-analysis.model";
import { MockInterviewsReport } from "../reports/mock-interview-report.model";

export interface QuestionEvaluationResult {
  score: number;
  verdict: "Correct" | "Partially Correct" | "Incorrect" | "Off-Topic / Incomplete" | "No Answer / Skipped";
  accuracyNote: string;
  strengths: string[];
  improvements: string[];
  modelAnswer: string;
  feedbackSummary: string;
}

export interface GeneratedQuestionItem {
  id: number;
  category: string;
  difficulty: string;
  q: string;
  codeSnippet?: string;
  hint?: string;
}

interface JdProfileMetadata {
  jobTitle: string;
  company: string;
  skills: string[];
  experience: string;
}

const jdMetadataCache = new Map<string, JdProfileMetadata>();

const MIXED_INTERVIEW_CATEGORIES = [
  "Theory & Core Concepts",
  "System Design & Architecture",
  "Technical & Coding",
  "Output-Based & Snippets",
  "Behavioral & Situational",
] as const;

function parseJsonResponse<T = Record<string, any>>(rawContent: string): T {
  const cleaned = rawContent
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return JSON.parse(repairTruncatedJSON(cleaned)) as T;
  }
}

function extractDeterministicJdMetadata(jdText: string): JdProfileMetadata {
  const lines = jdText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let jobTitle = "";
  let company = "";

  for (const line of lines.slice(0, 6)) {
    const atMatch = line.match(/^(.{3,65}?)\s+(?:at|@|-|–|\|)\s+([A-Z][A-Za-z0-9&.,\s]{1,45})$/);
    if (atMatch) {
      jobTitle = atMatch[1].replace(/^(?:job\s*title|role|position)\s*[:\-]\s*/i, "").trim();
      company = atMatch[2].trim();
      break;
    }
    const titlePrefix = line.match(/^(?:job\s*title|role|position|title)\s*[:\-]\s*(.+)$/i);
    if (titlePrefix && !jobTitle) {
      jobTitle = titlePrefix[1].trim().slice(0, 70);
    }
    const companyPrefix = line.match(/^(?:company|organization)\s*[:\-]\s*(.+)$/i);
    if (companyPrefix && !company) {
      company = companyPrefix[1].trim().slice(0, 50);
    }
  }

  if (!jobTitle && lines[0]) {
    jobTitle = lines[0]
      .replace(/^(?:we are looking for|hiring|seeking)\s+(?:a|an)\s+/i, "")
      .slice(0, 65)
      .trim();
  }

  const expMatch = jdText.match(/(\d+\s*(?:\+|to|-)\s*\d*\s*years?|\d+\+\s*years?)/i);
  const experience = expMatch ? expMatch[1] : "";

  return {
    jobTitle: jobTitle || "Target Role",
    company: company || "Target Company",
    skills: [],
    experience,
  };
}

/**
 * Extracts structured role title, company, key skills, and experience strictly from the JD text.
 * Results are cached by JD SHA-256 hash so repeated calls remain fast.
 */
async function extractJdMetadata(jdText: string): Promise<JdProfileMetadata> {
  const trimmed = jdText.trim();
  if (!trimmed) {
    return { jobTitle: "", company: "", skills: [], experience: "" };
  }

  const cacheKey = computeSha256(trimmed);
  const cached = jdMetadataCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const fallback = extractDeterministicJdMetadata(trimmed);

  try {
    const completion = await groq.chat.completions.create({
      model: GROQ_MODEL,
      messages: [
        {
          role: "system",
          content: "Extract structured metadata strictly from the provided job description. Output pure JSON only.",
        },
        {
          role: "user",
          content: `Extract the exact role metadata from this Job Description. Do NOT invent values not present in the text.
Job Description:
"""
${trimmed}
"""

Return pure JSON:
{
  "jobTitle": "exact job role/title from JD or empty string",
  "company": "company name if mentioned in JD or empty string",
  "skills": ["top 6-8 specific technical skills/tools explicitly mentioned in the JD"],
  "experience": "experience requirement from JD e.g. '3-5 Years Exp' or empty string"
}`,
        },
      ],
      response_format: { type: "json_object" },
      temperature: 0,
      max_tokens: 350,
    });

    const parsed = parseJsonResponse<Partial<JdProfileMetadata>>(
      completion.choices[0]?.message?.content || "{}"
    );

    const resolved: JdProfileMetadata = {
      jobTitle:
        typeof parsed.jobTitle === "string" && parsed.jobTitle.trim()
          ? parsed.jobTitle.trim()
          : fallback.jobTitle,
      company:
        typeof parsed.company === "string" && parsed.company.trim()
          ? parsed.company.trim()
          : fallback.company,
      skills: Array.isArray(parsed.skills)
        ? parsed.skills
            .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
            .slice(0, 8)
        : fallback.skills,
      experience:
        typeof parsed.experience === "string" && parsed.experience.trim()
          ? parsed.experience.trim()
          : fallback.experience,
    };

    if (jdMetadataCache.size > 100) {
      const oldestKey = jdMetadataCache.keys().next().value;
      if (oldestKey) jdMetadataCache.delete(oldestKey);
    }
    jdMetadataCache.set(cacheKey, resolved);
    return resolved;
  } catch (err) {
    console.warn("JD metadata extraction fallback used:", (err as Error)?.message || err);
    return fallback;
  }
}

async function resolveActiveUserContext(userId?: string, localJd?: string, resumeId?: string) {
  let targetResume: any = null;
  let latestAiAnalysis: any = null;
  const trimmedLocalJd = typeof localJd === "string" ? localJd.trim() : "";

  if (userId && Types.ObjectId.isValid(userId)) {
    const userObjectId = new Types.ObjectId(userId);
    try {
      const resumeSelect = "_id job_description_raw job_title";
      if (resumeId && Types.ObjectId.isValid(resumeId)) {
        targetResume = await JobResume.findOne({
          _id: new Types.ObjectId(resumeId),
          user_id: userObjectId,
        })
          .select(resumeSelect)
          .lean();
      }

      if (!targetResume) {
        targetResume = await JobResume.findOne({
          user_id: userObjectId,
          job_description_raw: { $exists: true, $ne: "" },
        })
          .select(resumeSelect)
          .sort({ updatedAt: -1, createdAt: -1 })
          .lean();
      }

      if (!targetResume) {
        targetResume = await JobResume.findOne({ user_id: userObjectId })
          .select(resumeSelect)
          .sort({ updatedAt: -1, createdAt: -1 })
          .lean();
      }

      if (trimmedLocalJd.length < 10 && !targetResume?.job_description_raw?.trim()) {
        latestAiAnalysis = await AiAnalysis.findOne({
          user_id: userObjectId,
          is_cleared: { $ne: true },
          job_description: { $exists: true, $ne: "" },
        })
          .select("job_description")
          .sort({ created_at: -1 })
          .lean();
      }
    } catch (err) {
      console.error("Error resolving active user context:", err);
    }
  }

  const aiAnalysisJd = latestAiAnalysis?.job_description?.trim() || "";
  const effectiveJd =
    trimmedLocalJd.length >= 10
      ? trimmedLocalJd
      : targetResume?.job_description_raw?.trim() || aiAnalysisJd || "";

  if (
    targetResume &&
    trimmedLocalJd.length >= 10 &&
    targetResume.job_description_raw?.trim() !== trimmedLocalJd
  ) {
    targetResume.job_description_raw = trimmedLocalJd;
    await JobResume.updateOne(
      { _id: targetResume._id },
      { $set: { job_description_raw: trimmedLocalJd } }
    ).catch(() => {});
  } else if (
    targetResume &&
    aiAnalysisJd.length >= 10 &&
    (!targetResume.job_description_raw || targetResume.job_description_raw.trim().length < 10)
  ) {
    targetResume.job_description_raw = aiAnalysisJd;
    await JobResume.updateOne(
      { _id: targetResume._id },
      { $set: { job_description_raw: aiAnalysisJd } }
    ).catch(() => {});
  }

  return {
    targetResume,
    latestAiAnalysis,
    effectiveJd,
    aiAnalysisJd,
  };
}

/**
 * Persists a freshly pasted JD from Job & Resume into MongoDB so Mock Interview stays synced immediately.
 */
export async function syncJobDescriptionForMock(
  userId: string,
  jobDescription: string,
  resumeId?: string
) {
  const trimmedJd = jobDescription.trim();
  if (!Types.ObjectId.isValid(userId)) {
    throw new Error("Invalid user ID");
  }

  const userObjectId = new Types.ObjectId(userId);
  let targetResume: any = null;

  if (resumeId && Types.ObjectId.isValid(resumeId)) {
    targetResume = await JobResume.findOne({
      _id: new Types.ObjectId(resumeId),
      user_id: userObjectId,
    });
  }

  if (!targetResume) {
    targetResume = await JobResume.findOne({ user_id: userObjectId }).sort({
      updatedAt: -1,
      createdAt: -1,
    });
  }

  const jdMeta = await extractJdMetadata(trimmedJd);

  if (targetResume) {
    targetResume.job_description_raw = trimmedJd;
    if (!targetResume.job_title && jdMeta.jobTitle) {
      targetResume.job_title = jdMeta.jobTitle;
    }
    await targetResume.save();
  } else {
    targetResume = await JobResume.create({
      user_id: userObjectId,
      resume_title: jdMeta.jobTitle || "Target Job Description",
      job_title: jdMeta.jobTitle || "",
      latest_company_name: jdMeta.company || "",
      job_description_raw: trimmedJd,
    });
  }

  return getMockInterviewTargetRole(userId, trimmedJd, targetResume._id.toString());
}

/**
 * Returns the candidate's active JD & target role details for Mock Interview setup.
 */
export async function getMockInterviewTargetRole(
  userId?: string,
  localJd?: string,
  resumeId?: string
) {
  const { targetResume, latestAiAnalysis, effectiveJd } = await resolveActiveUserContext(
    userId,
    localJd,
    resumeId
  );

  const hasJd = Boolean(effectiveJd && effectiveJd.length >= 10);
  if (!hasJd) {
    return {
      hasJd: false,
      resumeId: targetResume?._id?.toString() || "",
      jobTitle: "",
      company: "",
      skills: [],
      experience: "",
      matchScore: 0,
      jobDescription: "",
      resumeText: targetResume?.resume_raw_text || "",
    };
  }

  const jdMeta = await extractJdMetadata(effectiveJd);
  const analysisMatchesJd =
    Boolean(latestAiAnalysis?.job_description) &&
    latestAiAnalysis.job_description.trim() === effectiveJd;

  const skills =
    jdMeta.skills.length > 0
      ? jdMeta.skills
      : Array.isArray(targetResume?.skills) && targetResume.skills.length
      ? targetResume.skills.slice(0, 8)
      : [];

  return {
    hasJd: true,
    resumeId: targetResume?._id?.toString() || "",
    jobTitle: jdMeta.jobTitle || targetResume?.job_title || "Target Role",
    company: jdMeta.company || targetResume?.latest_company_name || "Target Company",
    skills,
    experience:
      jdMeta.experience ||
      (targetResume?.total_experience ? `${targetResume.total_experience}+ Years Exp` : "Role-Matched"),
    matchScore: analysisMatchesJd
      ? latestAiAnalysis.match_score || 0
      : targetResume?.job_description_raw?.trim() === effectiveJd
      ? targetResume?.ats_score || 0
      : 0,
    jobDescription: effectiveJd,
    resumeText: targetResume?.resume_raw_text || "",
  };
}

export async function chatWithAlex(params: {
  userId?: string;
  message: string;
  history?: Array<{ sender: string; text: string }>;
  targetRole?: string;
  category?: string;
  localJd?: string;
}) {
  const { userId, message, history = [], targetRole, category, localJd } = params;

  const { effectiveJd } = await resolveActiveUserContext(userId, localJd);
  const resolvedRole =
    targetRole?.trim() ||
    (effectiveJd ? (await extractJdMetadata(effectiveJd)).jobTitle : "") ||
    "Software Engineer";

  const systemPrompt = `You are Alex, an expert Staff AI Technical Interviewer & Engineering Career Coach at JobPrepAI.
The candidate is preparing for interviews for the role of "${resolvedRole}".
${category ? `Current interview focus category: "${category}".` : ""}
${effectiveJd ? `Target Job Description context:\n"""\n${effectiveJd}\n"""` : ""}

Guidelines:
1. Provide accurate, technically verified explanations grounded in the candidate's target role and JD.
2. Be encouraging, concise, clear, and structured with bold highlights and code snippets where relevant.
3. If the user asks in Marathi or Hindi, reply respectfully in that language or English with bilingual clarity.
4. Always suggest 3 to 5 relevant follow-up topic suggestions or practice questions.
5. Return pure JSON without markdown fences:
{
  "text": "Your detailed answer formatted in clean Markdown",
  "bulletItems": ["Suggested Follow-up Topic 1", "Suggested Follow-up Topic 2", "Suggested Follow-up Topic 3"]
}`;

  const recentHistory = history.slice(-6).map((h) => ({
    role: (h.sender === "user" ? "user" : "assistant") as "user" | "assistant",
    content: h.text,
  }));

  const completion = await groq.chat.completions.create({
    model: GROQ_MODEL,
    messages: [
      { role: "system", content: systemPrompt },
      ...recentHistory,
      { role: "user", content: message },
    ],
    response_format: { type: "json_object" },
    temperature: 0.3,
    max_tokens: 1500,
  });

  const parsed = parseJsonResponse<{ text?: string; bulletItems?: string[] }>(
    completion.choices[0]?.message?.content || "{}"
  );

  return {
    text: parsed.text || "Please share more details about what you would like to practice.",
    bulletItems: Array.isArray(parsed.bulletItems) ? parsed.bulletItems : [],
  };
}

function isNonAnswer(answer: string): boolean {
  const normalized = answer.trim().toLowerCase();
  if (normalized.length < 3) return true;
  return /^(skip|skipped|pass|idk|i\s*don'?t\s*know|dont\s*know|no\s*idea|none|na|n\/a|\?+|\.+|-+)$/.test(
    normalized
  );
}

/**
 * Evaluates a candidate's interview answer with strict technical accuracy against the question,
 * optional code snippet, difficulty level, and active Job Description.
 */
export async function evaluateAnswerWithGroq(params: {
  userId?: string;
  question: string;
  codeSnippet?: string;
  category?: string;
  hint?: string;
  answer: string;
  difficulty?: string;
  roleTitle?: string;
  localJd?: string;
  skipContextLookup?: boolean;
}): Promise<QuestionEvaluationResult> {
  const {
    userId,
    question,
    codeSnippet,
    category = "Technical",
    hint,
    answer,
    difficulty = "Medium",
    roleTitle,
    localJd,
    skipContextLookup = false,
  } = params;

  const effectiveJd = skipContextLookup
    ? (typeof localJd === "string" ? localJd.trim() : "")
    : (await resolveActiveUserContext(userId, localJd)).effectiveJd;
  const resolvedRole =
    roleTitle?.trim() ||
    (effectiveJd ? (await extractJdMetadata(effectiveJd)).jobTitle : "") ||
    "Target Role";

  const jdContext = effectiveJd
    ? `\nCandidate's Target JD Context:\n"""\n${effectiveJd}\n"""`
    : "";

  if (isNonAnswer(answer)) {
    let generatedModelAnswer =
      hint || "No valid answer was provided. Review the core concepts required by this question.";

    try {
      const modelCompletion = await groq.chat.completions.create({
        model: GROQ_MODEL,
        messages: [
          {
            role: "system",
            content: "Provide a concise, 100% technically accurate reference answer for the interview question. Return pure JSON.",
          },
          {
            role: "user",
            content: `Role: ${resolvedRole}
Difficulty: ${difficulty}
Question: "${question}"
${codeSnippet ? `Code Snippet:\n\`\`\`\n${codeSnippet}\n\`\`\`` : ""}
${hint ? `Reference Hint: "${hint}"` : ""}
Return JSON: { "modelAnswer": "Accurate 2-3 sentence reference answer including exact output/solution if applicable." }`,
          },
        ],
        response_format: { type: "json_object" },
        temperature: 0.1,
        max_tokens: 500,
      });
      const parsedModel = parseJsonResponse<{ modelAnswer?: string }>(
        modelCompletion.choices[0]?.message?.content || "{}"
      );
      if (parsedModel.modelAnswer?.trim()) {
        generatedModelAnswer = parsedModel.modelAnswer.trim();
      }
    } catch {}

    return {
      score: 0,
      verdict: "No Answer / Skipped",
      accuracyNote: "No substantive answer was submitted for this question, so 0 points were awarded.",
      strengths: [],
      improvements: [
        "Attempt the question by explaining your reasoning step-by-step, even if you are unsure of every detail.",
      ],
      modelAnswer: generatedModelAnswer,
      feedbackSummary: "Question skipped or no technical answer provided (0/100).",
    };
  }

  const prompt = `You are a strict Principal Technical Examiner grading a candidate's interview answer for 100% accuracy.

Role: ${resolvedRole}
Interview Category: ${category}
Difficulty Level: ${difficulty}
${jdContext}

Question Asked:
"${question}"
${codeSnippet ? `\nCode Snippet Provided to Candidate:\n\`\`\`\n${codeSnippet}\n\`\`\`` : ""}
${hint ? `\nKey Technical Reference: "${hint}"` : ""}

Candidate's Exact Submitted Answer:
"""
${answer}
"""

STRICT GRADING & FACT-CHECKING RULES:
1. Verify factual and technical accuracy FIRST against the ACTUAL Question Asked above. Judge fairly: if the candidate's answer is technically accurate, clear, and thoroughly answers all parts of the Question Asked, award 90-100 ("Correct")! Never penalize a valid answer for unrelated topics not asked in the question.
2. Do NOT be lenient or give generic praise to wrong, vague, off-topic, or nonsensical answers.
3. If a Code Snippet was given (e.g. Output-Based or Coding): trace the exact execution / code logic yourself. If the candidate's predicted output or code logic is wrong, explicitly state why it is wrong and mark verdict "Incorrect" or "Partially Correct" accordingly.
4. Explicitly reference what the candidate actually wrote in "accuracyNote" — state clearly what parts were accurate and what parts were factually wrong, incomplete, or missed.
5. Scoring Rubric (must match actual accuracy):
   - 90-100 ("Correct"): Completely accurate, thorough, handles edge cases/trade-offs expected at ${difficulty} difficulty.
   - 75-89 ("Correct"): Fundamentally right with only minor depth or edge-case omissions.
   - 50-74 ("Partially Correct"): Contains valid points but misses major concepts, has partial output/code errors, or lacks ${difficulty}-level depth.
   - 20-49 ("Incorrect"): Mostly wrong, superficial buzzwords, or significant technical misconceptions.
   - 0-19 ("Off-Topic / Incomplete"): Completely wrong, irrelevant, gibberish, or fails to address the question.
6. "strengths": ONLY list real technical strengths directly observed in the candidate's text. Return [] if the answer has no valid technical points — NEVER invent strengths.
7. "improvements": 0-3 concrete factual corrections or missing points specific to their answer (use [] or minor bonus tips if the answer is already comprehensive and 95-100).
8. "modelAnswer": Complete, 100% accurate reference answer (2-4 crisp sentences, including exact output or complexity if applicable).
9. "feedbackSummary": Accurate 1-sentence verdict summarizing why they earned this score.

Return ONLY pure JSON matching:
{
  "score": number,
  "verdict": "Correct" | "Partially Correct" | "Incorrect" | "Off-Topic / Incomplete",
  "accuracyNote": "string",
  "strengths": ["string"],
  "improvements": ["string"],
  "modelAnswer": "string",
  "feedbackSummary": "string"
}`;

  try {
    const completion = await groq.chat.completions.create({
      model: GROQ_MODEL,
      messages: [
        {
          role: "system",
          content:
            "You are a 100% rigorous technical interviewer. Grade strictly on factual correctness, never flatter wrong answers, never invent strengths, and return pure JSON only.",
        },
        { role: "user", content: prompt },
      ],
      response_format: { type: "json_object" },
      temperature: 0.1,
      max_tokens: 1400,
    });

    const parsed = parseJsonResponse<Partial<QuestionEvaluationResult>>(
      completion.choices[0]?.message?.content || "{}"
    );

    if (typeof parsed.score !== "number" || !Number.isFinite(parsed.score)) {
      throw new Error("AI evaluator returned an invalid score.");
    }

    const clampedScore = Math.round(Math.min(100, Math.max(0, parsed.score)));
    const validVerdicts = [
      "Correct",
      "Partially Correct",
      "Incorrect",
      "Off-Topic / Incomplete",
    ] as const;
    const verdict = validVerdicts.includes(parsed.verdict as any)
      ? (parsed.verdict as QuestionEvaluationResult["verdict"])
      : clampedScore >= 75
      ? "Correct"
      : clampedScore >= 50
      ? "Partially Correct"
      : clampedScore >= 20
      ? "Incorrect"
      : "Off-Topic / Incomplete";

    return {
      score: clampedScore,
      verdict,
      accuracyNote:
        typeof parsed.accuracyNote === "string" && parsed.accuracyNote.trim()
          ? parsed.accuracyNote.trim()
          : parsed.feedbackSummary?.trim() || "Evaluated against question and JD criteria.",
      strengths: Array.isArray(parsed.strengths)
        ? parsed.strengths.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
        : [],
      improvements: Array.isArray(parsed.improvements)
        ? parsed.improvements.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
        : clampedScore >= 90
        ? []
        : ["Expand with concrete technical details and edge cases."],
      modelAnswer:
        typeof parsed.modelAnswer === "string" && parsed.modelAnswer.trim()
          ? parsed.modelAnswer.trim()
          : hint || "Provide a complete, verified technical explanation.",
      feedbackSummary:
        typeof parsed.feedbackSummary === "string" && parsed.feedbackSummary.trim()
          ? parsed.feedbackSummary.trim()
          : `${verdict} (${clampedScore}/100).`,
    };
  } catch (error: any) {
    console.error("Groq evaluateAnswer failed:", error?.message || error);
    const err = new Error(
      `AI answer evaluation failed: ${error?.message || "Please retry submitting your answer."}`
    ) as Error & { isAiEvaluationError?: boolean };
    err.isAiEvaluationError = true;
    throw err;
  }
}

function getDifficultyCalibration(difficulty: string): string {
  switch (difficulty.toLowerCase()) {
    case "easy":
      return `EASY difficulty: Focus on core fundamentals, clear definitions, basic syntax/usage, and straightforward day-to-day scenarios from the JD. Avoid obscure distributed-systems edge cases.`;
    case "hard":
      return `HARD difficulty: Focus on deep runtime/framework internals, high-scale distributed architecture, subtle concurrency/memory/performance edge cases, security/failure recovery, and complex production debugging tailored to the JD.`;
    default:
      return `MEDIUM difficulty: Focus on practical engineering implementation, real-world debugging, API/state design trade-offs, integration patterns, and solid problem-solving directly from the JD.`;
  }
}

function buildCategoryDistribution(category: string, batchCount: number): string {
  const isMixed =
    category.toLowerCase().includes("master") ||
    category.toLowerCase().includes("50-question") ||
    category.toLowerCase().includes("mixed");

  if (!isMixed) {
    return `All ${batchCount} questions in this batch MUST belong strictly to "${category}".`;
  }

  const perCat = Math.floor(batchCount / MIXED_INTERVIEW_CATEGORIES.length);
  const remainder = batchCount % MIXED_INTERVIEW_CATEGORIES.length;
  const distribution = MIXED_INTERVIEW_CATEGORIES.map(
    (cat, idx) => `- ${cat}: ${perCat + (idx < remainder ? 1 : 0)} question(s)`
  ).join("\n");

  return `Distribute the ${batchCount} questions in this batch across these categories:\n${distribution}`;
}

/**
 * Generates the exact requested number of JD-tailored questions at the selected difficulty level.
 */
export async function generateDynamicQuestionsWithGroq(params: {
  userId?: string;
  category: string;
  count: number;
  difficulty: string;
  roleTitle?: string;
  jdText?: string;
  resumeId?: string;
  resumeText?: string;
}) {
  const { targetResume, effectiveJd } = await resolveActiveUserContext(
    params.userId,
    params.jdText,
    params.resumeId
  );

  const effectiveJdText = effectiveJd;
  const effectiveResumeText = params.resumeText?.trim() || targetResume?.resume_raw_text?.trim() || "";

  // Strict check: DO NOT give dummy questions if no JD exists
  if (!effectiveJdText || effectiveJdText.length < 10) {
    return {
      success: false,
      noJd: true,
      message:
        "No Job Description (JD) found for your account. Please upload or paste your target Job Description in the Job & Resume section first.",
      data: [],
    };
  }

  const jdMeta = await extractJdMetadata(effectiveJdText);
  const effectiveRoleTitle = params.roleTitle?.trim() || jdMeta.jobTitle || "Target Role";
  const targetCompany = jdMeta.company || targetResume?.latest_company_name || "Target Company";
  const targetSkills =
    jdMeta.skills.length > 0
      ? jdMeta.skills
      : Array.isArray(targetResume?.skills)
      ? targetResume.skills
      : [];

  const requestedCount = Math.min(Math.max(1, Math.round(Number(params.count) || 10)), 50);
  const difficulty = params.difficulty || "Medium";
  const difficultyGuide = getDifficultyCalibration(difficulty);

  const collected: GeneratedQuestionItem[] = [];
  const seenNormalized = new Set<string>();
  const maxBatchSize = 10;
  const maxAttempts = Math.ceil(requestedCount / maxBatchSize) + 3;
  let lastError: any = null;

  for (let attempt = 0; attempt < maxAttempts && collected.length < requestedCount; attempt++) {
    const remaining = requestedCount - collected.length;
    const batchCount = Math.min(maxBatchSize, remaining);
    const categoryGuide = buildCategoryDistribution(params.category, batchCount);

    const existingListPrompt =
      collected.length > 0
        ? `\nDO NOT repeat or rephrase any of these already-generated questions:\n${collected
            .map((q, i) => `${i + 1}. ${q.q}`)
            .join("\n")}\n`
        : "";

    const prompt = `You are a Principal Technical Interviewer at "${targetCompany}" interviewing for "${effectiveRoleTitle}".

Target Job Description (JD):
---
${effectiveJdText}
---
${
  effectiveResumeText
    ? `\nCandidate Resume Context:\n---\n${effectiveResumeText}\n---`
    : ""
}

Requirements:
- Difficulty Level: ${difficulty}
- ${difficultyGuide}
- Exact Questions Needed in This Response: ${batchCount} (MUST return exactly ${batchCount} items in "questions" array)
- ${categoryGuide}
${existingListPrompt}
MANDATORY RULES:
1. Every question MUST directly test skills, languages, frameworks, tools, architecture, or responsibilities explicitly present in the Job Description above.
2. NEVER output generic boilerplate unrelated to the JD.
3. For "Output-Based & Snippets", you MUST include realistic code in "codeSnippet" using the language/framework from the JD.
4. For "Technical & Coding", include starter code or problem signature in "codeSnippet" where appropriate.
5. Every question's depth and complexity MUST match "${difficulty}" difficulty.

Return strictly valid pure JSON:
{
  "questions": [
    {
      "id": 1,
      "category": "Category Name",
      "q": "Clear, JD-specific interview question?",
      "codeSnippet": "code snippet or null",
      "hint": "Key concepts and expected technical points"
    }
  ]
}`;

    try {
      const completion = await groq.chat.completions.create({
        model: GROQ_MODEL,
        messages: [
          {
            role: "system",
            content: `You create exact-count (${batchCount}), ${difficulty}-difficulty interview questions strictly derived from the Job Description. Return pure JSON only.`,
          },
          { role: "user", content: prompt },
        ],
        response_format: { type: "json_object" },
        temperature: 0.35,
        max_tokens: 4096,
      });

      const parsed = parseJsonResponse<{ questions?: any[] }>(
        completion.choices[0]?.message?.content || "{}"
      );

      if (Array.isArray(parsed.questions)) {
        for (const item of parsed.questions) {
          if (collected.length >= requestedCount) break;
          const qText = typeof item?.q === "string" ? item.q.trim() : "";
          if (!qText) continue;

          const normKey = qText.toLowerCase().replace(/\s+/g, " ");
          if (seenNormalized.has(normKey)) continue;
          seenNormalized.add(normKey);

          const rawSnippet = typeof item.codeSnippet === "string" ? item.codeSnippet.trim() : "";
          collected.push({
            id: collected.length + 1,
            category:
              typeof item.category === "string" && item.category.trim()
                ? item.category.trim()
                : params.category,
            difficulty,
            q: qText,
            codeSnippet:
              rawSnippet && rawSnippet.toLowerCase() !== "null" ? rawSnippet : undefined,
            hint:
              typeof item.hint === "string" && item.hint.trim()
                ? item.hint.trim()
                : undefined,
          });
        }
      }
    } catch (error: any) {
      lastError = error;
      console.warn(
        `Groq generateDynamicQuestions attempt ${attempt + 1} failed:`,
        error?.message || error
      );
      const errMsg = String(error?.message || "");
      if (errMsg.includes("rate_limit") || errMsg.includes("429") || error?.status === 429) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
    }
  }

  if (collected.length === 0) {
    return {
      success: false,
      message: `Failed to generate questions from your JD: ${
        lastError?.message || "AI service unavailable"
      }`,
      data: [],
    };
  }

  return {
    success: true,
    data: collected.slice(0, requestedCount).map((q, idx) => ({ ...q, id: idx + 1 })),
    requestedCount,
    generatedCount: Math.min(collected.length, requestedCount),
    difficulty,
    roleTitle: effectiveRoleTitle,
    company: targetCompany,
    skills: targetSkills,
  };
}

function deriveRecommendationFromScore(score: number): string {
  if (score >= 85) return "Strong Hire Recommendation";
  if (score >= 70) return "Hire Recommendation";
  if (score >= 55) return "Leaning Hire";
  return "Needs Improvement";
}

function buildDeterministicScorecardFromEvaluations(
  evaluations: QuestionEvaluationResult[],
  questions: Array<{ q: string; category?: string }>,
  overallScore: number
) {
  const byCategory = new Map<string, number[]>();
  questions.forEach((q, idx) => {
    const cat = q.category || "Technical";
    const list = byCategory.get(cat) || [];
    list.push(evaluations[idx]?.score ?? 0);
    byCategory.set(cat, list);
  });

  const aspects = Array.from(byCategory.entries())
    .slice(0, 4)
    .map(([cat, scores]) => {
      const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
      return {
        aspect: cat,
        score: avg,
        note:
          avg >= 80
            ? `Strong accuracy across ${scores.length} question(s) in ${cat}.`
            : avg >= 55
            ? `Partial accuracy in ${cat}; review missed technical details.`
            : `Needs significant improvement in ${cat} based on your submitted answers.`,
      };
    });

  return {
    overallScore,
    recommendation: deriveRecommendationFromScore(overallScore),
    techAccuracy: overallScore,
    communication: overallScore,
    problemSolving: overallScore,
    aspects:
      aspects.length > 0
        ? aspects
        : [
            {
              aspect: "Overall Technical Accuracy",
              score: overallScore,
              note: "Computed directly from your evaluated question responses.",
            },
          ],
  };
}

/**
 * Generates an accurate performance scorecard grounded in per-question evaluations and persists
 * the real per-question feedback to MongoDB MockInterviewsReport.
 */
export async function generateMockScorecardWithGroq(params: {
  interviewType: string;
  difficulty: string;
  questions: Array<{ q: string; category?: string; codeSnippet?: string; hint?: string }>;
  answers: string[];
  evaluations?: Array<Partial<QuestionEvaluationResult>>;
  roleTitle?: string;
  localJd?: string;
  userId?: string;
}) {
  const {
    interviewType,
    difficulty,
    questions,
    answers,
    evaluations: providedEvaluations,
    roleTitle,
    localJd,
    userId,
  } = params;

  const { targetResume, effectiveJd } = await resolveActiveUserContext(userId, localJd);
  const effectiveRole =
    roleTitle?.trim() ||
    (effectiveJd ? (await extractJdMetadata(effectiveJd)).jobTitle : "") ||
    targetResume?.job_title ||
    "Target Role";

  // Ensure every question has a real per-question evaluation
  const evaluations: QuestionEvaluationResult[] = new Array(questions.length);
  const missingIndices: number[] = [];

  for (let i = 0; i < questions.length; i++) {
    const provided = providedEvaluations?.[i];
    if (provided && typeof provided.score === "number" && Number.isFinite(provided.score)) {
      evaluations[i] = {
        score: Math.round(Math.min(100, Math.max(0, provided.score))),
        verdict: (provided.verdict as QuestionEvaluationResult["verdict"]) || "Partially Correct",
        accuracyNote: provided.accuracyNote || provided.feedbackSummary || "",
        strengths: Array.isArray(provided.strengths) ? provided.strengths : [],
        improvements: Array.isArray(provided.improvements) ? provided.improvements : [],
        modelAnswer: provided.modelAnswer || questions[i]?.hint || "",
        feedbackSummary: provided.feedbackSummary || provided.accuracyNote || "",
      };
    } else {
      missingIndices.push(i);
    }
  }

  // Evaluate any missing questions (e.g. Phase 2 live session) in small concurrent batches
  const concurrency = 4;
  for (let start = 0; start < missingIndices.length; start += concurrency) {
    const chunk = missingIndices.slice(start, start + concurrency);
    await Promise.all(
      chunk.map(async (idx) => {
        const q = questions[idx];
        try {
          evaluations[idx] = await evaluateAnswerWithGroq({
            userId,
            question: q.q,
            codeSnippet: q.codeSnippet,
            category: q.category || interviewType,
            hint: q.hint,
            answer: answers[idx] || "",
            difficulty,
            roleTitle: effectiveRole,
            localJd: effectiveJd,
            skipContextLookup: true,
          });
        } catch {
          const ansText = (answers[idx] || "").trim();
          const skipped = isNonAnswer(ansText);
          evaluations[idx] = {
            score: skipped ? 0 : 50,
            verdict: skipped ? "No Answer / Skipped" : "Partially Correct",
            accuracyNote: skipped
              ? "No answer was submitted."
              : "Answer recorded; detailed AI re-evaluation could not complete.",
            strengths: [],
            improvements: ["Review the reference concepts for this question."],
            modelAnswer: q.hint || "",
            feedbackSummary: skipped ? "Question skipped (0/100)." : "Recorded for review.",
          };
        }
      })
    );
  }

  const overallScore =
    evaluations.length > 0
      ? Math.round(evaluations.reduce((sum, ev) => sum + ev.score, 0) / evaluations.length)
      : 0;

  let result = buildDeterministicScorecardFromEvaluations(evaluations, questions, overallScore);

  if (questions.length > 0) {
    const summaryDigest = questions
      .slice(0, 50)
      .map((q, idx) => {
        const ev = evaluations[idx];
        return `Q${idx + 1} [${q.category || interviewType}] Score: ${ev.score}/100 (${ev.verdict}) | Summary: ${ev.feedbackSummary}`;
      })
      .join("\n");

    const prompt = `You are an Executive Engineering Hiring Board summarizing a completed mock interview.
Role: ${effectiveRole}
Interview Type: ${interviewType}
Difficulty: ${difficulty}
Verified Overall Mean Score: ${overallScore}/100

Per-Question Verified Evaluations:
${summaryDigest}

Synthesize 4 concise evaluation aspects strictly consistent with the verified scores above (do NOT inflate scores when answers were wrong or skipped):
Return pure JSON:
{
  "recommendation": "Strong Hire Recommendation" | "Hire Recommendation" | "Leaning Hire" | "Needs Improvement",
  "techAccuracy": <integer 0-100 consistent with technical scores>,
  "communication": <integer 0-100 consistent with explanation clarity>,
  "problemSolving": <integer 0-100 consistent with coding/design scores>,
  "aspects": [
    { "aspect": "string", "score": number, "note": "specific diagnostic note based on actual performance" }
  ]
}`;

    try {
      const completion = await groq.chat.completions.create({
        model: GROQ_MODEL,
        messages: [
          {
            role: "system",
            content:
              "Synthesize an objective hiring scorecard strictly grounded in the verified per-question scores. Return pure JSON only.",
          },
          { role: "user", content: prompt },
        ],
        response_format: { type: "json_object" },
        temperature: 0.1,
        max_tokens: 1200,
      });

      const parsed = parseJsonResponse<{
        recommendation?: string;
        techAccuracy?: number;
        communication?: number;
        problemSolving?: number;
        aspects?: Array<{ aspect: string; score: number; note: string }>;
      }>(completion.choices[0]?.message?.content || "{}");

      result = {
        overallScore,
        recommendation: parsed.recommendation || deriveRecommendationFromScore(overallScore),
        techAccuracy:
          typeof parsed.techAccuracy === "number"
            ? Math.round(Math.min(100, Math.max(0, parsed.techAccuracy)))
            : overallScore,
        communication:
          typeof parsed.communication === "number"
            ? Math.round(Math.min(100, Math.max(0, parsed.communication)))
            : overallScore,
        problemSolving:
          typeof parsed.problemSolving === "number"
            ? Math.round(Math.min(100, Math.max(0, parsed.problemSolving)))
            : overallScore,
        aspects:
          Array.isArray(parsed.aspects) && parsed.aspects.length > 0
            ? parsed.aspects.map((a) => ({
                aspect: String(a.aspect || "Performance"),
                score:
                  typeof a.score === "number"
                    ? Math.round(Math.min(100, Math.max(0, a.score)))
                    : overallScore,
                note: String(a.note || ""),
              }))
            : result.aspects,
      };
    } catch (error) {
      console.warn("Groq scorecard synthesis fallback to deterministic summary:", error);
    }
  }

  // Persist to MockInterviewsReport with REAL per-question scores & feedback
  if (userId && Types.ObjectId.isValid(userId)) {
    try {
      const userObjectId = new Types.ObjectId(userId);
      const latestResume =
        targetResume ||
        (await JobResume.findOne({ user_id: userObjectId })
          .select("_id")
          .sort({ updatedAt: -1, createdAt: -1 })
          .lean());

      const attemptedCount = answers.filter((a) => !isNonAnswer(a || "")).length;

      await MockInterviewsReport.create({
        user_id: userObjectId,
        job_resume_id: latestResume?._id,
        interview_type: interviewType || "Mock Interview",
        role: effectiveRole,
        interview_date: new Date(),
        duration_minutes: Math.max(5, questions.length * 3),
        attempted_questions: attemptedCount,
        score: result.overallScore,
        grade:
          result.overallScore >= 90
            ? "A+"
            : result.overallScore >= 80
            ? "A"
            : result.overallScore >= 70
            ? "B+"
            : result.overallScore >= 55
            ? "B"
            : "C",
        tech_accuracy: result.techAccuracy,
        communication: result.communication,
        problem_solving: result.problemSolving,
        question_feedback: questions.map((q, idx) => {
          const ev = evaluations[idx];
          return {
            q: q.q,
            score: `${ev.score}/100`,
            note: `[${ev.verdict}] ${ev.accuracyNote || ev.feedbackSummary}`,
          };
        }),
      });
    } catch (saveErr) {
      console.error("Failed to save MockInterviewsReport to database:", saveErr);
    }
  }

  return result;
}
