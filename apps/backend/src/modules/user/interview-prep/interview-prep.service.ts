import { createHash } from "crypto";
import { Types } from "mongoose";
import { groq, GROQ_MODEL, GROQ_MAX_TOKENS } from "../../../config/groq.config";
import { JobResume } from "../resume/resume.model";
import { AiAnalysis } from "../ai-analysis/ai-analysis.model";
import { QuestionCategory } from "./question-category.model";
import { Question } from "./question.model";
import { StudyPlan } from "./study-plan.model";
import { SubscriptionModel } from "../subscriptions/subscription.model";
import { UserModel } from "../users/user.model";

const inFlightPrepGenerations = new Map<string, Promise<InterviewPrepData | null>>();

function hashJobDescription(jd: string): string {
  return createHash("sha256").update(jd.trim()).digest("hex");
}

function extractRoleFromJd(jdText: string): string {
  const firstLine = (jdText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length >= 3 && l.length <= 80);
  if (!firstLine) return "";
  return firstLine.replace(/^(?:job\s*title|role|position)\s*[:\-]\s*/i, "").trim().slice(0, 60);
}

export interface QuestionItem {
  id: string;
  q: string;
  answer: string;
  keyPoints: string[];
}

export interface QuestionBankCategory {
  category: string;
  count: number;
  icon: string;
  color: string;
  questions: QuestionItem[];
}

export interface StudyPlanItem {
  id?: string;
  day: string;
  focus: string;
  items: number;
  status: "done" | "in-progress" | "upcoming";
  questionBankId?: string;
  categoryTitle?: string;
  categoryIcon?: string;
  categoryColor?: string;
  keyQuestions?: string[];
}

export interface InterviewPrepData {
  jobTitle: string;
  questionBanks: QuestionBankCategory[];
  studyPlan: StudyPlanItem[];
  hasActiveSubscription: boolean;
  totalQuestions: number;
}

function repairTruncatedJSON(jsonStr: string): string {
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

export async function getExistingInterviewPrep(
  userId: string,
  expectedJobDescription?: string,
  jobResumeId?: string,
  knownHasActiveSubscription?: boolean
): Promise<InterviewPrepData | null> {
  const userObjectId = Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : null;
  if (!userObjectId) return null;

  // 1. Find user's latest JobResume with a job description
  const resumeSelect = "_id job_description_raw job_title";
  let latestJobResume: any = null;
  if (jobResumeId && Types.ObjectId.isValid(jobResumeId)) {
    latestJobResume = await JobResume.findOne({
      _id: new Types.ObjectId(jobResumeId),
      user_id: userObjectId,
    })
      .select(resumeSelect)
      .lean();
  }
  if (!latestJobResume || !latestJobResume.job_description_raw) {
    latestJobResume = await JobResume.findOne({
      user_id: userObjectId,
      job_description_raw: { $exists: true, $ne: "" },
    })
      .select(resumeSelect)
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean();
  }
  if (!latestJobResume || !latestJobResume.job_description_raw) {
    return null;
  }

  const trimmedExpectedJd = expectedJobDescription?.trim();
  if (
    trimmedExpectedJd &&
    trimmedExpectedJd.length >= 10 &&
    latestJobResume.job_description_raw.trim() !== trimmedExpectedJd
  ) {
    return null;
  }

  // 2. Check if user has an active subscription (skip if caller already resolved it)
  let hasActiveSubscription = Boolean(knownHasActiveSubscription);
  const subCheckPromise =
    typeof knownHasActiveSubscription === "boolean"
      ? Promise.resolve(knownHasActiveSubscription)
      : Promise.all([
          SubscriptionModel.findOne({
            userId: userObjectId,
            expiryDate: { $gte: new Date() },
          })
            .select("_id")
            .lean(),
          UserModel.findById(userObjectId).select("plan planExpiry").lean(),
        ])
          .then(([activeSub, userDoc]: any) =>
            Boolean(
              activeSub ||
                (userDoc?.plan &&
                  userDoc.plan !== "None" &&
                  userDoc.plan !== "Free" &&
                  (!userDoc.planExpiry || new Date(userDoc.planExpiry) >= new Date()))
            )
          )
          .catch((err) => {
            console.warn("Could not check subscription status:", err);
            return false;
          });

  // 3. Check if QuestionCategories exist in MongoDB (in parallel with subscription check)
  const [resolvedSubActive, existingCategories] = await Promise.all([
    subCheckPromise,
    QuestionCategory.find({ job_resume_id: latestJobResume._id }).lean(),
  ]);
  hasActiveSubscription = resolvedSubActive;

  if (existingCategories.length === 0) {
    return null;
  }

  const categoryIds = existingCategories.map((c) => c._id);
  const [allQuestions, existingStudyPlan] = await Promise.all([
    Question.find({ category_id: { $in: categoryIds } }).lean(),
    StudyPlan.find({ job_resume_id: latestJobResume._id }).sort({ day: 1 }).lean(),
  ]);
  if (allQuestions.length === 0) {
    return null;
  }

  const descPrefix = "Tailored interview questions for ";
  const firstDesc = existingCategories[0]?.category_description || "";
  const resolvedRoleTitle = firstDesc.startsWith(descPrefix)
    ? firstDesc.slice(descPrefix.length).trim()
    : extractRoleFromJd(latestJobResume.job_description_raw) ||
      latestJobResume.job_title ||
      "Target Role";

  const questionBanks: QuestionBankCategory[] = existingCategories.map((cat) => {
    const catQuestions = allQuestions
      .filter((q) => q.category_id.toString() === cat._id.toString())
      .map((q) => ({
        id: q._id.toString(),
        q: q.question,
        answer: q.answer,
        keyPoints: Array.isArray(q.tags) ? q.tags : [],
      }));

    return {
      category: cat.category_title,
      count: cat.count || catQuestions.length * 3 + 2,
      icon: cat.icon || "◈",
      color: cat.color || "#7c3aed",
      questions: catQuestions,
    };
  });

  let studyPlan: StudyPlanItem[] = [];

  // Check if existing study plan needs upgrade with category links & question mappings
  const needsUpgrade =
    existingStudyPlan.length !== questionBanks.length ||
    existingStudyPlan.some(
      (sp) =>
        !sp.category_title ||
        sp.focus === "React Fiber & Core Internals" ||
        sp.focus === "Frontend Security & PCI-DSS"
    );

  if (needsUpgrade) {
    const generatedPlan = buildStudyPlanFromCategories(
      resolvedRoleTitle,
      questionBanks,
      existingCategories
    );

    await StudyPlan.deleteMany({ job_resume_id: latestJobResume._id });
    if (generatedPlan.length > 0) {
      const createdDocs = await StudyPlan.insertMany(
        generatedPlan.map((sp) => ({
          user_id: userObjectId,
          job_resume_id: latestJobResume._id,
          question_bank_id: sp.questionBankId ? new Types.ObjectId(sp.questionBankId) : undefined,
          day: sp.day,
          topic: sp.focus,
          focus: sp.focus,
          total_questions: sp.items,
          items: sp.items,
          status: sp.status,
          category_title: sp.categoryTitle,
          category_icon: sp.categoryIcon,
          category_color: sp.categoryColor,
          key_questions: sp.keyQuestions || [],
        }))
      );
      for (let i = 0; i < generatedPlan.length; i++) {
        generatedPlan[i].id = createdDocs[i]?._id?.toString() || generatedPlan[i].id;
      }
    }
    studyPlan = generatedPlan;
  } else {
    studyPlan = existingStudyPlan.map((sp) => ({
      id: sp._id.toString(),
      day: sp.day,
      focus: sp.focus || sp.topic,
      items: sp.items || sp.total_questions || 10,
      status: (sp.status as any) || "upcoming",
      questionBankId: sp.question_bank_id ? sp.question_bank_id.toString() : undefined,
      categoryTitle: sp.category_title || undefined,
      categoryIcon: sp.category_icon || undefined,
      categoryColor: sp.category_color || undefined,
      keyQuestions: Array.isArray(sp.key_questions) ? sp.key_questions : [],
    }));
  }

  const totalQuestions = questionBanks.reduce((acc, b) => acc + (b.count || b.questions.length), 0);

  return {
    jobTitle: resolvedRoleTitle,
    questionBanks,
    studyPlan,
    hasActiveSubscription,
    totalQuestions,
  };
}

export async function generateInterviewPrep(
  userId: string,
  options?: {
    jobDescription?: string;
    jobResumeId?: string;
    knownHasActiveSubscription?: boolean;
  }
): Promise<InterviewPrepData | null> {
  const userObjectId = Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : null;
  if (!userObjectId) return null;

  const providedJd = options?.jobDescription?.trim() || "";
  const providedResumeId =
    options?.jobResumeId && Types.ObjectId.isValid(options.jobResumeId)
      ? options.jobResumeId
      : undefined;

  // 1. Resolve target JobResume and Job Description
  const resumeSelect = "_id job_description_raw job_title";
  let latestJobResume: any = null;
  if (providedResumeId) {
    latestJobResume = await JobResume.findOne({
      _id: new Types.ObjectId(providedResumeId),
      user_id: userObjectId,
    })
      .select(resumeSelect)
      .lean();
  }

  if (providedJd.length >= 10) {
    if (!latestJobResume) {
      latestJobResume = await JobResume.findOne({ user_id: userObjectId })
        .select(resumeSelect)
        .sort({ updatedAt: -1, createdAt: -1 })
        .lean();
    }
    if (latestJobResume) {
      if (latestJobResume.job_description_raw?.trim() !== providedJd) {
        latestJobResume.job_description_raw = providedJd;
        await JobResume.updateOne(
          { _id: latestJobResume._id },
          { $set: { job_description_raw: providedJd } }
        );
      }
    } else {
      const created = await JobResume.create({
        user_id: userObjectId,
        resume_title: extractRoleFromJd(providedJd) || "Target Job Description",
        job_title: extractRoleFromJd(providedJd) || "",
        job_description_raw: providedJd,
      });
      latestJobResume = created.toObject();
    }
  } else {
    if (!latestJobResume || !latestJobResume.job_description_raw) {
      latestJobResume = await JobResume.findOne({
        user_id: userObjectId,
        job_description_raw: { $exists: true, $ne: "" },
      })
        .select(resumeSelect)
        .sort({ updatedAt: -1, createdAt: -1 })
        .lean();
    }
    if (!latestJobResume || !latestJobResume.job_description_raw) {
      const latestAnalysis: any = await AiAnalysis.findOne({
        user_id: userObjectId,
        is_cleared: { $ne: true },
        job_description: { $exists: true, $ne: "" },
      })
        .select("job_description")
        .sort({ created_at: -1 })
        .lean();

      if (latestAnalysis?.job_description) {
        if (latestJobResume) {
          latestJobResume.job_description_raw = latestAnalysis.job_description;
          await JobResume.updateOne(
            { _id: latestJobResume._id },
            { $set: { job_description_raw: latestAnalysis.job_description } }
          );
        } else {
          const created = await JobResume.create({
            user_id: userObjectId,
            resume_title: extractRoleFromJd(latestAnalysis.job_description) || "Target Job Description",
            job_title: extractRoleFromJd(latestAnalysis.job_description) || "",
            job_description_raw: latestAnalysis.job_description,
          });
          latestJobResume = created.toObject();
        }
      }
    }
  }

  if (!latestJobResume || !latestJobResume.job_description_raw || latestJobResume.job_description_raw.trim().length < 10) {
    return null;
  }

  const jdText = latestJobResume.job_description_raw;
  const lockKey = `${userId}:${latestJobResume._id.toString()}:${hashJobDescription(jdText)}`;
  const existingFlight = inFlightPrepGenerations.get(lockKey);
  if (existingFlight) {
    return existingFlight;
  }

  const generationPromise = (async (): Promise<InterviewPrepData | null> => {
    // 2. Check if user has an active subscription
    let hasActiveSubscription = Boolean(options?.knownHasActiveSubscription);
    if (typeof options?.knownHasActiveSubscription !== "boolean") {
      try {
        const [activeSub, userDoc]: any = await Promise.all([
          SubscriptionModel.findOne({
            userId: userObjectId,
            expiryDate: { $gte: new Date() },
          })
            .select("_id")
            .lean(),
          UserModel.findById(userObjectId).select("plan planExpiry").lean(),
        ]);
        const hasPaidPlan = Boolean(
          userDoc?.plan &&
          userDoc.plan !== "None" &&
          userDoc.plan !== "Free" &&
          (!userDoc.planExpiry || new Date(userDoc.planExpiry) >= new Date())
        );
        hasActiveSubscription = Boolean(activeSub || hasPaidPlan);
      } catch (err) {
        console.warn("Could not check subscription status:", err);
      }
    }

    // 3. Generate with Groq strictly based on the pasted Job Description
    const fallbackJdRole = extractRoleFromJd(jdText) || latestJobResume.job_title || "Target Role";

    const prompt = `
You are an expert technical hiring manager and interview coach.
Analyze the target JOB DESCRIPTION below and create a comprehensive Interview Preparation Kit tailored specifically to this exact job description, its responsibilities, and its required tech stack/domain.

TARGET ROLE HINT: "${fallbackJdRole}"

JOB DESCRIPTION:
"""
${jdText}
"""

Instructions:
1. Identify the exact target role from the JOB DESCRIPTION (e.g. Full Stack Developer, Frontend Engineer, Backend Developer, Data Analyst, UI/UX Designer, DevOps Engineer, Mobile Developer, QA Engineer, etc.) and put it in "roleIdentified".
2. You MUST generate EXACTLY 4 tailored Question Categories:
   - Category 1: "Behavioral (STAR Method)" (icon: "◷", color: "#7c3aed", count: 14)
   - Category 2: Deep Technical Architecture or Core Domain based on the JD (icon: "◈", color: "#06b6d4", count: 16)
   - Category 3: Technology Deep Dive (the specific frameworks, languages, or tools mentioned in the JD) (icon: "◎", color: "#10b981", count: 20)
   - Category 4: Role & Project Practical Application (real-world scenarios, testing, scaling, or case studies from the JD) (icon: "◉", color: "#f59e0b", count: 12)
3. Under each of the 4 categories, write 4 in-depth interview questions specifically grounded in the skills, tools, and responsibilities mentioned in the JOB DESCRIPTION above.
   - For each question provide:
     - "q": A realistic, high-signal interview question directly relevant to this JD.
     - "answer": A concise yet comprehensive senior model answer (2 to 4 impactful sentences) addressing the exact technologies/requirements in the JD.
     - "keyPoints": Array of 3 concise takeaway bullets.
4. Generate a 7-Day Study Plan ("Day 1" to "Day 7") where each day directly maps to and prepares for the questions generated in the 4 categories:
   - Day 1: Behavioral & STAR Method Questions (Category 1)
   - Day 2: System Architecture & Core Domain Questions (Category 2 Part 1)
   - Day 3: Infrastructure, Caching & Scaling Questions (Category 2 Part 2)
   - Day 4: Core Framework Internals & Language Depth (Category 3 Part 1)
   - Day 5: State, APIs, Databases & Testing (Category 3 Part 2)
   - Day 6: Real-World Scenarios & Edge Cases (Category 4)
   - Day 7: Full Mock Simulation synthesizing questions across all 4 categories

Return strict, valid JSON matching this schema:
{
  "roleIdentified": "<exact role title from the JD>",
  "categories": [
    {
      "category": "<Category Name>",
      "count": <integer, e.g. 14>,
      "icon": "<icon character, e.g. ◷ or ◈ or ◎ or ◉>",
      "color": "<hex color e.g. #7c3aed or #06b6d4 or #10b981 or #f59e0b>",
      "questions": [
        {
          "id": "q1",
          "q": "<Question text>",
          "answer": "<Model answer text>",
          "keyPoints": ["<bullet 1>", "<bullet 2>", "<bullet 3>"]
        }
      ]
    }
  ],
  "studyPlan": [
    {
      "day": "Day 1",
      "focus": "<Focus topic>",
      "items": 14,
      "status": "done"
    }
  ]
}

No markdown code fences, pure valid JSON.
`;

    let parsed: any = null;

    try {
      const completion = await groq.chat.completions.create({
        model: GROQ_MODEL,
        messages: [
          {
            role: "system",
            content:
              "You are an expert interview evaluator. Always return pure JSON matching the requested structure without markdown fences. You must include all 4 categories and all 7 days of the study plan, tailored strictly to the provided Job Description.",
          },
          {
            role: "user",
            content: prompt,
          },
        ],
        temperature: 0.3,
        response_format: { type: "json_object" },
        max_tokens: 4096,
      });

      const raw = completion.choices[0]?.message?.content || "{}";
      const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();

      try {
        parsed = JSON.parse(cleaned);
      } catch {
        parsed = JSON.parse(repairTruncatedJSON(raw));
      }
    } catch (aiErr) {
      console.error("Groq AI question generation failed:", aiErr);
      return null;
    }

    if (!parsed || !Array.isArray(parsed.categories) || parsed.categories.length === 0) {
      return null;
    }

    const resolvedJobTitle =
      typeof parsed.roleIdentified === "string" && parsed.roleIdentified.trim().length > 0
        ? parsed.roleIdentified.trim()
        : fallbackJdRole;

    // 4. Clean up any existing records for this job resume before creating new ones
    const oldCategories = await QuestionCategory.find({ job_resume_id: latestJobResume._id })
      .select("_id")
      .lean();
    const oldCatIds = oldCategories.map((c) => c._id);
    await Promise.all([
      oldCatIds.length > 0 ? Question.deleteMany({ category_id: { $in: oldCatIds } }) : Promise.resolve(),
      QuestionCategory.deleteMany({ job_resume_id: latestJobResume._id }),
      StudyPlan.deleteMany({ job_resume_id: latestJobResume._id }),
    ]);

    // 6. Persist to MongoDB using bulk insertMany
    const categoryPayloads = parsed.categories.map((cat: any, catIdx: number) => ({
      user_id: userObjectId,
      job_resume_id: latestJobResume._id,
      category_title: String(cat.category || `Category ${catIdx + 1}`),
      category_description: `Tailored interview questions for ${resolvedJobTitle}`,
      icon: String(cat.icon || ["◷", "◈", "◎", "◉"][catIdx % 4]),
      color: String(cat.color || ["#7c3aed", "#06b6d4", "#10b981", "#f59e0b"][catIdx % 4]),
      count: typeof cat.count === "number" ? cat.count : 14,
    }));

    const createdCatDocs: any[] =
      categoryPayloads.length > 0 ? await QuestionCategory.insertMany(categoryPayloads) : [];

    const questionPayloads: any[] = [];
    const questionCountsPerCat: number[] = [];
    for (let catIdx = 0; catIdx < parsed.categories.length; catIdx++) {
      const cat = parsed.categories[catIdx];
      const catDoc = createdCatDocs[catIdx];
      const rawQuestions = Array.isArray(cat.questions) ? cat.questions : [];
      questionCountsPerCat.push(rawQuestions.length);
      for (const q of rawQuestions) {
        questionPayloads.push({
          user_id: userObjectId,
          category_id: catDoc._id,
          question: String(q.q || "Interview Question"),
          answer: String(q.answer || "Model Answer"),
          tags: Array.isArray(q.keyPoints)
            ? q.keyPoints.filter((kp: any) => typeof kp === "string")
            : [],
        });
      }
    }

    const createdQDocs =
      questionPayloads.length > 0 ? await Question.insertMany(questionPayloads) : [];

    const formattedQuestionBanks: QuestionBankCategory[] = [];
    let qOffset = 0;
    for (let catIdx = 0; catIdx < parsed.categories.length; catIdx++) {
      const catPayload = categoryPayloads[catIdx];
      const len = questionCountsPerCat[catIdx] || 0;
      const slice = createdQDocs.slice(qOffset, qOffset + len);
      qOffset += len;
      formattedQuestionBanks.push({
        category: catPayload.category_title,
        count: catPayload.count,
        icon: catPayload.icon,
        color: catPayload.color,
        questions: slice.map((qDoc: any) => ({
          id: qDoc._id.toString(),
          q: qDoc.question,
          answer: qDoc.answer,
          keyPoints: Array.isArray(qDoc.tags) ? qDoc.tags : [],
        })),
      });
    }

    // 7. Persist 7-Day Study Plan to MongoDB in one batch
    const generatedStudyPlan = buildStudyPlanFromCategories(
      resolvedJobTitle,
      formattedQuestionBanks,
      createdCatDocs
    );

    const studyPlanPayloads = generatedStudyPlan.map((sp) => ({
      user_id: userObjectId,
      job_resume_id: latestJobResume._id,
      question_bank_id: sp.questionBankId ? new Types.ObjectId(sp.questionBankId) : undefined,
      day: sp.day,
      topic: sp.focus,
      focus: sp.focus,
      total_questions: sp.items,
      items: sp.items,
      status: sp.status,
      category_title: sp.categoryTitle,
      category_icon: sp.categoryIcon,
      category_color: sp.categoryColor,
      key_questions: sp.keyQuestions || [],
    }));

    const createdStudyDocs =
      studyPlanPayloads.length > 0 ? await StudyPlan.insertMany(studyPlanPayloads) : [];

    const formattedStudyPlan: StudyPlanItem[] = generatedStudyPlan.map((sp, idx) => ({
      ...sp,
      id: createdStudyDocs[idx]?._id?.toString() || sp.id,
    }));

    const totalQuestions = formattedQuestionBanks.reduce(
      (acc, b) => acc + (b.count || b.questions.length),
      0
    );

    return {
      jobTitle: resolvedJobTitle,
      questionBanks: formattedQuestionBanks,
      studyPlan: formattedStudyPlan,
      hasActiveSubscription,
      totalQuestions,
    };
  })();

  inFlightPrepGenerations.set(lockKey, generationPromise);
  try {
    return await generationPromise;
  } finally {
    inFlightPrepGenerations.delete(lockKey);
  }
}

export async function getOrGenerateInterviewPrep(
  userId: string,
  regenerate = false
): Promise<InterviewPrepData | null> {
  if (!regenerate) {
    const existing = await getExistingInterviewPrep(userId);
    if (existing) return existing;
  }
  return generateInterviewPrep(userId);
}

export function buildStudyPlanFromCategories(
  role: string,
  categories: QuestionBankCategory[],
  categoryDocs?: { _id: any; category_title?: string }[]
): StudyPlanItem[] {
  if (!categories || categories.length === 0) {
    return [];
  }

  return categories.map((cat, idx) => {
    const catDocId =
      categoryDocs && categoryDocs[idx]
        ? categoryDocs[idx]._id.toString()
        : undefined;

    const count =
      typeof cat.count === "number" && cat.count > 0
        ? cat.count
        : cat.questions?.length || 10;

    const keyQuestions = (cat.questions || [])
      .slice(0, 3)
      .map((q) => {
        const text = q.q.trim();
        return text.length > 85 ? text.slice(0, 82) + "..." : text;
      });

    return {
      day: `Day ${idx + 1}`,
      focus: cat.category,
      items: count,
      status: (idx === 0 ? "done" : idx === 1 ? "in-progress" : "upcoming") as "done" | "in-progress" | "upcoming",
      questionBankId: catDocId,
      categoryTitle: cat.category,
      categoryIcon: cat.icon || ["◷", "◈", "◎", "◉"][idx % 4],
      categoryColor: cat.color || ["#7c3aed", "#06b6d4", "#10b981", "#f59e0b"][idx % 4],
      keyQuestions,
    };
  });
}
