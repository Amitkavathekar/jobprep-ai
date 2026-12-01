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

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function resolveSubscriptionContext(userId: string) {
  const userObjectId = new Types.ObjectId(userId);
  const user = await UserModel.findById(userObjectId);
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

  // 2. Query the latest subscription
  const latestSubscription = await SubscriptionModel.findOne({
    userId: userObjectId,
  })
    .populate("membershipPlanId")
    .sort({ expiryDate: -1, createdAt: -1 });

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

  // 3. Dynamically fetch the plan definition from the Admin panel / database
  let planDoc: any = null;
  const popPlan = latestSubscription?.membershipPlanId as any;
  const popPlanMatchesUserPlan =
    !hasPaidPlanString ||
    (popPlan?.name && popPlan.name.trim().toLowerCase() === userPlanName.toLowerCase());

  if (hasActiveSubscription && latestSubscription?.membershipPlanId && popPlanMatchesUserPlan) {
    if (popPlan && (popPlan._id || popPlan.id)) {
      planDoc = await MembershipPlanModel.findById(popPlan._id || popPlan.id).lean();
    }
  }

  if (!planDoc && hasActiveSubscription && hasPaidPlanString) {
    planDoc = await MembershipPlanModel.findOne({
      name: new RegExp(`^${escapeRegex(userPlanName)}$`, "i"),
    }).lean();
  }

  if (!planDoc && hasActiveSubscription && userPlanName.toLowerCase() === "pro") {
    planDoc = await MembershipPlanModel.findOne({ membershipPlanId: "plan-pro" }).lean();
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

  let usage = await SubscriptionUsageModel.findOne(usageFilter).sort({ createdAt: -1 });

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

    usage = await SubscriptionUsageModel.create({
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
  }

  return usage;
}

/**
 * Retrieves the user's active subscription, dynamic plan definition from Admin,
 * accurate feature usage, remaining counts, and feature limits.
 */
export async function getUserSubscriptionAndUsage(userId: string): Promise<UserSubscriptionDetails> {
  const {
    userObjectId,
    user,
    now,
    latestSubscription,
    hasActiveSubscription,
    isExpired,
    planDoc,
  } = await resolveSubscriptionContext(userId);

  // 4. Resolve dynamic permissions and usage limits from the database plan
  // Free plan has NO usage/run limitations; frontend restricts Free users to 2 visible points + blur
  const freeConfig: {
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

  const expiredConfig: {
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

  const resolvedConfig =
    hasActiveSubscription && planDoc
      ? derivePlanConfiguration(planDoc)
      : hasActiveSubscription
      ? derivePlanConfiguration({ name: user.plan || "Basic", mockLimit: 10, atsLimit: 25 })
      : isExpired
      ? expiredConfig
      : freeConfig;

  const { featurePermissions, usageLimits } = resolvedConfig;

  const effectivePlanName = hasActiveSubscription
    ? planDoc?.name || user.plan || "Active Plan"
    : isExpired
    ? "Expired"
    : "Free";

  // 5. Retrieve or initialize accurate usage record for the active subscription / free tier
  const usage = await getOrCreateUsageRecord({
    userObjectId,
    user,
    now,
    latestSubscription,
    hasActiveSubscription,
    isExpired,
    planName: effectivePlanName,
  });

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
): Promise<void> {
  const {
    userObjectId,
    user,
    now,
    latestSubscription,
    hasActiveSubscription,
    isExpired,
    planDoc,
  } = await resolveSubscriptionContext(userId);

  const effectivePlanName = hasActiveSubscription
    ? planDoc?.name || user.plan || "Active Plan"
    : isExpired
    ? "Expired"
    : "Free";

  const usage = await getOrCreateUsageRecord({
    userObjectId,
    user,
    now,
    latestSubscription,
    hasActiveSubscription,
    isExpired,
    planName: effectivePlanName,
  });

  const counterField = FEATURE_COUNTER_FIELDS[feature];

  await SubscriptionUsageModel.findByIdAndUpdate(
    usage._id,
    {
      $inc: { [counterField]: 1 },
      $set: { lastUsedAt: now, planName: effectivePlanName },
      $push: {
        history: {
          feature,
          usedAt: now,
          metadata: metadata || {},
        },
      },
    },
    { new: true }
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
