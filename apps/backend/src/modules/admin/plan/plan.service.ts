import {
  MembershipPlanModel,
  MembershipPlanNameModel,
  PlanFeatureModel,
  BadgeModel,
  IPlanFeaturePermissions,
  IPlanUsageLimits,
  IResourceUsageLimit,
  UsageAccessMode,
} from "./plan.model";
import { logAdminActivity } from "../activity-log/activity-log.service";
import { UserModel } from "../../user/users/user.model";

const PLANS_CACHE_TTL_MS = 30_000;
let plansSeeded = false;
let seedPlansPromise: Promise<void> | null = null;
let cachedAdminPlans: any[] | null = null;
let cachedAdminPlansExpiresAt = 0;
let inflightAdminPlansPromise: Promise<any[]> | null = null;
let plansCacheVersion = 0;

export function getPlansCacheVersion(): number {
  return plansCacheVersion;
}

export function invalidatePlansCache(): void {
  plansCacheVersion += 1;
  cachedAdminPlans = null;
  cachedAdminPlansExpiresAt = 0;
  inflightAdminPlansPromise = null;
}

const VALID_MODES = new Set<UsageAccessMode>(["limited", "unlimited", "disabled"]);

function normalizeResourceLimit(
  raw: Partial<IResourceUsageLimit> | undefined,
  fallback: IResourceUsageLimit
): IResourceUsageLimit {
  if (!raw) return fallback;
  const mode = VALID_MODES.has(raw.mode as UsageAccessMode)
    ? (raw.mode as UsageAccessMode)
    : fallback.mode;
  const quota =
    mode === "limited"
      ? Math.max(1, Number.isFinite(Number(raw.quota)) ? Number(raw.quota) : fallback.quota || 1)
      : 0;

  return { mode, quota };
}

function deriveLegacyResourceLimit(
  numericVal: unknown,
  textVal: unknown,
  unlimitedThreshold: number,
  defaultQuota: number
): IResourceUsageLimit {
  const text = typeof textVal === "string" ? textVal.toLowerCase() : "";
  const num = typeof numericVal === "number" ? numericVal : Number(numericVal);

  if (text.includes("disabled") || num === 0) {
    return { mode: "disabled", quota: 0 };
  }
  if (text.includes("unlimited") || num === -1 || (Number.isFinite(num) && num >= unlimitedThreshold)) {
    return { mode: "unlimited", quota: 0 };
  }
  const match = text.match(/\d+/);
  const parsedQuota = Number.isFinite(num) && num > 0 ? num : match ? parseInt(match[0], 10) : defaultQuota;
  return { mode: "limited", quota: Math.max(1, parsedQuota) };
}

function parseLimitFromFeatureStrings(
  featureStrings: string[],
  keywords: string[]
): IResourceUsageLimit | undefined {
  for (const line of featureStrings) {
    if (keywords.some((kw) => line.includes(kw))) {
      if (line.includes("disabled")) {
        return { mode: "disabled", quota: 0 };
      }
      if (line.includes("unlimited")) {
        return { mode: "unlimited", quota: 0 };
      }
      const match = line.match(/\d+/);
      if (match) {
        return { mode: "limited", quota: Math.max(1, parseInt(match[0], 10)) };
      }
    }
  }
  return undefined;
}

export function derivePlanConfiguration(p: any): {
  featurePermissions: IPlanFeaturePermissions;
  usageLimits: IPlanUsageLimits;
} {
  const planName = (p?.name || p?.membershipPlanNameId?.name || "").toLowerCase();
  const isProOrElite = planName.includes("pro") || planName.includes("elite");

  const featureStrings = Array.isArray(p?.features)
    ? p.features.map((f: string) => String(f).toLowerCase())
    : [];

  const legacyMock =
    parseLimitFromFeatureStrings(featureStrings, ["mock interview"]) ||
    deriveLegacyResourceLimit(p?.mockLimit, p?.mockLimitText, 100, 10);
  const legacyAts =
    parseLimitFromFeatureStrings(featureStrings, ["ats analysis", "ats resume", "ats scan"]) ||
    deriveLegacyResourceLimit(p?.atsLimit, p?.atsLimitText, 200, 25);
  const legacyAiAnalysis: IResourceUsageLimit =
    parseLimitFromFeatureStrings(featureStrings, ["ai analys"]) || { ...legacyAts };
  const legacyCredits: IResourceUsageLimit =
    parseLimitFromFeatureStrings(featureStrings, ["resume editor", "resume optimization"]) ||
    (typeof p?.aiCredits === "number" && p.aiCredits === 0
      ? { mode: "disabled", quota: 0 }
      : typeof p?.aiCredits === "number" && p.aiCredits >= 500
      ? { mode: "unlimited", quota: 0 }
      : {
          mode: "limited",
          quota: Math.max(1, Number(p?.aiCredits) || 50),
        });
  const legacyQuestionBank: IResourceUsageLimit =
    parseLimitFromFeatureStrings(featureStrings, ["interview prep", "question bank", "question set"]) || {
      mode: "unlimited",
      quota: 0,
    };

  const usageLimits: IPlanUsageLimits = {
    mockInterviews: normalizeResourceLimit(p?.usageLimits?.mockInterviews, legacyMock),
    atsScans: normalizeResourceLimit(p?.usageLimits?.atsScans, legacyAts),
    aiAnalyses: normalizeResourceLimit(p?.usageLimits?.aiAnalyses, legacyAiAnalysis),
    resumeOptimizations: normalizeResourceLimit(p?.usageLimits?.resumeOptimizations, legacyCredits),
    questionBank: normalizeResourceLimit(p?.usageLimits?.questionBank, legacyQuestionBank),
  };

  const hasFeatureMatch = (keywords: string[], fallback: boolean) => {
    if (featureStrings.length === 0) return fallback;
    return featureStrings.some((line: string) => keywords.some((kw) => line.includes(kw)));
  };

  const rawPerms = p?.featurePermissions || {};
  const featurePermissions: IPlanFeaturePermissions = {
    aiAnalysis:
      typeof rawPerms.aiAnalysis === "boolean"
        ? rawPerms.aiAnalysis
        : usageLimits.aiAnalyses.mode !== "disabled",
    resumeOptimization:
      typeof rawPerms.resumeOptimization === "boolean"
        ? rawPerms.resumeOptimization
        : hasFeatureMatch(["optimization", "resume", "editor", "pro features"], true),
    atsResumeAnalysis:
      typeof rawPerms.atsResumeAnalysis === "boolean"
        ? rawPerms.atsResumeAnalysis
        : usageLimits.atsScans.mode !== "disabled",
    technicalQuestionBank:
      typeof rawPerms.technicalQuestionBank === "boolean"
        ? rawPerms.technicalQuestionBank
        : hasFeatureMatch(["question", "prep", "pro features", "interview"], true),
    aiMockInterviews:
      typeof rawPerms.aiMockInterviews === "boolean"
        ? rawPerms.aiMockInterviews
        : usageLimits.mockInterviews.mode !== "disabled",
    detailedReports:
      typeof rawPerms.detailedReports === "boolean"
        ? rawPerms.detailedReports
        : hasFeatureMatch(["report", "analysis", "scoring", "diagnostic", "pro features"], true),
    prioritySupport:
      typeof rawPerms.prioritySupport === "boolean"
        ? rawPerms.prioritySupport
        : hasFeatureMatch(["support", "vip"], isProOrElite || planName.includes("plus")),
  };

  // Keep permission flags consistent with disabled usage modes
  const syncPairs: Array<[keyof IPlanFeaturePermissions, keyof IPlanUsageLimits]> = [
    ["aiMockInterviews", "mockInterviews"],
    ["atsResumeAnalysis", "atsScans"],
    ["aiAnalysis", "aiAnalyses"],
    ["resumeOptimization", "resumeOptimizations"],
    ["technicalQuestionBank", "questionBank"],
  ];

  for (const [permKey, limitKey] of syncPairs) {
    if (!featurePermissions[permKey]) usageLimits[limitKey].mode = "disabled";
    else if (usageLimits[limitKey].mode === "disabled") featurePermissions[permKey] = false;
  }

  return { featurePermissions, usageLimits };
}

export function formatLimitText(
  limit: IResourceUsageLimit,
  singularLabel: string,
  pluralLabel: string
): string {
  if (limit.mode === "disabled") return "Disabled";
  if (limit.mode === "unlimited") return `Unlimited ${pluralLabel}`;
  const unit = limit.quota === 1 ? singularLabel : pluralLabel;
  return `${limit.quota} ${unit}`;
}

function toLegacyNumericLimit(limit: IResourceUsageLimit): number {
  if (limit.mode === "disabled") return 0;
  if (limit.mode === "unlimited") return -1;
  return limit.quota;
}

export const DEFAULT_DATABASE_PLANS = [
  {
    membershipPlanId: "plan-basic",
    name: "Basic",
    duration: "1 Month",
    durationMonths: 1,
    sellingPrice: 499,
    originalPrice: 699,
    mockLimitText: "10 AI Mock Interviews",
    atsLimitText: "25 ATS Resume Scans",
    mockLimit: 10,
    atsLimit: 25,
    aiCredits: 50,
    status: "Active",
    subscribersCount: 0,
    features: [
      "AI Mock Interviews with Speech Analysis",
      "ATS Resume Scan & Optimization",
      "Full Technical Question Bank Access",
      "Priority Email & Chat Support",
    ],
  },
  {
    membershipPlanId: "plan-plus",
    name: "Plus",
    duration: "3 Months",
    durationMonths: 3,
    sellingPrice: 1299,
    originalPrice: 1599,
    mockLimitText: "35 AI Mock Interviews",
    atsLimitText: "75 ATS Resume Scans",
    mockLimit: 35,
    atsLimit: 75,
    aiCredits: 150,
    status: "Active",
    subscribersCount: 0,
    features: [
      "35 AI Mock Interviews with Speech Analysis",
      "75 ATS Resume Scan & Optimization",
      "Detailed Speech Analysis",
      "All ATS Diagnostic Checks",
      "Priority Chat Support",
    ],
  },
  {
    membershipPlanId: "plan-pro",
    name: "Pro",
    duration: "6 Months",
    durationMonths: 6,
    badge: "",
    popular: false,
    sellingPrice: 2299,
    originalPrice: 2999,
    mockLimitText: "Unlimited Mock Interviews",
    atsLimitText: "Unlimited ATS Scans",
    mockLimit: 100,
    atsLimit: 200,
    aiCredits: 500,
    status: "Active",
    subscribersCount: 0,
    features: [
      "Unlimited Mock Interviews",
      "Unlimited ATS Scans",
      "Live Speech & Confidence Analysis",
      "1-on-1 AI Resume Optimization",
      "Full Model Answers & Scoring",
      "Priority 24/7 Support",
    ],
  },
  {
    membershipPlanId: "plan-elite",
    name: "Elite",
    duration: "1 Year",
    durationMonths: 12,
    badge: "🔥 MOST POPULAR",
    popular: true,
    sellingPrice: 3999,
    originalPrice: 5999,
    mockLimitText: "Unlimited + VIP Queue",
    atsLimitText: "Unlimited + VIP Scans",
    mockLimit: 100,
    atsLimit: 250,
    aiCredits: 1000,
    status: "Active",
    subscribersCount: 0,
    features: [
      "All Pro Features Included",
      "VIP Priority Processing Queue",
      "Executive Job Application Tracker",
      "Dedicated Placement Advisor",
      "Custom Interview Simulations",
      "24/7 Priority Support",
    ],
  },
];

// Helper to seed plans into MongoDB if not present
export async function seedPlansIfEmpty() {
  if (plansSeeded) return;
  if (seedPlansPromise) return seedPlansPromise;

  seedPlansPromise = (async () => {
    const count = await MembershipPlanModel.countDocuments();
    if (count === 0) {
      for (const plan of DEFAULT_DATABASE_PLANS) {
        let planNameDoc = await MembershipPlanNameModel.findOne({ name: plan.name });
        if (!planNameDoc) {
          planNameDoc = await MembershipPlanNameModel.create({
            membershipPlanNameId: `PLAN-NAME-${plan.name.toUpperCase().replace(/\s+/g, "_")}`,
            name: plan.name,
          });
        }

        let badgeDoc = null;
        if (plan.badge) {
          const badgeName = plan.badge.includes("POPULAR") ? "Popular" : "Best Value";
          badgeDoc = await BadgeModel.findOne({ badgeName });
          if (!badgeDoc) {
            badgeDoc = await BadgeModel.create({
              badgeId: `BADGE-${badgeName.toUpperCase().replace(/\s+/g, "_")}`,
              badgeName,
            });
          }
        }

        const created = await MembershipPlanModel.create({
          ...plan,
          membershipPlanNameId: planNameDoc._id,
          badgeId: badgeDoc ? badgeDoc._id : undefined,
        });

        if (plan.features.length > 0) {
          await PlanFeatureModel.insertMany(
            plan.features.map((featureName, i) => ({
              id: `FEAT-${plan.membershipPlanId}-${i + 1}`,
              membershipPlanId: created._id,
              featureName,
            }))
          );
        }
      }
      invalidatePlansCache();
    }
    plansSeeded = true;
  })().finally(() => {
    seedPlansPromise = null;
  });

  return seedPlansPromise;
}

export function formatPlanDoc(p: any) {
  const badgeName = p.badgeId?.badgeName;
  const planName = p.name || p.membershipPlanNameId?.name || "Membership Plan";
  const { featurePermissions, usageLimits } = derivePlanConfiguration(p);

  const mockLimitDisplay =
    p.usageLimits?.mockInterviews
      ? formatLimitText(usageLimits.mockInterviews, "AI Mock Interview", "AI Mock Interviews")
      : p.mockLimitText || formatLimitText(usageLimits.mockInterviews, "AI Mock Interview", "AI Mock Interviews");

  const atsLimitDisplay =
    p.usageLimits?.atsScans
      ? formatLimitText(usageLimits.atsScans, "ATS Resume Scan", "ATS Resume Scans")
      : p.atsLimitText || formatLimitText(usageLimits.atsScans, "ATS Resume Scan", "ATS Resume Scans");

  const resolvedAiCredits =
    usageLimits.resumeOptimizations.mode === "disabled"
      ? 0
      : usageLimits.resumeOptimizations.mode === "unlimited"
      ? p.aiCredits && p.aiCredits >= 500
        ? p.aiCredits
        : 500
      : usageLimits.resumeOptimizations.quota;

  return {
    id: p.membershipPlanId || (p._id ? p._id.toString() : p.id),
    name: planName,
    description: typeof p.description === "string" ? p.description : "",
    duration: p.duration || `${p.durationMonths || 1} ${p.durationMonths === 1 ? "Month" : "Months"}`,
    months: p.durationMonths || 1,
    priceINR: p.sellingPrice ?? 0,
    originalPriceINR: p.originalPrice ?? p.sellingPrice ?? 0,
    badge: p.badge || (badgeName === "Popular" ? "🔥 MOST POPULAR" : badgeName === "Best Value" ? "👑 BEST VALUE" : undefined),
    popular: Boolean(p.popular || badgeName === "Popular" || (p.badge && p.badge.includes("POPULAR"))),
    features: Array.isArray(p.features) && p.features.length > 0 ? p.features : [],
    featurePermissions,
    usageLimits,
    mockLimit: mockLimitDisplay,
    atsLimit: atsLimitDisplay,
    aiCredits: resolvedAiCredits,
    status: p.status || "Active",
    subscribersCount: p.subscribersCount || 0,
  };
}

export async function getAdminPlansService() {
  const nowMs = Date.now();
  if (cachedAdminPlans && cachedAdminPlansExpiresAt > nowMs) {
    return cachedAdminPlans;
  }
  if (inflightAdminPlansPromise) {
    return inflightAdminPlansPromise;
  }

  inflightAdminPlansPromise = (async () => {
    await seedPlansIfEmpty();

    const now = new Date();
    const [plans, activePlanCounts] = await Promise.all([
      MembershipPlanModel.find()
        .populate("membershipPlanNameId")
        .populate("badgeId")
        .sort({ durationMonths: 1, createdAt: 1 })
        .lean(),
      UserModel.aggregate([
        {
          $match: {
            isDeleted: { $ne: true },
            status: "Active",
            plan: { $nin: [null, "", "None", "none", "Free", "free"] },
            $or: [
              { planExpiry: null },
              { planExpiry: { $exists: false } },
              { planExpiry: { $gt: now } },
            ],
          },
        },
        {
          $group: {
            _id: { $toLower: { $trim: { input: "$plan" } } },
            count: { $sum: 1 },
          },
        },
      ]).catch(() => [] as Array<{ _id: string; count: number }>),
    ]);

    const activeCountByPlan = new Map<string, number>();
    for (const item of activePlanCounts) {
      if (item?._id) {
        activeCountByPlan.set(String(item._id), item.count || 0);
      }
    }

    const missingFeaturePlanIds = plans
      .filter((p: any) => !Array.isArray(p.features) || p.features.length === 0)
      .map((p: any) => p._id);

    const featuresByPlanId = new Map<string, string[]>();
    if (missingFeaturePlanIds.length > 0) {
      const featureDocs = await PlanFeatureModel.find({
        membershipPlanId: { $in: missingFeaturePlanIds },
      })
        .select("membershipPlanId featureName")
        .lean();
      for (const f of featureDocs as any[]) {
        const pid = String(f.membershipPlanId);
        const list = featuresByPlanId.get(pid) || [];
        if (f.featureName) list.push(f.featureName);
        featuresByPlanId.set(pid, list);
      }
    }

    const formattedPlans = plans.map((p: any) => {
      const features =
        Array.isArray(p.features) && p.features.length > 0
          ? p.features
          : featuresByPlanId.get(String(p._id)) || [];
      const formatted = formatPlanDoc({ ...p, features });
      const realSubscribersCount =
        activeCountByPlan.get(formatted.name.trim().toLowerCase()) || 0;
      return {
        ...formatted,
        subscribersCount: realSubscribersCount,
      };
    });

    cachedAdminPlans = formattedPlans;
    cachedAdminPlansExpiresAt = Date.now() + PLANS_CACHE_TTL_MS;
    return formattedPlans;
  })().finally(() => {
    inflightAdminPlansPromise = null;
  });

  return inflightAdminPlansPromise;
}

export interface AdminPlanInput {
  name?: string;
  description?: string;
  duration?: string;
  months?: number;
  priceINR?: number;
  originalPriceINR?: number;
  badge?: string;
  popular?: boolean;
  features?: string[];
  featurePermissions?: Partial<IPlanFeaturePermissions>;
  usageLimits?: Partial<IPlanUsageLimits>;
  mockLimit?: string | number;
  atsLimit?: string | number;
  aiCredits?: number;
  status?: string;
  subscribersCount?: number;
}

export async function createAdminPlanService(data: AdminPlanInput & { name: string; priceINR: number }) {
  const cleanName = data.name.trim();
  const durationMonths = Number(data.months) || 1;
  const sellingPrice = Number(data.priceINR);
  const originalPrice = data.originalPriceINR !== undefined ? Number(data.originalPriceINR) : sellingPrice;

  const { featurePermissions, usageLimits } = derivePlanConfiguration({
    name: cleanName,
    features: data.features,
    featurePermissions: data.featurePermissions,
    usageLimits: data.usageLimits,
    mockLimit: data.mockLimit,
    mockLimitText: typeof data.mockLimit === "string" ? data.mockLimit : undefined,
    atsLimit: data.atsLimit,
    atsLimitText: typeof data.atsLimit === "string" ? data.atsLimit : undefined,
    aiCredits: data.aiCredits,
  });

  const numericMockLimit = toLegacyNumericLimit(usageLimits.mockInterviews);
  const numericAtsLimit = toLegacyNumericLimit(usageLimits.atsScans);
  const mockLimitText = data.usageLimits
    ? formatLimitText(usageLimits.mockInterviews, "AI Mock Interview", "AI Mock Interviews")
    : String(data.mockLimit || formatLimitText(usageLimits.mockInterviews, "AI Mock Interview", "AI Mock Interviews"));
  const atsLimitText = data.usageLimits
    ? formatLimitText(usageLimits.atsScans, "ATS Resume Scan", "ATS Resume Scans")
    : String(data.atsLimit || formatLimitText(usageLimits.atsScans, "ATS Resume Scan", "ATS Resume Scans"));
  const aiCredits =
    usageLimits.resumeOptimizations.mode === "disabled"
      ? 0
      : usageLimits.resumeOptimizations.mode === "unlimited"
      ? 500
      : usageLimits.resumeOptimizations.quota;

  const planId = `plan-${cleanName.toLowerCase().replace(/[^a-z0-9]/g, "-")}-${Date.now().toString(36)}`;

  let nameDoc = await MembershipPlanNameModel.findOne({ name: cleanName });
  if (!nameDoc) {
    nameDoc = await MembershipPlanNameModel.create({
      membershipPlanNameId: `PLAN-NAME-${Date.now()}`,
      name: cleanName,
    });
  }

  const newPlan = await MembershipPlanModel.create({
    membershipPlanId: planId,
    name: cleanName,
    description: typeof data.description === "string" ? data.description.trim() : "",
    duration: data.duration || "1 Month",
    durationMonths,
    sellingPrice,
    originalPrice,
    badge: data.badge || "",
    popular: Boolean(data.popular),
    features: Array.isArray(data.features) ? data.features : [],
    featurePermissions,
    usageLimits,
    mockLimitText,
    atsLimitText,
    mockLimit: numericMockLimit,
    atsLimit: numericAtsLimit,
    aiCredits,
    status: (data.status as "Active" | "Draft" | "Archived") || "Active",
    subscribersCount: Number(data.subscribersCount) || 0,
    membershipPlanNameId: nameDoc._id,
  });

  if (Array.isArray(data.features) && data.features.length > 0) {
    await PlanFeatureModel.insertMany(
      data.features.map((featureName, i) => ({
        id: `FEAT-${planId}-${i + 1}`,
        membershipPlanId: newPlan._id,
        featureName,
      }))
    );
  }

  invalidatePlansCache();

  await logAdminActivity(
    `Added new membership plan "${cleanName}" (₹${sellingPrice} / ${data.duration || "1 Month"})`,
    `Plan: ${cleanName}`,
    "Pricing"
  );

  return formatPlanDoc(newPlan);
}

export async function updateAdminPlanService(id: string, data: AdminPlanInput) {
  const plan = await MembershipPlanModel.findOne({
    $or: [{ membershipPlanId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
  });

  if (!plan) {
    return null;
  }

  if (data.name) plan.name = data.name.trim();
  if (data.description !== undefined) plan.description = String(data.description).trim();
  if (data.duration) plan.duration = data.duration;
  if (data.months !== undefined) plan.durationMonths = Number(data.months);
  if (data.priceINR !== undefined) plan.sellingPrice = Number(data.priceINR);
  if (data.originalPriceINR !== undefined) plan.originalPrice = Number(data.originalPriceINR);
  if (data.badge !== undefined) plan.badge = data.badge;
  if (data.popular !== undefined) plan.popular = Boolean(data.popular);
  if (data.badge !== undefined || data.popular !== undefined) {
    const nextBadge = (plan.badge || "").toUpperCase();
    if (plan.popular || nextBadge.includes("POPULAR")) {
      const popBadge = await BadgeModel.findOne({ badgeName: "Popular" });
      plan.badgeId = popBadge ? popBadge._id : undefined;
    } else if (nextBadge.includes("BEST VALUE")) {
      const bvBadge = await BadgeModel.findOne({ badgeName: "Best Value" });
      plan.badgeId = bvBadge ? bvBadge._id : undefined;
    } else {
      plan.badgeId = undefined;
    }
  }
  if (Array.isArray(data.features)) plan.features = data.features;

  if (data.featurePermissions !== undefined || data.usageLimits !== undefined) {
    const toPlain = <T extends Record<string, any>>(val: T | undefined): Partial<T> => {
      if (!val) return {};
      return typeof (val as any).toObject === "function" ? (val as any).toObject() : { ...val };
    };

    const existingPerms = toPlain(plan.featurePermissions as any);
    const existingLimits = toPlain(plan.usageLimits as any);
    const incomingLimits = data.usageLimits || {};

    const mergedLimits: Record<string, any> = {};
    for (const key of [
      "mockInterviews",
      "atsScans",
      "aiAnalyses",
      "resumeOptimizations",
      "questionBank",
    ] as const) {
      const base = existingLimits[key] ? toPlain(existingLimits[key]) : undefined;
      const patch = incomingLimits[key] ? { ...incomingLimits[key] } : undefined;
      if (base || patch) {
        mergedLimits[key] = { ...(base || {}), ...(patch || {}) };
      }
    }

    const mergedConfig = derivePlanConfiguration({
      name: plan.name,
      features: plan.features,
      featurePermissions: {
        ...existingPerms,
        ...(data.featurePermissions || {}),
      },
      usageLimits: mergedLimits,
      mockLimit: plan.mockLimit,
      mockLimitText: plan.mockLimitText,
      atsLimit: plan.atsLimit,
      atsLimitText: plan.atsLimitText,
      aiCredits: plan.aiCredits,
    });

    plan.featurePermissions = mergedConfig.featurePermissions;
    plan.usageLimits = mergedConfig.usageLimits;
    plan.mockLimit = toLegacyNumericLimit(mergedConfig.usageLimits.mockInterviews);
    plan.mockLimitText = formatLimitText(
      mergedConfig.usageLimits.mockInterviews,
      "AI Mock Interview",
      "AI Mock Interviews"
    );
    plan.atsLimit = toLegacyNumericLimit(mergedConfig.usageLimits.atsScans);
    plan.atsLimitText = formatLimitText(
      mergedConfig.usageLimits.atsScans,
      "ATS Resume Scan",
      "ATS Resume Scans"
    );
    plan.aiCredits =
      mergedConfig.usageLimits.resumeOptimizations.mode === "disabled"
        ? 0
        : mergedConfig.usageLimits.resumeOptimizations.mode === "unlimited"
        ? 500
        : mergedConfig.usageLimits.resumeOptimizations.quota;
  } else {
    if (data.mockLimit !== undefined) {
      plan.mockLimitText = String(data.mockLimit);
      const match = String(data.mockLimit).match(/\d+/);
      plan.mockLimit = match
        ? parseInt(match[0], 10)
        : String(data.mockLimit).toLowerCase().includes("unlimited")
        ? -1
        : plan.mockLimit;
    }
    if (data.atsLimit !== undefined) {
      plan.atsLimitText = String(data.atsLimit);
      const match = String(data.atsLimit).match(/\d+/);
      plan.atsLimit = match
        ? parseInt(match[0], 10)
        : String(data.atsLimit).toLowerCase().includes("unlimited")
        ? -1
        : plan.atsLimit;
    }
    if (data.aiCredits !== undefined) plan.aiCredits = Number(data.aiCredits);
  }

  if (data.status) plan.status = data.status as "Active" | "Draft" | "Archived";
  if (data.subscribersCount !== undefined) plan.subscribersCount = Number(data.subscribersCount);

  await plan.save();

  if (Array.isArray(data.features)) {
    try {
      await PlanFeatureModel.deleteMany({ membershipPlanId: plan._id });
      if (data.features.length > 0) {
        const ts = Date.now();
        await PlanFeatureModel.insertMany(
          data.features.map((featureName, i) => ({
            id: `FEAT-${plan.membershipPlanId}-${ts}-${i + 1}`,
            membershipPlanId: plan._id,
            featureName,
          }))
        );
      }
    } catch (featErr) {
      console.warn("Failed to sync feature models:", featErr);
    }
  }

  invalidatePlansCache();

  await logAdminActivity(
    `Updated membership plan "${plan.name}" (Price set to ₹${plan.sellingPrice})`,
    `Plan: ${plan.name}`,
    "Pricing"
  );

  return formatPlanDoc(plan);
}

export async function toggleAdminPlanStatusService(id: string, status?: string) {
  const plan = await MembershipPlanModel.findOne({
    $or: [{ membershipPlanId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
  });

  if (!plan) {
    return null;
  }

  const nextStatus = (status || (plan.status === "Active" ? "Draft" : "Active")) as "Active" | "Draft" | "Archived";
  plan.status = nextStatus;
  await plan.save();
  invalidatePlansCache();

  await logAdminActivity(
    `Changed status of membership plan "${plan.name}" to ${nextStatus}`,
    `Plan: ${plan.name}`,
    "Pricing"
  );

  return { nextStatus, plan: formatPlanDoc(plan) };
}

export async function deleteAdminPlanService(id: string) {
  const plan = await MembershipPlanModel.findOne({
    $or: [{ membershipPlanId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
  });

  if (!plan) {
    return null;
  }

  const planName = plan.name;
  await PlanFeatureModel.deleteMany({ membershipPlanId: plan._id });
  await MembershipPlanModel.deleteOne({ _id: plan._id });
  invalidatePlansCache();

  await logAdminActivity(
    `Deleted membership plan "${planName}"`,
    `Plan: ${planName}`,
    "Pricing"
  );

  return planName;
}
