import { Types } from "mongoose";
import { UserModel } from "../users/user.model";
import { SubscriptionModel } from "./subscription.model";
import {
  MembershipPlanModel,
  IPlanFeaturePermissions,
  IPlanUsageLimits,
  IResourceUsageLimit,
} from "./membership-plan.model";
import { SubscriptionUsageModel } from "./subscription-usage.model";
import { MockInterviewsReport } from "../reports/mock-interview-report.model";
import { AtsAnalysesCombinedReport } from "../reports/ats-analysis-combined-report.model";
import {
  derivePlanConfiguration,
  formatLimitText,
  formatPlanDoc,
  getPlansCacheVersion,
} from "../../admin/plan/plan.service";

export type MeteredFeatureKey =
  | "mock_interview"
  | "ats_scan"
  | "ai_analysis"
  | "resume_optimization"
  | "question_bank";

export interface FeatureUsageDetails {
  used: number;
  limit: number;
  remaining: number | "Unlimited";
  isUnlimited: boolean;
  isDisabled: boolean;
  limitReached: boolean;
}

export interface UserSubscriptionDetails {
  hasActiveSubscription: boolean;
  isExpired: boolean;
  plan: {
    id: string;
    name: string;
    description?: string;
    duration: string;
    durationMonths: number;
    sellingPrice: number;
    badge?: string;
    popular?: boolean;
    features: string[];
    featurePermissions: IPlanFeaturePermissions;
    usageLimits: IPlanUsageLimits;
    mockLimitText: string;
    atsLimitText: string;
    mockLimit: number;
    atsLimit: number;
    isUnlimitedMock: boolean;
    isUnlimitedAts: boolean;
  };
  usage: {
    mockInterviews: FeatureUsageDetails;
    atsScans: FeatureUsageDetails;
    aiAnalyses: FeatureUsageDetails;
    resumeOptimizations: FeatureUsageDetails;
    questionBank: FeatureUsageDetails;
  };
  features: string[];
  featurePermissions: IPlanFeaturePermissions;
  usageLimits: IPlanUsageLimits;
  startDate?: Date;
  expiryDate?: Date;
}

function buildFeatureUsageDetails(
  used: number,
  limitConfig: IResourceUsageLimit,
  permissionEnabled: boolean
): FeatureUsageDetails {
  const isDisabled = !permissionEnabled || limitConfig.mode === "disabled";
  const isUnlimited = !isDisabled && limitConfig.mode === "unlimited";
  const limit = isDisabled ? 0 : isUnlimited ? -1 : limitConfig.quota;
  const limitReached = isDisabled || (!isUnlimited && used >= limitConfig.quota);
  const remaining = isDisabled
    ? 0
    : isUnlimited
    ? "Unlimited"
    : Math.max(0, limitConfig.quota - used);

  return {
    used,
    limit,
    remaining,
    isUnlimited,
    isDisabled,
    limitReached,
  };
}

const PLAN_NAME_CACHE_TTL_MS = 30_000;
const planByNameCache = new Map<string, { plan: any; expiresAt: number; version: number }>();

function getCachedPlanLookup(key: string): any | undefined {
  const entry = planByNameCache.get(key);
  if (entry && entry.expiresAt > Date.now() && entry.version === getPlansCacheVersion()) {
    return entry.plan;
  }
  planByNameCache.delete(key);
  return undefined;
}

function setCachedPlanLookup(key: string, plan: any): void {
  if (!plan) return;
  planByNameCache.set(key, {
    plan,
    expiresAt: Date.now() + PLAN_NAME_CACHE_TTL_MS,
    version: getPlansCacheVersion(),
  });
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function resolveSubscriptionContext(userId: string) {
  const userObjectId = new Types.ObjectId(userId);
  const [user, latestSubscription] = await Promise.all([
    UserModel.findById(userObjectId)
      .select("plan planExpiry status createdAt")
      .lean(),
    SubscriptionModel.findOne({
      userId: userObjectId,
    })
      .populate("membershipPlanId")
      .sort({ expiryDate: -1, createdAt: -1 })
      .lean(),
  ]);

  if (!user) {
    throw new Error("User not found");
  }

  const now = new Date();
  const userPlanName = typeof user.plan === "string" ? user.plan.trim() : "";
  const isExplicitFreeOrNone =
    !userPlanName ||
    userPlanName.toLowerCase() === "none" ||
    userPlanName.toLowerCase() === "free";
  const isSuspended = (user as any).status === "Suspended";

  // 1. Check if user's subscription has expired
  const isUserExpiryPassed = Boolean(user.planExpiry && new Date(user.planExpiry) <= now);

  const isSubExpired = Boolean(
    latestSubscription &&
      latestSubscription.expiryDate &&
      new Date(latestSubscription.expiryDate) <= now
  );

  const isExpired =
    isSuspended ||
    (!isExplicitFreeOrNone &&
      (isUserExpiryPassed || (Boolean(latestSubscription) && isSubExpired)));

  const hasPaidPlanString = userPlanName !== "" && !isExplicitFreeOrNone;

  const hasActiveSubscription =
    !isSuspended &&
    !isExpired &&
    !isExplicitFreeOrNone &&
    (Boolean(latestSubscription && !isSubExpired) || hasPaidPlanString);

  // 2. Use populated plan definition directly, falling back to name lookup only if needed
  let planDoc: any = null;
  const popPlan = latestSubscription?.membershipPlanId as any;
  const popPlanMatchesUserPlan =
    !hasPaidPlanString ||
    (popPlan?.name && popPlan.name.trim().toLowerCase() === userPlanName.toLowerCase());

  if (hasActiveSubscription && popPlan && popPlanMatchesUserPlan && (popPlan._id || popPlan.id)) {
    planDoc = popPlan;
  }

  if (!planDoc && hasActiveSubscription && hasPaidPlanString) {
    const cacheKey = `name:${userPlanName.toLowerCase()}`;
    const cached = getCachedPlanLookup(cacheKey);
    if (cached !== undefined) {
      planDoc = cached;
    } else {
      planDoc = await MembershipPlanModel.findOne({
        name: new RegExp(`^${escapeRegex(userPlanName)}$`, "i"),
      }).lean();
      if (planDoc) setCachedPlanLookup(cacheKey, planDoc);
    }
  }

  if (!planDoc && hasActiveSubscription && userPlanName.toLowerCase() === "pro") {
    const cacheKey = "id:plan-pro";
    const cached = getCachedPlanLookup(cacheKey);
    if (cached !== undefined) {
      planDoc = cached;
    } else {
      planDoc = await MembershipPlanModel.findOne({ membershipPlanId: "plan-pro" }).lean();
      if (planDoc) setCachedPlanLookup(cacheKey, planDoc);
    }
  }

  return {
    userObjectId,
    user,
    now,
    latestSubscription,
    hasActiveSubscription,
    isExpired,
    planDoc,
  };
}

async function getOrCreateUsageRecord(params: {
  userObjectId: Types.ObjectId;
  user: any;
  now: Date;
  latestSubscription: any;
  hasActiveSubscription: boolean;
  isExpired: boolean;
  planName: string;
}) {
  const {
    userObjectId,
    user,
    now,
    latestSubscription,
    hasActiveSubscription,
    isExpired,
    planName,
  } = params;

  const usageFilter: Record<string, any> = { userId: userObjectId };
  if (hasActiveSubscription && latestSubscription?._id) {
    usageFilter.subscriptionId = latestSubscription._id;
  } else {
    usageFilter.$or = [{ subscriptionId: { $exists: false } }, { subscriptionId: null }];
  }

  let usage: any = await SubscriptionUsageModel.findOne(usageFilter)
    .select("-history")
    .sort({ createdAt: -1 })
    .lean();

  if (!usage) {
    const periodStart =
      hasActiveSubscription && latestSubscription?.startDate
        ? new Date(latestSubscription.startDate)
        : user.createdAt || now;

    const countFilter =
      hasActiveSubscription && latestSubscription?.startDate
        ? { user_id: userObjectId, created_at: { $gte: periodStart } }
        : { user_id: userObjectId };

    const [mockCount, atsCount] = await Promise.all([
      MockInterviewsReport.countDocuments(countFilter),
      AtsAnalysesCombinedReport.countDocuments(countFilter),
    ]);

    const createdUsage = await SubscriptionUsageModel.create({
      userId: userObjectId,
      subscriptionId: hasActiveSubscription && latestSubscription ? latestSubscription._id : undefined,
      planName,
      mockInterviewsUsed: mockCount,
      atsScansUsed: atsCount,
      aiAnalysesUsed: 0,
      resumeOptimizationsUsed: 0,
      questionBankUsed: 0,
      periodStart,
      periodEnd:
        hasActiveSubscription && latestSubscription?.expiryDate
          ? new Date(latestSubscription.expiryDate)
          : user.planExpiry
          ? new Date(user.planExpiry)
          : undefined,
    });
    usage = createdUsage.toObject();
  }

  return usage;
}

const FREE_CONFIG: {
  featurePermissions: IPlanFeaturePermissions;
  usageLimits: IPlanUsageLimits;
} = {
  featurePermissions: {
    aiAnalysis: true,
    resumeOptimization: true,
    atsResumeAnalysis: true,
    technicalQuestionBank: true,
    aiMockInterviews: true,
    detailedReports: true,
    prioritySupport: false,
  },
  usageLimits: {
    mockInterviews: { mode: "unlimited", quota: 0 },
    atsScans: { mode: "unlimited", quota: 0 },
    aiAnalyses: { mode: "unlimited", quota: 0 },
    resumeOptimizations: { mode: "unlimited", quota: 0 },
    questionBank: { mode: "unlimited", quota: 0 },
  },
};

const EXPIRED_CONFIG: {
  featurePermissions: IPlanFeaturePermissions;
  usageLimits: IPlanUsageLimits;
} = {
  featurePermissions: {
    aiAnalysis: false,
    resumeOptimization: false,
    atsResumeAnalysis: false,
    technicalQuestionBank: false,
    aiMockInterviews: false,
    detailedReports: false,
    prioritySupport: false,
  },
  usageLimits: {
    mockInterviews: { mode: "disabled", quota: 0 },
    atsScans: { mode: "disabled", quota: 0 },
    aiAnalyses: { mode: "disabled", quota: 0 },
    resumeOptimizations: { mode: "disabled", quota: 0 },
    questionBank: { mode: "disabled", quota: 0 },
  },
};

function resolveEffectivePlanAndConfig(context: Awaited<ReturnType<typeof resolveSubscriptionContext>>) {
  const { user, hasActiveSubscription, isExpired, planDoc } = context;
  const resolvedConfig =
    hasActiveSubscription && planDoc
      ? derivePlanConfiguration(planDoc)
      : hasActiveSubscription
      ? derivePlanConfiguration({ name: user.plan || "Basic", mockLimit: 10, atsLimit: 25 })
      : isExpired
      ? EXPIRED_CONFIG
      : FREE_CONFIG;

  const effectivePlanName = hasActiveSubscription
    ? planDoc?.name || user.plan || "Active Plan"
    : isExpired
    ? "Expired"
    : "Free";

  return { resolvedConfig, effectivePlanName };
}

function buildUserSubscriptionDetails(
  context: Awaited<ReturnType<typeof resolveSubscriptionContext>>,
  usage: any,
  resolvedConfig: { featurePermissions: IPlanFeaturePermissions; usageLimits: IPlanUsageLimits },
  effectivePlanName: string
): UserSubscriptionDetails {
  const { user, latestSubscription, hasActiveSubscription, isExpired, planDoc } = context;
  const { featurePermissions, usageLimits } = resolvedConfig;

  const mockUsage = buildFeatureUsageDetails(
    usage.mockInterviewsUsed || 0,
    usageLimits.mockInterviews,
    featurePermissions.aiMockInterviews
  );
  const atsUsage = buildFeatureUsageDetails(
    usage.atsScansUsed || 0,
    usageLimits.atsScans,
    featurePermissions.atsResumeAnalysis
  );
  const aiAnalysisUsage = buildFeatureUsageDetails(
    usage.aiAnalysesUsed || 0,
    usageLimits.aiAnalyses,
    featurePermissions.aiAnalysis
  );
  const optimizationUsage = buildFeatureUsageDetails(
    usage.resumeOptimizationsUsed || 0,
    usageLimits.resumeOptimizations,
    featurePermissions.resumeOptimization
  );
  const questionBankUsage = buildFeatureUsageDetails(
    usage.questionBankUsed || 0,
    usageLimits.questionBank,
    featurePermissions.technicalQuestionBank
  );

  const effectiveFeatures =
    Array.isArray(planDoc?.features) && planDoc.features.length > 0 ? planDoc.features : [];

  return {
    hasActiveSubscription,
    isExpired,
    plan: {
      id: planDoc?.membershipPlanId || (planDoc?._id ? planDoc._id.toString() : "free"),
      name: effectivePlanName,
      description: planDoc?.description || "",
      duration: planDoc?.duration || (hasActiveSubscription ? "1 Month" : "Free"),
      durationMonths: planDoc?.durationMonths || 1,
      sellingPrice: planDoc?.sellingPrice ?? 0,
      badge: planDoc?.badge,
      popular: Boolean(planDoc?.popular),
      features: effectiveFeatures,
      featurePermissions,
      usageLimits,
      mockLimitText: mockUsage.isDisabled
        ? "Disabled"
        : mockUsage.isUnlimited
        ? "Unlimited"
        : formatLimitText(usageLimits.mockInterviews, "Mock Interview", "Mock Interviews"),
      atsLimitText: atsUsage.isDisabled
        ? "Disabled"
        : atsUsage.isUnlimited
        ? "Unlimited"
        : formatLimitText(usageLimits.atsScans, "ATS Scan", "ATS Scans"),
      mockLimit: mockUsage.limit,
      atsLimit: atsUsage.limit,
      isUnlimitedMock: mockUsage.isUnlimited,
      isUnlimitedAts: atsUsage.isUnlimited,
    },
    usage: {
      mockInterviews: mockUsage,
      atsScans: atsUsage,
      aiAnalyses: aiAnalysisUsage,
      resumeOptimizations: optimizationUsage,
      questionBank: questionBankUsage,
    },
    features: effectiveFeatures,
    featurePermissions,
    usageLimits,
    startDate: latestSubscription?.startDate ? new Date(latestSubscription.startDate) : undefined,
    expiryDate: latestSubscription?.expiryDate
      ? new Date(latestSubscription.expiryDate)
      : user.planExpiry
      ? new Date(user.planExpiry)
      : undefined,
  };
}

/**
 * Retrieves the user's active subscription, dynamic plan definition from Admin,
 * accurate feature usage, remaining counts, and feature limits.
 */
export async function getUserSubscriptionAndUsage(userId: string): Promise<UserSubscriptionDetails> {
  const context = await resolveSubscriptionContext(userId);
  const { resolvedConfig, effectivePlanName } = resolveEffectivePlanAndConfig(context);

  const usage = await getOrCreateUsageRecord({
    userObjectId: context.userObjectId,
    user: context.user,
    now: context.now,
    latestSubscription: context.latestSubscription,
    hasActiveSubscription: context.hasActiveSubscription,
    isExpired: context.isExpired,
    planName: effectivePlanName,
  });

  return buildUserSubscriptionDetails(context, usage, resolvedConfig, effectivePlanName);
}

/**
 * Validates whether the user is permitted to use a specific feature.
 * Returns { allowed: false, ... } if subscription expired, feature disabled, or limit reached.
 */
export async function checkFeatureLimit(
  userId: string,
  feature: MeteredFeatureKey
): Promise<{
  allowed: boolean;
  limitReached: boolean;
  isExpired: boolean;
  message?: string;
  details?: UserSubscriptionDetails;
}> {
  const details = await getUserSubscriptionAndUsage(userId);

  if (details.isExpired) {
    return {
      allowed: false,
      limitReached: true,
      isExpired: true,
      message: "Your subscription has expired. Upgrade your plan to continue.",
      details,
    };
  }

  const featureUsageMap: Record<MeteredFeatureKey, { label: string; usage: FeatureUsageDetails }> = {
    mock_interview: { label: "Mock Interview", usage: details.usage.mockInterviews },
    ats_scan: { label: "ATS Analysis", usage: details.usage.atsScans },
    ai_analysis: { label: "AI Analysis", usage: details.usage.aiAnalyses },
    resume_optimization: { label: "Resume Editor", usage: details.usage.resumeOptimizations },
    question_bank: { label: "Interview Prep", usage: details.usage.questionBank },
  };

  const target = featureUsageMap[feature];
  if (target.usage.isDisabled) {
    return {
      allowed: false,
      limitReached: true,
      isExpired: false,
      message: `${target.label} is not enabled on your current plan. Upgrade your plan to unlock access.`,
      details,
    };
  }

  if (target.usage.limitReached) {
    return {
      allowed: false,
      limitReached: true,
      isExpired: false,
      message: `Your ${target.label} limit (${target.usage.limit}) has been reached. Upgrade your plan to continue.`,
      details,
    };
  }

  return {
    allowed: true,
    limitReached: false,
    isExpired: false,
    details,
  };
}

/**
 * Validates whether the user's active plan enables a specific boolean feature permission
 * (e.g., detailedReports, prioritySupport).
 */
export async function checkFeaturePermission(
  userId: string,
  permissionKey: keyof IPlanFeaturePermissions,
  featureLabel: string
): Promise<{
  allowed: boolean;
  limitReached: boolean;
  isExpired: boolean;
  message?: string;
  details: UserSubscriptionDetails;
}> {
  const details = await getUserSubscriptionAndUsage(userId);

  if (details.isExpired) {
    return {
      allowed: false,
      limitReached: true,
      isExpired: true,
      message: "Your subscription has expired. Upgrade your plan to continue.",
      details,
    };
  }

  if (!details.featurePermissions?.[permissionKey]) {
    return {
      allowed: false,
      limitReached: true,
      isExpired: false,
      message: `${featureLabel} is not enabled on your current plan. Upgrade your plan to unlock access.`,
      details,
    };
  }

  return {
    allowed: true,
    limitReached: false,
    isExpired: false,
    details,
  };
}

const FEATURE_COUNTER_FIELDS: Record<MeteredFeatureKey, string> = {
  mock_interview: "mockInterviewsUsed",
  ats_scan: "atsScansUsed",
  ai_analysis: "aiAnalysesUsed",
  resume_optimization: "resumeOptimizationsUsed",
  question_bank: "questionBankUsed",
};

/**
 * Automatically updates usage count after every SUCCESSFUL feature operation
 * on the user's current active subscription / period record.
 * Does not deduct if an operation fails.
 */
export async function incrementFeatureUsage(
  userId: string,
  feature: MeteredFeatureKey,
  metadata?: Record<string, any>
): Promise<UserSubscriptionDetails> {
  const context = await resolveSubscriptionContext(userId);
  const { resolvedConfig, effectivePlanName } = resolveEffectivePlanAndConfig(context);

  const usage = await getOrCreateUsageRecord({
    userObjectId: context.userObjectId,
    user: context.user,
    now: context.now,
    latestSubscription: context.latestSubscription,
    hasActiveSubscription: context.hasActiveSubscription,
    isExpired: context.isExpired,
    planName: effectivePlanName,
  });

  const counterField = FEATURE_COUNTER_FIELDS[feature];

  const updatedUsage = await SubscriptionUsageModel.findByIdAndUpdate(
    usage._id,
    {
      $inc: { [counterField]: 1 },
      $set: { lastUsedAt: context.now, planName: effectivePlanName },
      $push: {
        history: {
          feature,
          usedAt: context.now,
          metadata: metadata || {},
        },
      },
    },
    { new: true }
  )
    .select("-history")
    .lean();

  return buildUserSubscriptionDetails(
    context,
    updatedUsage || usage,
    resolvedConfig,
    effectivePlanName
  );
}

/**
 * Returns available higher plans for upgrade
 */
export async function getHigherPlans(currentPrice: number = 0) {
  const activePlans = await MembershipPlanModel.find({ status: "Active" })
    .sort({ sellingPrice: 1 })
    .lean();

  return activePlans.map(formatPlanDoc);
}
