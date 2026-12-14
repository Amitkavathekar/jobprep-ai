"use client";

import React, { useState, useMemo } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export type UsageAccessMode = "limited" | "unlimited" | "disabled";

export interface ResourceUsageLimit {
  mode: UsageAccessMode;
  quota: number;
}

export type PlanFeatureKey =
  | "aiAnalysis"
  | "resumeOptimization"
  | "atsResumeAnalysis"
  | "technicalQuestionBank"
  | "aiMockInterviews"
  | "detailedReports"
  | "prioritySupport";

export type PlanFeaturePermissions = Record<PlanFeatureKey, boolean>;

export type UsageLimitKey =
  | "aiAnalyses"
  | "resumeOptimizations"
  | "atsScans"
  | "questionBank"
  | "mockInterviews";

export type PlanUsageLimits = Record<UsageLimitKey, ResourceUsageLimit>;

export interface PlanData {
  id: string;
  name: string;
  description?: string;
  duration: string;
  months: number;
  priceINR: number;
  originalPriceINR?: number;
  badge?: string;
  popular?: boolean;
  features: string[];
  featurePermissions?: PlanFeaturePermissions;
  usageLimits?: PlanUsageLimits;
  mockLimit: string;
  atsLimit: string;
  aiCredits?: number;
  status: "Active" | "Draft" | "Archived";
  subscribersCount: number;
}

// Default plans are stored and fetched dynamically from MongoDB database
export const defaultPlans: PlanData[] = [];

type ModalTab = "general" | "features" | "limits";

interface FeatureDefinition {
  key: PlanFeatureKey;
  label: string;
  description: string;
  usageKey?: UsageLimitKey;
}

interface UsageLimitDefinition {
  key: UsageLimitKey;
  label: string;
  singular: string;
  plural: string;
  permissionKey: PlanFeatureKey;
  defaultQuota: number;
  accentColor: string;
}

export const FEATURE_DEFINITIONS: FeatureDefinition[] = [
  {
    key: "aiAnalysis",
    label: "AI Analysis",
    description: "Job description & resume alignment score, skill gaps, and AI suggestions",
    usageKey: "aiAnalyses",
  },
  {
    key: "resumeOptimization",
    label: "Resume Editor",
    description: "Live AI Resume Editor, bullet point rewriter, and section optimization",
    usageKey: "resumeOptimizations",
  },
  {
    key: "atsResumeAnalysis",
    label: "ATS Analysis",
    description: "ATS parser compatibility scoring and keyword diagnostics",
    usageKey: "atsScans",
  },
  {
    key: "technicalQuestionBank",
    label: "Interview Prep",
    description: "Technical Question Bank, model answers, and personalized study plan",
    usageKey: "questionBank",
  },
  {
    key: "aiMockInterviews",
    label: "Mock Interview",
    description: "Interactive AI Mock Interviews with speech/answer evaluation and scorecards",
    usageKey: "mockInterviews",
  },
  {
    key: "detailedReports",
    label: "Reports & History",
    description: "Comprehensive ATS & interview performance reports with exportable history",
  },
  {
    key: "prioritySupport",
    label: "Priority Support",
    description: "Priority support ticket routing with faster response SLA",
  },
];

export const USAGE_LIMIT_DEFINITIONS: UsageLimitDefinition[] = [
  {
    key: "aiAnalyses",
    label: "AI Analysis",
    singular: "AI Analysis",
    plural: "AI Analyses",
    permissionKey: "aiAnalysis",
    defaultQuota: 25,
    accentColor: "#38bdf8",
  },
  {
    key: "resumeOptimizations",
    label: "Resume Editor",
    singular: "Resume Optimization",
    plural: "Resume Optimizations",
    permissionKey: "resumeOptimization",
    defaultQuota: 50,
    accentColor: "#a855f7",
  },
  {
    key: "atsScans",
    label: "ATS Analysis",
    singular: "ATS Scan",
    plural: "ATS Scans",
    permissionKey: "atsResumeAnalysis",
    defaultQuota: 25,
    accentColor: "#06b6d4",
  },
  {
    key: "questionBank",
    label: "Interview Prep",
    singular: "Question Set",
    plural: "Question Sets",
    permissionKey: "technicalQuestionBank",
    defaultQuota: 20,
    accentColor: "#10b981",
  },
  {
    key: "mockInterviews",
    label: "Mock Interview",
    singular: "Mock Interview",
    plural: "Mock Interviews",
    permissionKey: "aiMockInterviews",
    defaultQuota: 10,
    accentColor: "#ec4899",
  },
];

const DEFAULT_PERMISSIONS: PlanFeaturePermissions = {
  aiAnalysis: true,
  resumeOptimization: true,
  atsResumeAnalysis: true,
  technicalQuestionBank: true,
  aiMockInterviews: true,
  detailedReports: true,
  prioritySupport: false,
};

const DEFAULT_USAGE_LIMITS: PlanUsageLimits = {
  aiAnalyses: { mode: "limited", quota: 25 },
  resumeOptimizations: { mode: "limited", quota: 50 },
  atsScans: { mode: "limited", quota: 25 },
  questionBank: { mode: "unlimited", quota: 0 },
  mockInterviews: { mode: "limited", quota: 10 },
};

const STANDARD_FEATURE_PREFIXES = [
  "ai analysis",
  "unlimited ai analysis",
  "ai mock interviews",
  "unlimited ai mock interviews",
  "mock interview",
  "mock interviews",
  "ats resume",
  "ats analysis",
  "unlimited ats",
  "ats scans",
  "interview prep",
  "technical question bank",
  "full technical question bank",
  "resume editor",
  "resume optimization",
  "reports & history",
  "detailed reports",
  "priority support",
  "priority email",
  "priority chat",
  "priority 24/7",
  "24/7 priority",
];

function parseLegacyLimit(text: string | undefined, fallbackQuota: number): ResourceUsageLimit {
  const lower = (text || "").toLowerCase();
  if (lower.includes("disabled")) {
    return { mode: "disabled", quota: 0 };
  }
  if (lower.includes("unlimited")) {
    return { mode: "unlimited", quota: 0 };
  }
  const match = lower.match(/\d+/);
  return {
    mode: "limited",
    quota: match ? Math.max(1, parseInt(match[0], 10)) : fallbackQuota,
  };
}

function hydrateInitialConfig(initialData?: PlanData | null): {
  permissions: PlanFeaturePermissions;
  limits: PlanUsageLimits;
  customFeatures: string[];
} {
  if (!initialData) {
    return {
      permissions: { ...DEFAULT_PERMISSIONS },
      limits: {
        aiAnalyses: { ...DEFAULT_USAGE_LIMITS.aiAnalyses },
        resumeOptimizations: { ...DEFAULT_USAGE_LIMITS.resumeOptimizations },
        atsScans: { ...DEFAULT_USAGE_LIMITS.atsScans },
        questionBank: { ...DEFAULT_USAGE_LIMITS.questionBank },
        mockInterviews: { ...DEFAULT_USAGE_LIMITS.mockInterviews },
      },
      customFeatures: [],
    };
  }

  const parsedAts = initialData.usageLimits?.atsScans
    ? { mode: initialData.usageLimits.atsScans.mode, quota: initialData.usageLimits.atsScans.quota }
    : parseLegacyLimit(initialData.atsLimit, 25);

  const limits: PlanUsageLimits = {
    mockInterviews: initialData.usageLimits?.mockInterviews
      ? { mode: initialData.usageLimits.mockInterviews.mode, quota: initialData.usageLimits.mockInterviews.quota }
      : parseLegacyLimit(initialData.mockLimit, 10),
    atsScans: parsedAts,
    aiAnalyses: initialData.usageLimits?.aiAnalyses
      ? { mode: initialData.usageLimits.aiAnalyses.mode, quota: initialData.usageLimits.aiAnalyses.quota }
      : { ...parsedAts },
    resumeOptimizations: initialData.usageLimits?.resumeOptimizations
      ? {
          mode: initialData.usageLimits.resumeOptimizations.mode,
          quota: initialData.usageLimits.resumeOptimizations.quota,
        }
      : {
          mode:
            initialData.aiCredits === 0
              ? "disabled"
              : (initialData.aiCredits ?? 0) >= 500
              ? "unlimited"
              : "limited",
          quota:
            initialData.aiCredits && initialData.aiCredits > 0 && initialData.aiCredits < 500
              ? initialData.aiCredits
              : 50,
        },
    questionBank: initialData.usageLimits?.questionBank
      ? { mode: initialData.usageLimits.questionBank.mode, quota: initialData.usageLimits.questionBank.quota }
      : { mode: "unlimited", quota: 0 },
  };

  const permissions: PlanFeaturePermissions = initialData.featurePermissions
    ? { ...DEFAULT_PERMISSIONS, ...initialData.featurePermissions }
    : {
        aiAnalysis: limits.aiAnalyses.mode !== "disabled",
        resumeOptimization: limits.resumeOptimizations.mode !== "disabled",
        atsResumeAnalysis: limits.atsScans.mode !== "disabled",
        technicalQuestionBank: limits.questionBank.mode !== "disabled",
        aiMockInterviews: limits.mockInterviews.mode !== "disabled",
        detailedReports: true,
        prioritySupport: Boolean(
          initialData.features?.some((f) => f.toLowerCase().includes("support")) ||
            initialData.popular ||
            initialData.name.toLowerCase().includes("pro") ||
            initialData.name.toLowerCase().includes("elite")
        ),
      };

  const customFeatures = (initialData.features || []).filter((item) => {
    const lower = item.trim().toLowerCase();
    return (
      lower.length > 0 &&
      !STANDARD_FEATURE_PREFIXES.some((prefix) => lower.includes(prefix)) &&
      !lower.match(/^\d+\s+(ai\s+)?(mock|ats|resume|question|analysis)/)
    );
  });

  return { permissions, limits, customFeatures };
}

export function formatUsageLimitLabel(
  limit: ResourceUsageLimit,
  singular: string,
  plural: string
): string {
  if (limit.mode === "disabled") return "Disabled";
  if (limit.mode === "unlimited") return "Unlimited";
  const unit = limit.quota === 1 ? singular : plural;
  return `${limit.quota} ${unit}`;
}

export function buildCustomerFeaturesList(
  permissions: PlanFeaturePermissions,
  limits: PlanUsageLimits,
  customHighlights: string[]
): string[] {
  const generated: string[] = [];

  if (permissions.aiAnalysis && limits.aiAnalyses.mode !== "disabled") {
    const l = limits.aiAnalyses;
    generated.push(
      l.mode === "unlimited" ? "Unlimited AI Analysis" : `${l.quota} AI Analyses`
    );
  }
  if (permissions.resumeOptimization && limits.resumeOptimizations.mode !== "disabled") {
    const l = limits.resumeOptimizations;
    generated.push(
      l.mode === "unlimited"
        ? "Unlimited Resume Editor & Optimization"
        : `${l.quota} Resume Editor Optimizations`
    );
  }
  if (permissions.atsResumeAnalysis && limits.atsScans.mode !== "disabled") {
    const l = limits.atsScans;
    generated.push(
      l.mode === "unlimited" ? "Unlimited ATS Analysis Scans" : `${l.quota} ATS Analysis Scans`
    );
  }
  if (permissions.technicalQuestionBank && limits.questionBank.mode !== "disabled") {
    const l = limits.questionBank;
    generated.push(
      l.mode === "unlimited"
        ? "Interview Prep & Question Bank (Unlimited)"
        : `Interview Prep (${l.quota} Question Sets)`
    );
  }
  if (permissions.aiMockInterviews && limits.mockInterviews.mode !== "disabled") {
    const l = limits.mockInterviews;
    generated.push(
      l.mode === "unlimited" ? "Unlimited Mock Interviews" : `${l.quota} Mock Interviews`
    );
  }
  if (permissions.detailedReports) {
    generated.push("Reports & History");
  }
  if (permissions.prioritySupport) {
    generated.push("Priority Support");
  }

  for (const extra of customHighlights) {
    const clean = extra.trim();
    if (clean && !generated.some((g) => g.toLowerCase() === clean.toLowerCase())) {
      generated.push(clean);
    }
  }

  return generated;
}

const labelStyle: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  color: "#94a3b8",
  textTransform: "uppercase",
  letterSpacing: "0.05em",
  display: "block",
};

const selectStyle: React.CSSProperties = {
  width: "100%",
  marginTop: 4,
  background: "rgba(18, 18, 45, 0.95)",
  border: "1px solid rgba(255,255,255,0.12)",
  color: "white",
  padding: "8px 12px",
  borderRadius: 8,
  fontSize: 13,
  outline: "none",
};

interface PlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (plan: PlanData) => Promise<boolean | void> | boolean | void;
  onDelete?: (plan: PlanData) => void;
  initialData?: PlanData | null;
}

export default function PlanModal({
  isOpen,
  onClose,
  onSave,
  onDelete,
  initialData,
}: PlanModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>("general");
  const [name, setName] = useState(initialData?.name || "");
  const [description, setDescription] = useState(initialData?.description || "");
  const [duration, setDuration] = useState(initialData?.duration || "3 Months");
  const [monthsInput, setMonthsInput] = useState(String(initialData?.months || 3));
  const [priceInput, setPriceInput] = useState(String(initialData?.priceINR ?? 1499));
  const [status, setStatus] = useState<"Active" | "Draft" | "Archived">(
    initialData?.status || "Active"
  );
  const [isSaving, setIsSaving] = useState(false);

  const months = Math.max(1, Number(monthsInput) || 1);
  const priceINR = Math.max(0, Number(priceInput) || 0);

  const initialConfig = useMemo(() => hydrateInitialConfig(initialData), [initialData]);
  const [featurePermissions, setFeaturePermissions] = useState<PlanFeaturePermissions>(
    initialConfig.permissions
  );
  const [usageLimits, setUsageLimits] = useState<PlanUsageLimits>(initialConfig.limits);
  const [customHighlights, setCustomHighlights] = useState<string[]>(initialConfig.customFeatures);
  const [newHighlightText, setNewHighlightText] = useState("");

  const previewFeatures = useMemo(
    () => buildCustomerFeaturesList(featurePermissions, usageLimits, customHighlights),
    [featurePermissions, usageLimits, customHighlights]
  );

  if (!isOpen) return null;

  const handleTogglePermission = (key: PlanFeatureKey) => {
    const nextEnabled = !featurePermissions[key];
    setFeaturePermissions((prev) => ({ ...prev, [key]: nextEnabled }));

    const def = FEATURE_DEFINITIONS.find((f) => f.key === key);
    if (def?.usageKey) {
      const limitDef = USAGE_LIMIT_DEFINITIONS.find((u) => u.key === def.usageKey);
      setUsageLimits((prev) => {
        const current = prev[def.usageKey!];
        const nextMode: UsageAccessMode = nextEnabled
          ? current.mode === "disabled"
            ? "limited"
            : current.mode
          : "disabled";
        return {
          ...prev,
          [def.usageKey!]: {
            ...current,
            mode: nextMode,
            quota:
              nextMode === "limited"
                ? Math.max(1, current.quota || limitDef?.defaultQuota || 10)
                : current.quota,
          },
        };
      });
    }
  };

  const handleBulkPermissions = (enabled: boolean) => {
    setFeaturePermissions({
      aiAnalysis: enabled,
      resumeOptimization: enabled,
      atsResumeAnalysis: enabled,
      technicalQuestionBank: enabled,
      aiMockInterviews: enabled,
      detailedReports: enabled,
      prioritySupport: enabled,
    });
    setUsageLimits((prev) => {
      const updated = { ...prev };
      for (const def of USAGE_LIMIT_DEFINITIONS) {
        const current = updated[def.key];
        updated[def.key] = {
          ...current,
          mode: enabled ? (current.mode === "disabled" ? "limited" : current.mode) : "disabled",
          quota: enabled && current.quota <= 0 ? def.defaultQuota : current.quota,
        };
      }
      return updated;
    });
  };

  const handleUpdateUsageLimit = (
    key: UsageLimitKey,
    patch: Partial<ResourceUsageLimit>
  ) => {
    const def = USAGE_LIMIT_DEFINITIONS.find((u) => u.key === key);
    setUsageLimits((prev) => {
      const current = prev[key];
      const nextMode = patch.mode ?? current.mode;
      const nextQuota =
        patch.quota !== undefined
          ? Math.max(1, Number(patch.quota) || 1)
          : nextMode === "limited" && current.quota <= 0
          ? def?.defaultQuota || 10
          : current.quota;

      return {
        ...prev,
        [key]: {
          mode: nextMode,
          quota: nextMode === "limited" ? nextQuota : 0,
        },
      };
    });

    if (patch.mode && def) {
      setFeaturePermissions((prev) => ({
        ...prev,
        [def.permissionKey]: patch.mode !== "disabled",
      }));
    }
  };

  const handleAddHighlight = () => {
    const trimmed = newHighlightText.trim();
    if (!trimmed) return;
    if (!customHighlights.some((h) => h.toLowerCase() === trimmed.toLowerCase())) {
      setCustomHighlights((prev) => [...prev, trimmed]);
    }
    setNewHighlightText("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const resolvedMockLimit =
      usageLimits.mockInterviews.mode === "disabled"
        ? "Disabled"
        : usageLimits.mockInterviews.mode === "unlimited"
        ? "Unlimited Mock Interviews"
        : `${usageLimits.mockInterviews.quota} Mock Interviews`;

    const resolvedAtsLimit =
      usageLimits.atsScans.mode === "disabled"
        ? "Disabled"
        : usageLimits.atsScans.mode === "unlimited"
        ? "Unlimited ATS Scans"
        : `${usageLimits.atsScans.quota} ATS Scans`;

    const resolvedAiCredits =
      usageLimits.resumeOptimizations.mode === "disabled"
        ? 0
        : usageLimits.resumeOptimizations.mode === "unlimited"
        ? 500
        : usageLimits.resumeOptimizations.quota;

    const newPlan: PlanData = {
      ...(initialData || {}),
      id: initialData?.id || `plan-${Date.now()}`,
      name: name.trim() || "New Membership Plan",
      description: description.trim(),
      duration,
      months,
      priceINR,
      originalPriceINR: initialData?.originalPriceINR ?? priceINR,
      features: previewFeatures,
      featurePermissions,
      usageLimits,
      mockLimit: resolvedMockLimit,
      atsLimit: resolvedAtsLimit,
      aiCredits: resolvedAiCredits,
      status,
      subscribersCount: initialData?.subscribersCount || 0,
    };

    try {
      setIsSaving(true);
      const saved = await onSave(newPlan);
      if (saved !== false) {
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  };

  const enabledFeaturesCount = Object.values(featurePermissions).filter(Boolean).length;

  const tabs: Array<{ id: ModalTab; label: string; meta: string }> = [
    { id: "general", label: "General", meta: "Info & Pricing" },
    { id: "features", label: "Features", meta: `${enabledFeaturesCount}/${FEATURE_DEFINITIONS.length}` },
    { id: "limits", label: "Usage Limits", meta: "Quotas" },
  ];

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 999,
        background: "rgba(5, 5, 16, 0.8)",
        backdropFilter: "blur(12px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
      className="p-3 sm:p-5"
    >
      <div
        className="glass-card"
        style={{
          width: "100%",
          maxWidth: 1080,
          maxHeight: "92vh",
          display: "flex",
          flexDirection: "column",
          borderRadius: 16,
          border: "1px solid rgba(255, 255, 255, 0.15)",
          background: "rgba(13, 13, 35, 0.96)",
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.8)",
          overflow: "hidden",
        }}
      >
        {/* Modal Header */}
        <div
          className="flex items-start justify-between gap-3 border-b border-white/10 bg-white/[0.02] p-4 sm:px-6"
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 20 }}>💳</span>
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "white" }}>
                {initialData ? `Edit Plan: ${initialData.name}` : "Add New Membership Plan"}
              </h3>
              <span style={{ fontSize: 12, color: "#94a3b8" }}>
                Configure general details, feature permissions, and usage quotas with live customer preview
              </span>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {initialData && onDelete && (
              <button
                type="button"
                onClick={() => onDelete(initialData)}
                style={{
                  background: "rgba(239, 68, 68, 0.12)",
                  border: "1px solid rgba(239, 68, 68, 0.35)",
                  color: "#f87171",
                  height: 32,
                  padding: "0 12px",
                  borderRadius: 8,
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                }}
              >
                Delete Plan
              </button>
            )}
            <button
              type="button"
              aria-label="Close plan modal"
              onClick={onClose}
              style={{
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.12)",
                color: "#94a3b8",
                width: 32,
                height: 32,
                borderRadius: 8,
                cursor: "pointer",
                fontSize: 16,
              }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Modal Body: Left Tabbed Configuration + Right Live Customer Preview */}
        <form
          id="plan-config-form"
          onSubmit={handleSubmit}
          className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 sm:gap-6 sm:p-6 lg:grid-cols-12"
        >
          {/* Left Column: Tabbed Config */}
          <div className="lg:col-span-7" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Navigation Tabs */}
            <div
              role="tablist"
              aria-label="Plan configuration sections"
              className="grid grid-cols-1 gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] p-[5px] sm:grid-cols-3"
            >
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.id)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      padding: "9px 12px",
                      borderRadius: 9,
                      border: isActive
                        ? "1px solid rgba(236, 72, 153, 0.45)"
                        : "1px solid transparent",
                      background: isActive
                        ? "linear-gradient(135deg, rgba(236, 72, 153, 0.22), rgba(124, 58, 237, 0.25))"
                        : "transparent",
                      color: isActive ? "#ffffff" : "#94a3b8",
                      cursor: "pointer",
                      fontSize: 12,
                      fontWeight: isActive ? 700 : 600,
                      transition: "all 0.15s ease",
                    }}
                  >
                    <span>{tab.label}</span>
                    <span
                      style={{
                        fontSize: 10,
                        padding: "1px 6px",
                        borderRadius: 9999,
                        background: isActive ? "rgba(236, 72, 153, 0.25)" : "rgba(255,255,255,0.06)",
                        color: isActive ? "#f9a8d4" : "#64748b",
                        fontFamily: "JetBrains Mono",
                      }}
                    >
                      {tab.meta}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Tab 1: General */}
            {activeTab === "general" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div>
                  <label style={labelStyle}>Plan Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Pro"
                    className="glass-input"
                    style={{ marginTop: 4, padding: "9px 12px", fontSize: 13 }}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label style={labelStyle}>Duration Tag</label>
                    <select
                      value={duration}
                      onChange={(e) => {
                        setDuration(e.target.value);
                        if (e.target.value.includes("1 Month")) setMonthsInput("1");
                        else if (e.target.value.includes("3 Month")) setMonthsInput("3");
                        else if (e.target.value.includes("6 Month")) setMonthsInput("6");
                        else if (e.target.value.includes("1 Year")) setMonthsInput("12");
                      }}
                      style={selectStyle}
                    >
                      <option value="1 Month">1 Month</option>
                      <option value="3 Months">3 Months</option>
                      <option value="6 Months">6 Months</option>
                      <option value="1 Year">1 Year</option>
                      <option value="Custom Pass">Custom Pass</option>
                    </select>
                  </div>

                  <div>
                    <label style={labelStyle}>Duration (Months)</label>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={monthsInput}
                      onChange={(e) => setMonthsInput(e.target.value)}
                      onBlur={() => {
                        const parsed = parseInt(monthsInput, 10);
                        setMonthsInput(
                          String(Number.isFinite(parsed) && parsed >= 1 ? Math.min(24, parsed) : 1)
                        );
                      }}
                      className="glass-input"
                      style={{ marginTop: 4, padding: "9px 12px", fontSize: 13 }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label style={labelStyle}>Price (₹ INR)</label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={priceInput}
                      onChange={(e) => setPriceInput(e.target.value)}
                      onBlur={() => {
                        const parsed = Number(priceInput);
                        setPriceInput(
                          String(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0)
                        );
                      }}
                      className="glass-input"
                      style={{ marginTop: 4, padding: "9px 12px", fontSize: 13 }}
                    />
                  </div>

                  <div>
                    <label style={labelStyle}>Status</label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as "Active" | "Draft" | "Archived")}
                      style={selectStyle}
                    >
                      <option value="Active">Active</option>
                      <option value="Draft">Draft</option>
                      <option value="Archived">Archived</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label style={labelStyle}>Description</label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe who this membership tier is designed for and its primary value..."
                    className="glass-textarea"
                    style={{
                      marginTop: 4,
                      background: "rgba(255, 255, 255, 0.05)",
                      border: "1px solid rgba(255, 255, 255, 0.12)",
                      fontSize: 13,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Tab 2: Features */}
            {activeTab === "features" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span style={{ fontSize: 12, color: "#94a3b8" }}>
                    Enable or disable user module features included in this plan
                  </span>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => handleBulkPermissions(true)}
                      className="btn-ghost"
                      style={{ padding: "4px 10px", fontSize: 11 }}
                    >
                      Enable All
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBulkPermissions(false)}
                      className="btn-ghost"
                      style={{ padding: "4px 10px", fontSize: 11 }}
                    >
                      Disable All
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {FEATURE_DEFINITIONS.map((feat) => {
                    const checked = featurePermissions[feat.key];
                    return (
                      <label
                        key={feat.key}
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 10,
                          padding: "12px 14px",
                          borderRadius: 10,
                          cursor: "pointer",
                          background: checked
                            ? "rgba(16, 185, 129, 0.08)"
                            : "rgba(255, 255, 255, 0.025)",
                          border: checked
                            ? "1px solid rgba(16, 185, 129, 0.35)"
                            : "1px solid rgba(255, 255, 255, 0.08)",
                          transition: "all 0.15s ease",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleTogglePermission(feat.key)}
                          style={{
                            marginTop: 2,
                            width: 16,
                            height: 16,
                            accentColor: "#ec4899",
                            cursor: "pointer",
                            flexShrink: 0,
                          }}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                            <span style={{ fontSize: 13, fontWeight: 700, color: "#f8fafc" }}>
                              {feat.label}
                            </span>
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                color: checked ? "#34d399" : "#64748b",
                              }}
                            >
                              {checked ? "ON" : "OFF"}
                            </span>
                          </div>
                          <p style={{ margin: "3px 0 0", fontSize: 11, lineHeight: 1.4, color: "#94a3b8" }}>
                            {feat.description}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>

                {/* Additional Custom Highlights */}
                <div
                  style={{
                    marginTop: 4,
                    padding: 12,
                    borderRadius: 10,
                    background: "rgba(255, 255, 255, 0.02)",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                  }}
                >
                  <label style={{ ...labelStyle, marginBottom: 6 }}>
                    Additional Plan Highlights ({customHighlights.length})
                  </label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      type="text"
                      value={newHighlightText}
                      onChange={(e) => setNewHighlightText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddHighlight();
                        }
                      }}
                      placeholder="Optional extra perk (e.g. Dedicated Placement Advisor)..."
                      className="glass-input"
                      style={{ padding: "7px 10px", fontSize: 12 }}
                    />
                    <button
                      type="button"
                      onClick={handleAddHighlight}
                      style={{
                        background: "rgba(236, 72, 153, 0.18)",
                        border: "1px solid rgba(236, 72, 153, 0.6)",
                        color: "#f472b6",
                        padding: "6px 14px",
                        borderRadius: 8,
                        cursor: "pointer",
                        fontWeight: 700,
                        fontSize: 12,
                        whiteSpace: "nowrap",
                      }}
                    >
                      + Add
                    </button>
                  </div>
                  {customHighlights.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                      {customHighlights.map((item, idx) => (
                        <span
                          key={`${item}-${idx}`}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            background: "rgba(255,255,255,0.05)",
                            border: "1px solid rgba(255,255,255,0.1)",
                            borderRadius: 6,
                            padding: "4px 8px",
                            fontSize: 11,
                            color: "#cbd5e1",
                          }}
                        >
                          <span>✓ {item}</span>
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <button
                                  type="button"
                                  aria-label="Remove highlight"
                                  onClick={() =>
                                    setCustomHighlights((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  style={{
                                    background: "none",
                                    border: "none",
                                    color: "#f87171",
                                    cursor: "pointer",
                                    padding: 0,
                                    fontSize: 11,
                                  }}
                                >
                                  ✕
                                </button>
                              }
                            />
                            <TooltipContent side="top" sideOffset={6}>
                              Remove highlight
                            </TooltipContent>
                          </Tooltip>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tab 3: Usage Limits */}
            {activeTab === "limits" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <span style={{ fontSize: 12, color: "#94a3b8" }}>
                  Configure numerical quotas, unlimited access, or disabled access for each user feature
                </span>

                {USAGE_LIMIT_DEFINITIONS.map((def) => {
                  const current = usageLimits[def.key];
                  const isDisabled = current.mode === "disabled";
                  const isUnlimited = current.mode === "unlimited";

                  return (
                    <div
                      key={def.key}
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        background: "rgba(255, 255, 255, 0.03)",
                        border: `1px solid ${
                          isDisabled ? "rgba(239, 68, 68, 0.25)" : "rgba(255, 255, 255, 0.09)"
                        }`,
                        borderLeft: `3px solid ${isDisabled ? "#ef4444" : def.accentColor}`,
                        display: "flex",
                        flexDirection: "column",
                        gap: 10,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 8,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 13, fontWeight: 700, color: "#ffffff" }}>
                            {def.label}
                          </span>
                          <span
                            style={{
                              fontSize: 10,
                              padding: "2px 7px",
                              borderRadius: 9999,
                              fontWeight: 700,
                              background: isDisabled
                                ? "rgba(239,68,68,0.15)"
                                : isUnlimited
                                ? "rgba(16,185,129,0.15)"
                                : "rgba(56,189,248,0.15)",
                              color: isDisabled ? "#f87171" : isUnlimited ? "#34d399" : "#38bdf8",
                            }}
                          >
                            {formatUsageLimitLabel(current, def.singular, def.plural)}
                          </span>
                        </div>

                        {/* Access Mode Segmented Control */}
                        <div
                          style={{
                            display: "inline-flex",
                            background: "rgba(0,0,0,0.35)",
                            borderRadius: 8,
                            padding: 3,
                            border: "1px solid rgba(255,255,255,0.08)",
                          }}
                        >
                          {(
                            [
                              { id: "limited", label: "Quota" },
                              { id: "unlimited", label: "Unlimited" },
                              { id: "disabled", label: "Disabled" },
                            ] as Array<{ id: UsageAccessMode; label: string }>
                          ).map((modeOption) => {
                            const active = current.mode === modeOption.id;
                            return (
                              <button
                                key={modeOption.id}
                                type="button"
                                onClick={() =>
                                  handleUpdateUsageLimit(def.key, { mode: modeOption.id })
                                }
                                style={{
                                  padding: "4px 10px",
                                  borderRadius: 6,
                                  border: "none",
                                  fontSize: 11,
                                  fontWeight: active ? 700 : 500,
                                  cursor: "pointer",
                                  background: active
                                    ? modeOption.id === "disabled"
                                      ? "rgba(239, 68, 68, 0.35)"
                                      : "linear-gradient(135deg, #ec4899, #7c3aed)"
                                    : "transparent",
                                  color: active ? "#ffffff" : "#94a3b8",
                                }}
                              >
                                {modeOption.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div style={{ opacity: isDisabled ? 0.5 : 1 }}>
                        <label style={labelStyle}>Numerical Quota</label>
                        <input
                          type="number"
                          min={1}
                          disabled={isDisabled || isUnlimited}
                          value={isUnlimited || isDisabled ? "" : current.quota || ""}
                          placeholder={isUnlimited ? "∞ Unlimited" : isDisabled ? "Disabled" : "10"}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === "") {
                              setUsageLimits((prev) => ({
                                ...prev,
                                [def.key]: { ...prev[def.key], quota: 0 },
                              }));
                              return;
                            }
                            const parsed = parseInt(raw, 10);
                            if (!Number.isNaN(parsed)) {
                              handleUpdateUsageLimit(def.key, {
                                quota: Math.max(1, parsed),
                              });
                            }
                          }}
                          onBlur={() => {
                            if (!isDisabled && !isUnlimited && (!current.quota || current.quota < 1)) {
                              handleUpdateUsageLimit(def.key, {
                                quota: def.defaultQuota || 1,
                              });
                            }
                          }}
                          className="glass-input"
                          style={{ marginTop: 4, padding: "7px 10px", fontSize: 12 }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Live Customer-Facing Plan Preview */}
          <div className="lg:col-span-5" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: "#ec4899",
                  fontFamily: "JetBrains Mono",
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                }}
              >
                ● Live Customer Preview
              </span>
              <span
                style={{
                  fontSize: 10,
                  color: status === "Active" ? "#34d399" : "#facc15",
                  background: "rgba(255,255,255,0.05)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  padding: "2px 8px",
                  borderRadius: 9999,
                  fontWeight: 600,
                }}
              >
                {status === "Active" ? "Visible to Customers" : `${status} (Hidden)`}
              </span>
            </div>

            <div
              className="glass-card"
              style={{
                padding: 22,
                borderRadius: 18,
                position: "relative",
                border: initialData?.popular
                  ? "2px solid rgba(124, 58, 237, 0.7)"
                  : "1px solid rgba(255,255,255,0.12)",
                background:
                  "linear-gradient(155deg, rgba(124, 58, 237, 0.16), rgba(15, 15, 42, 0.94))",
                boxShadow: "0 14px 35px rgba(0,0,0,0.5)",
                display: "flex",
                flexDirection: "column",
                gap: 14,
              }}
            >
              {initialData?.badge && (
                <div
                  style={{
                    position: "absolute",
                    top: -11,
                    right: 16,
                    background: "linear-gradient(135deg, #7c3aed, #ec4899)",
                    color: "#ffffff",
                    fontSize: 10,
                    fontWeight: 800,
                    padding: "3px 10px",
                    borderRadius: 9999,
                    letterSpacing: "0.06em",
                  }}
                >
                  {initialData.badge}
                </div>
              )}

              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      fontFamily: "JetBrains Mono",
                      color: "#38bdf8",
                      textTransform: "uppercase",
                    }}
                  >
                    {duration} ({months || 1} Month{(months || 1) > 1 ? "s" : ""})
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      padding: "2px 8px",
                      borderRadius: 4,
                      background:
                        status === "Active" ? "rgba(16, 185, 129, 0.15)" : "rgba(239, 68, 68, 0.15)",
                      color: status === "Active" ? "#34d399" : "#f87171",
                      fontWeight: 600,
                    }}
                  >
                    ● {status}
                  </span>
                </div>

                <h4 style={{ fontSize: 22, fontWeight: 800, color: "white", margin: "8px 0 4px" }}>
                  {name.trim() || "Untitled Plan"}
                </h4>

                {description.trim() && (
                  <p style={{ margin: "0 0 6px", fontSize: 12, lineHeight: 1.45, color: "#94a3b8" }}>
                    {description.trim()}
                  </p>
                )}

                <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 8 }}>
                  <span style={{ fontSize: 30, fontWeight: 900, color: "#ffffff" }}>
                    ₹{(Number(priceINR) || 0).toLocaleString("en-IN")}
                  </span>
                  <span style={{ fontSize: 11, color: "#94a3b8" }}>
                    / {duration.toLowerCase()} (~₹
                    {Math.round((Number(priceINR) || 0) / Math.max(1, Number(months) || 1)).toLocaleString("en-IN")}
                    /mo)
                  </span>
                </div>
              </div>

              {/* Dynamic Feature Permissions List */}
              <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                {previewFeatures.length === 0 ? (
                  <span style={{ fontSize: 12, color: "#64748b", fontStyle: "italic" }}>
                    No features enabled yet. Select permissions in the Features tab.
                  </span>
                ) : (
                  previewFeatures.map((feat, idx) => (
                    <div
                      key={`${feat}-${idx}`}
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 8,
                        fontSize: 12,
                        color: "#e2e8f0",
                      }}
                    >
                      <span style={{ color: "#10b981", fontWeight: 800 }}>✓</span>
                      <span>{feat}</span>
                    </div>
                  ))
                )}
              </div>

              <button
                type="button"
                disabled
                style={{
                  width: "100%",
                  padding: "11px",
                  borderRadius: 10,
                  background: "linear-gradient(135deg, #ec4899, #7c3aed)",
                  color: "white",
                  fontWeight: 700,
                  fontSize: 13,
                  border: "none",
                  opacity: 0.88,
                  marginTop: 4,
                }}
              >
                Get {name.trim() || "Plan"} →
              </button>
            </div>
          </div>
        </form>

        {/* Modal Footer */}
        <div
          className="flex flex-col-reverse gap-3 border-t border-white/10 bg-white/[0.02] px-4 py-3.5 sm:flex-row sm:justify-end sm:px-6"
        >
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="btn-ghost"
            style={{ padding: "8px 18px", fontSize: 13, borderRadius: 8 }}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="plan-config-form"
            disabled={isSaving}
            className="btn-primary disabled:opacity-60"
            style={{
              padding: "8px 22px",
              fontSize: 13,
              borderRadius: 8,
              background: "linear-gradient(135deg, #ec4899, #7c3aed)",
            }}
          >
            {isSaving
              ? "Saving..."
              : initialData
              ? "Save Changes"
              : "Create Plan"}
          </button>
        </div>
      </div>
    </div>
  );
}
