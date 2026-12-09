import api from "@/lib/axios";
import type {
  PlanFeaturePermissions,
  PlanUsageLimits,
} from "@/components/admin/PlanModal";

export interface FeatureUsageItem {
  used: number;
  limit: number;
  remaining: number | "Unlimited";
  isUnlimited: boolean;
  isDisabled?: boolean;
  limitReached: boolean;
}

export interface UserSubscriptionInfo {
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
    featurePermissions?: PlanFeaturePermissions;
    usageLimits?: PlanUsageLimits;
    mockLimitText: string;
    atsLimitText: string;
    mockLimit: number;
    atsLimit: number;
    isUnlimitedMock: boolean;
    isUnlimitedAts: boolean;
  };
  usage: {
    mockInterviews: FeatureUsageItem;
    atsScans: FeatureUsageItem;
    aiAnalyses?: FeatureUsageItem;
    resumeOptimizations?: FeatureUsageItem;
    questionBank?: FeatureUsageItem;
  };
  features: string[];
  featurePermissions?: PlanFeaturePermissions;
  usageLimits?: PlanUsageLimits;
  startDate?: string;
  expiryDate?: string;
}

export async function fetchMySubscriptionApi(): Promise<UserSubscriptionInfo | null> {
  try {
    const res = await api.get("/subscriptions/my-subscription");
    if (res.data?.success && res.data.data) {
      return res.data.data;
    }
    return null;
  } catch (err) {
    console.warn("Could not fetch my subscription:", err);
    return null;
  }
}

export async function checkFeatureLimitApi(
  feature: "mock_interview" | "ats_scan" | "ai_analysis" | "resume_optimization" | "question_bank"
): Promise<{
  allowed: boolean;
  message?: string;
  limitReached?: boolean;
  isExpired?: boolean;
  data?: UserSubscriptionInfo;
}> {
  try {
    const res = await api.post("/subscriptions/check-limit", { feature });
    return {
      allowed: Boolean(res.data?.allowed),
      data: res.data?.data,
    };
  } catch (err: any) {
    const data = err?.response?.data;
    return {
      allowed: false,
      limitReached: Boolean(data?.limitReached),
      isExpired: Boolean(data?.isExpired),
      message: data?.message || "Your plan limit has been reached. Upgrade your plan to continue.",
      data: data?.data,
    };
  }
}

export async function consumeFeatureLimitApi(
  feature: "mock_interview" | "ats_scan" | "ai_analysis" | "resume_optimization" | "question_bank",
  metadata?: Record<string, any>
): Promise<{
  allowed: boolean;
  message?: string;
  limitReached?: boolean;
  isExpired?: boolean;
  data?: UserSubscriptionInfo;
}> {
  try {
    const res = await api.post("/subscriptions/consume-limit", { feature, metadata });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("subscription-usage-updated"));
    }
    return {
      allowed: Boolean(res.data?.allowed),
      data: res.data?.data,
    };
  } catch (err: any) {
    const data = err?.response?.data;
    return {
      allowed: false,
      limitReached: Boolean(data?.limitReached ?? true),
      isExpired: Boolean(data?.isExpired),
      message: data?.message || "Your plan limit has been reached. Upgrade your plan to continue.",
      data: data?.data,
    };
  }
}

export function showPlanToast(
  message: string,
  variant: "expired" | "limit" = "limit"
) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("plan-limit-toast", {
        detail: { message, variant },
      })
    );
  }
}

export function openUpgradeModal(message?: string) {
  if (typeof window !== "undefined") {
    if (message) {
      showPlanToast(
        message,
        message.toLowerCase().includes("expired") ? "expired" : "limit"
      );
    }
    window.dispatchEvent(
      new CustomEvent("open-membership-modal", {
        detail: { message: message || null, showToast: Boolean(message) },
      })
    );
  }
}
