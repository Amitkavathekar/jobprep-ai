"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { AdminScreen, AdminUser, Coupon } from "@/types";
import { PlanData } from "./PlanModal";
import { ActivityLogItem } from "@/types";
import {
  fetchAdminUsersApi,
  suspendUserApi,
  issueUserRefundApi,
  resetUserPasswordApi,
} from "@/services/adminUserService";
import { fetchPlansApi } from "@/services/planService";
import { fetchCouponsApi } from "@/services/couponService";
import { logAdminActivity } from "@/services/activityLogService";
import {
  fetchDashboardStatsApi,
  fetchDashboardCandidatesApi,
  fetchDashboardDrilldownApi,
  DashboardStats,
  PlanDistributionItem,
} from "@/services/dashboardService";
import UserDetailView from "./UserDetailView";
import UserDirectory from "./UserDirectory";
import AdminNotificationBell from "./AdminNotificationBell";
import EmptyState from "./EmptyState";
import type { KpiModalType } from "./KpiDrilldownModal";
import { SquareSpin } from "@/components/ui/loader";
import { DatePicker } from "@/components/common";

const KpiDrilldownModal = dynamic(
  () => import("./KpiDrilldownModal"),
  { ssr: false }
);

export interface AdminPanelProps {
  onLogout?: () => void;
  initialScreen?: AdminScreen;
}

type TimeframeOption = "1 Week" | "1 Month" | "6 Months" | "1 Year" | "All Time" | "Custom";
type UserStatusFilterOption = "All" | "Active" | "Suspended" | "Deleted";

function shiftDateString(dateStr: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return dateStr;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  d.setDate(d.getDate() + days);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

const KNOWN_PLAN_COLORS: Record<string, string> = {
  basic: "#00c2ff",
  plus: "#00e5ff",
  pro: "#ec4899",
  elite: "#a855f7",
};

const EXTRA_PLAN_COLORS = [
  "#10b981",
  "#f59e0b",
  "#38bdf8",
  "#f43f5e",
  "#818cf8",
  "#14b8a6",
];

function getSegmentColor(key: string, index: number): string {
  const norm = key.trim().toLowerCase();
  if (KNOWN_PLAN_COLORS[norm]) return KNOWN_PLAN_COLORS[norm];
  return EXTRA_PLAN_COLORS[index % EXTRA_PLAN_COLORS.length];
}

function isDeletedUser(user: AdminUser): boolean {
  return user.status === "Deleted";
}

function hasPaidPlan(user: AdminUser): boolean {
  const plan = String(user.plan || "").trim().toLowerCase();
  return Boolean(plan && plan !== "none" && plan !== "free");
}

function isActivePlanMember(user: AdminUser): boolean {
  return !isDeletedUser(user) && user.status === "Active" && hasPaidPlan(user);
}

function isSuspendedUser(user: AdminUser): boolean {
  return !isDeletedUser(user) && user.status === "Suspended";
}

function isNonPlanMember(user: AdminUser): boolean {
  return !isDeletedUser(user) && !isSuspendedUser(user) && !isActivePlanMember(user);
}

export default function AdminPanel({ onLogout, initialScreen = "admin-dashboard" }: AdminPanelProps) {
  const [activeAdminScreen, setActiveAdminScreen] = useState<AdminScreen>(initialScreen);

  // Dynamic default dates: last 30 days up to today
  const [customStartDate, setCustomStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split("T")[0];
  });
  const [customEndDate, setCustomEndDate] = useState(() => {
    return new Date().toISOString().split("T")[0];
  });

  // Global Dashboard Timeframe & User Status Filter States
  const [dashboardDateFilter, setDashboardDateFilter] = useState<TimeframeOption>("All Time");
  const [userStatusFilter, setUserStatusFilter] = useState<UserStatusFilterOption>("All");
  const [dashboardTablePage, setDashboardTablePage] = useState(1);
  const [cardTableFilter, setCardTableFilter] = useState<"all" | "active" | "non-plan">("all");

  // KPI Modal State for Drill-Down
  const [activeKpiModal, setActiveKpiModal] = useState<{
    type: KpiModalType;
    title: string;
    icon: string;
  } | null>(null);

  // Core Data States - 100% real data from database, no dummy fallbacks
  const [dashboardStats, setDashboardStats] = useState<DashboardStats | null>(null);
  const [candidatesResult, setCandidatesResult] = useState<{
    candidates: AdminUser[];
    total: number;
    page: number;
    totalPages: number;
  }>({ candidates: [], total: 0, page: 1, totalPages: 1 });
  const [drilldownUsers, setDrilldownUsers] = useState<AdminUser[]>([]);
  const [isDrilldownLoading, setIsDrilldownLoading] = useState(false);
  const [plans, setPlans] = useState<PlanData[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [selectedUserDetail, setSelectedUserDetail] = useState<AdminUser | null>(null);
  const [selectedDonutTier, setSelectedDonutTier] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isTableLoading, setIsTableLoading] = useState(false);

  const pageSize = 5;

  const getDashboardFilterParams = useCallback(
    () => ({
      period: dashboardDateFilter,
      startDate: dashboardDateFilter === "Custom" ? customStartDate : undefined,
      endDate: dashboardDateFilter === "Custom" ? customEndDate : undefined,
      status: userStatusFilter,
    }),
    [dashboardDateFilter, customStartDate, customEndDate, userStatusFilter]
  );

  const addAuditLog = (action: string, targetId: string, type: string = "User Action") => {
    logAdminActivity({
      action,
      target: `User ID: ${targetId}`,
      type,
    });
  };

  const refreshDashboardAll = useCallback(
    async (options?: { showInitialLoader?: boolean }) => {
      if (
        dashboardDateFilter === "Custom" &&
        (!customStartDate || !customEndDate || customStartDate >= customEndDate)
      ) {
        return;
      }

      if (options?.showInitialLoader) {
        setIsLoading(true);
      }

      const filterParams = getDashboardFilterParams();
      try {
        const [statsData, candidatesData, loadedUsers, loadedPlans, loadedCoupons] =
          await Promise.all([
            fetchDashboardStatsApi(filterParams, { throwOnError: true }),
            fetchDashboardCandidatesApi(
              {
                ...filterParams,
                cardFilter: cardTableFilter,
                page: dashboardTablePage,
                limit: pageSize,
              },
              { throwOnError: true }
            ),
            fetchAdminUsersApi({ force: true }),
            fetchPlansApi({ force: true }),
            fetchCouponsApi(),
          ]);

        if (statsData) {
          setDashboardStats(statsData);
        }
        setCandidatesResult({
          candidates: candidatesData.candidates || [],
          total: candidatesData.total ?? 0,
          page: candidatesData.page ?? dashboardTablePage,
          totalPages: candidatesData.totalPages ?? 1,
        });
        setUsers(loadedUsers || []);
        setPlans(loadedPlans || []);
        setCoupons(loadedCoupons || []);
        setSelectedUserDetail((prev) =>
          prev ? loadedUsers.find((u) => u.id === prev.id) || null : null
        );
      } catch (err) {
        console.error("Error loading dashboard data from database:", err);
        toast.error("Failed to fetch latest dashboard data from MongoDB.");
      } finally {
        if (options?.showInitialLoader) {
          setIsLoading(false);
        }
      }
    },
    [
      dashboardDateFilter,
      customStartDate,
      customEndDate,
      cardTableFilter,
      dashboardTablePage,
      getDashboardFilterParams,
    ]
  );

  const refreshDeletionAndUsers = useCallback(async () => {
    await refreshDashboardAll();
  }, [refreshDashboardAll]);

  // Initial load from MongoDB
  useEffect(() => {
    void refreshDashboardAll({ showInitialLoader: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-refresh whenever admin records or plans change, window regains focus, or periodically
  useEffect(() => {
    const handleSync = () => {
      void refreshDashboardAll();
    };
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void refreshDashboardAll();
    }, 30_000);
    window.addEventListener("admin-users-updated", handleSync);
    window.addEventListener("admin-deletion-requests-updated", handleSync);
    window.addEventListener("plans-updated", handleSync);
    window.addEventListener("focus", handleSync);
    return () => {
      clearInterval(interval);
      window.removeEventListener("admin-users-updated", handleSync);
      window.removeEventListener("admin-deletion-requests-updated", handleSync);
      window.removeEventListener("plans-updated", handleSync);
      window.removeEventListener("focus", handleSync);
    };
  }, [refreshDashboardAll]);

  const hasMountedStatsFilterRef = useRef(false);

  // Refresh stats & paginated candidates whenever filters or page change
  useEffect(() => {
    if (!hasMountedStatsFilterRef.current) {
      hasMountedStatsFilterRef.current = true;
      return;
    }
    if (
      dashboardDateFilter === "Custom" &&
      (!customStartDate || !customEndDate || customStartDate >= customEndDate)
    ) {
      return;
    }

    let cancelled = false;
    async function refreshFilteredData() {
      setIsTableLoading(true);
      const filterParams = getDashboardFilterParams();
      try {
        const [statsData, candidatesData] = await Promise.all([
          fetchDashboardStatsApi(filterParams, { throwOnError: true }),
          fetchDashboardCandidatesApi(
            {
              ...filterParams,
              cardFilter: cardTableFilter,
              page: dashboardTablePage,
              limit: pageSize,
            },
            { throwOnError: true }
          ),
        ]);
        if (!cancelled) {
          if (statsData) {
            setDashboardStats(statsData);
          }
          setCandidatesResult({
            candidates: candidatesData.candidates || [],
            total: candidatesData.total ?? 0,
            page: candidatesData.page ?? dashboardTablePage,
            totalPages: candidatesData.totalPages ?? 1,
          });
        }
      } catch (err) {
        console.error("Error refreshing dashboard stats:", err);
        if (!cancelled) {
          toast.error("Failed to refresh filtered dashboard data.");
        }
      } finally {
        if (!cancelled) {
          setIsTableLoading(false);
        }
      }
    }
    refreshFilteredData();
    return () => {
      cancelled = true;
    };
  }, [
    dashboardDateFilter,
    customStartDate,
    customEndDate,
    userStatusFilter,
    cardTableFilter,
    dashboardTablePage,
    getDashboardFilterParams,
  ]);

  // Filter Users based on Global Date Range & User Status
  const dashboardFilteredUsers = useMemo(() => {
    let dateFiltered = users;

    if (dashboardDateFilter === "Custom") {
      const start = new Date(customStartDate);
      const end = new Date(customEndDate);
      end.setUTCHours(23, 59, 59, 999);
      dateFiltered = users.filter((u) => {
        if (!u.joined || u.joined === "N/A") return false;
        const jDate = new Date(u.joined);
        if (Number.isNaN(jDate.getTime())) return false;
        return jDate >= start && jDate <= end;
      });
    } else if (dashboardDateFilter !== "All Time") {
      let cutoffDays = 365;
      if (dashboardDateFilter === "1 Week") cutoffDays = 7;
      else if (dashboardDateFilter === "1 Month") cutoffDays = 30;
      else if (dashboardDateFilter === "6 Months") cutoffDays = 180;
      else if (dashboardDateFilter === "1 Year") cutoffDays = 365;

      const cutoffDate = new Date(Date.now() - cutoffDays * 24 * 60 * 60 * 1000);
      cutoffDate.setUTCHours(0, 0, 0, 0);

      dateFiltered = users.filter((u) => {
        if (!u.joined || u.joined === "N/A") return false;
        const joinedDate = new Date(u.joined);
        if (Number.isNaN(joinedDate.getTime())) return false;
        return joinedDate.getTime() >= cutoffDate.getTime();
      });
    }

    if (userStatusFilter === "Active") {
      return dateFiltered.filter((u) => u.status !== "Suspended" && u.status !== "Deleted");
    }
    if (userStatusFilter === "Suspended") {
      return dateFiltered.filter((u) => u.status === "Suspended");
    }
    if (userStatusFilter === "Deleted") {
      return dateFiltered.filter((u) => u.status === "Deleted");
    }
    return dateFiltered;
  }, [users, dashboardDateFilter, customStartDate, customEndDate, userStatusFilter]);

  const isScopedToInactiveGroup =
    userStatusFilter === "Suspended" || userStatusFilter === "Deleted";

  // Aggregate Metrics for KPI Cards (Real Data)
  const totalUsersCount = dashboardStats?.totalUsers ?? dashboardFilteredUsers.length;
  const activePlanMembersCount =
    dashboardStats?.activeSubscribers ??
    dashboardFilteredUsers.filter((u) =>
      isScopedToInactiveGroup ? hasPaidPlan(u) : isActivePlanMember(u)
    ).length;
  const nonPlanMembersCount =
    dashboardStats?.freeOrExpiredUsers ??
    dashboardFilteredUsers.filter((u) =>
      isScopedToInactiveGroup ? !hasPaidPlan(u) : isNonPlanMember(u)
    ).length;
  const suspendedUsersCount =
    dashboardStats?.suspendedUsers ??
    dashboardFilteredUsers.filter(isSuspendedUser).length;
  const deletedUsersCount =
    dashboardStats?.deletedUsers ??
    dashboardFilteredUsers.filter(isDeletedUser).length;

  // Plan Distribution Breakdown (Real Data - dynamically synced with Admin plans)
  const planDistribution = useMemo(() => {
    const withPlan =
      userStatusFilter === "All"
        ? dashboardFilteredUsers.filter((u) => !isDeletedUser(u) && hasPaidPlan(u))
        : dashboardFilteredUsers.filter(hasPaidPlan);
    const sumTierSpent = (list: AdminUser[]) =>
      list.reduce((acc, u) => {
        const num = parseInt(String(u.spent || "").replace(/[^0-9]/g, ""), 10) || 0;
        return acc + num;
      }, 0);

    const apiDist = dashboardStats?.planDistribution;
    if (apiDist) {
      const apiPlans: PlanDistributionItem[] =
        Array.isArray(apiDist.plans) && apiDist.plans.length > 0
          ? apiDist.plans
          : [
            { key: "basic", name: "Basic", ...apiDist.basic },
            { key: "plus", name: "Plus", ...apiDist.plus },
            { key: "pro", name: "Pro", ...apiDist.pro },
            { key: "elite", name: "Elite", ...apiDist.elite },
          ];

      const mergedByKey = new Map<string, PlanDistributionItem>();
      for (const item of apiPlans) {
        const key = (item.key || item.name || "").trim().toLowerCase();
        if (!key) continue;
        if (item.revenueFormatted) {
          mergedByKey.set(key, {
            key,
            name: item.name,
            count: item.count,
            pct: item.pct,
            revenue: item.revenue ?? 0,
            revenueFormatted: item.revenueFormatted,
          });
        } else {
          const matched = withPlan.filter((u) => u.plan?.trim().toLowerCase() === key);
          const rev = sumTierSpent(matched);
          mergedByKey.set(key, {
            key,
            name: item.name,
            count: item.count,
            pct: item.pct,
            revenue: rev,
            revenueFormatted: `₹${rev.toLocaleString("en-IN")}`,
          });
        }
      }

      for (const p of plans) {
        if (p.status === "Archived") continue;
        const name = (p.name || "").trim();
        const key = name.toLowerCase();
        if (key && !mergedByKey.has(key)) {
          const matched = withPlan.filter((u) => u.plan?.trim().toLowerCase() === key);
          const count = matched.length;
          const pct =
            apiDist.totalWithPlan > 0
              ? Math.round((count / apiDist.totalWithPlan) * 100)
              : 0;
          const rev = sumTierSpent(matched);
          mergedByKey.set(key, {
            key,
            name,
            count,
            pct,
            revenue: rev,
            revenueFormatted: `₹${rev.toLocaleString("en-IN")}`,
          });
        }
      }

      return {
        totalWithPlan: apiDist.totalWithPlan,
        plans: Array.from(mergedByKey.values()),
        revenueFormatted: apiDist.revenueFormatted,
      };
    }

    const totalWithPlan = withPlan.length;
    const planEntries = new Map<string, { key: string; name: string; users: AdminUser[] }>();
    const seedPlans = plans
      .filter((p) => p.status !== "Archived")
      .map((p) => p.name);

    for (const rawName of seedPlans) {
      const name = String(rawName || "").trim();
      const key = name.toLowerCase();
      if (key && !planEntries.has(key)) {
        planEntries.set(key, { key, name, users: [] });
      }
    }

    for (const u of withPlan) {
      const rawName = String(u.plan || "").trim();
      const key = rawName.toLowerCase();
      if (!key || key === "none") continue;
      let entry = planEntries.get(key);
      if (!entry) {
        entry = { key, name: rawName, users: [] };
        planEntries.set(key, entry);
      }
      entry.users.push(u);
    }

    const fallbackPlans: PlanDistributionItem[] = Array.from(planEntries.values()).map((entry) => {
      const count = entry.users.length;
      const pct = totalWithPlan > 0 ? Math.round((count / totalWithPlan) * 100) : 0;
      const revenue = sumTierSpent(entry.users);
      return {
        key: entry.key,
        name: entry.name,
        count,
        pct,
        revenue,
        revenueFormatted: `₹${revenue.toLocaleString("en-IN")}`,
      };
    });

    const planRevenueSum = sumTierSpent(withPlan);

    return {
      totalWithPlan,
      plans: fallbackPlans,
      revenueFormatted: `₹${planRevenueSum.toLocaleString("en-IN")}`,
    };
  }, [dashboardStats, dashboardFilteredUsers, plans]);

  // Dynamic Revenue Growth Bar Chart Data (Real Data from Transactions)
  const revenueChartData = useMemo(() => {
    if (dashboardStats?.revenueChartData && dashboardStats.revenueChartData.length > 0) {
      return dashboardStats.revenueChartData;
    }
    const defaultLabels =
      dashboardDateFilter === "1 Week"
        ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
        : dashboardDateFilter === "1 Month"
          ? ["W1", "W2", "W3", "W4"]
          : ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];

    return defaultLabels.map((label, idx) => ({
      label,
      value: "₹0",
      heightPct: 8,
      isHighlight: idx === defaultLabels.length - 1,
    }));
  }, [dashboardStats, dashboardDateFilter]);

  // Candidates Directory Table Filter & Pagination (fetched directly from MongoDB)
  const totalCandidatesCount = candidatesResult.total;
  const totalTablePages = candidatesResult.totalPages || 1;
  const safeTablePage = Math.min(dashboardTablePage, totalTablePages);
  const paginatedCandidates = candidatesResult.candidates;

  const promptSuspendUser = async (user: AdminUser) => {
    const toastId = toast.loading(`Updating status for ${user.name}...`);
    try {
      const updated = await suspendUserApi(user.id);
      setUsers((prev) => prev.map((u) => (u.id === user.id ? updated : u)));
      if (selectedUserDetail && selectedUserDetail.id === user.id) {
        setSelectedUserDetail(updated);
      }
      await refreshDashboardAll();
      toast.success(`Account status for ${user.name} is now ${updated.status}`, { id: toastId });
      addAuditLog(
        `${updated.status === "Suspended" ? "Suspended" : "Activated"} candidate account ${user.email}`,
        user.id,
        "User Action"
      );
    } catch (err: any) {
      console.error("Failed to suspend user:", err);
      toast.error(err?.response?.data?.message || err?.message || "Failed to update user status in database", {
        id: toastId,
      });
    }
  };

  const openKpiModal = async (type: KpiModalType, title: string, icon: string) => {
    setActiveKpiModal({ type, title, icon });
    setIsDrilldownLoading(true);
    setDrilldownUsers([]);
    try {
      const list = await fetchDashboardDrilldownApi(type, getDashboardFilterParams(), {
        throwOnError: true,
      });
      setDrilldownUsers(list);
    } catch (err) {
      console.error("Failed to fetch KPI drilldown list:", err);
      toast.error("Failed to fetch matching candidates from MongoDB.");
    } finally {
      setIsDrilldownLoading(false);
    }
  };

  // SVG Donut calculation
  const donutSize = 156;
  const donutCenter = donutSize / 2;
  const donutRadius = 56;
  const donutCircumference = 2 * Math.PI * donutRadius; // ~351.86
  const segments = useMemo(
    () =>
      planDistribution.plans.map((p, idx) => ({
        key: p.key,
        label: p.name,
        pct: p.pct,
        count: p.count,
        revenueFormatted: p.revenueFormatted || "₹0",
        color: getSegmentColor(p.key, idx),
      })),
    [planDistribution.plans]
  );

  const planNamesSummary = useMemo(() => {
    const labels = segments.map((s) => s.label).filter(Boolean);
    if (labels.length === 0) return "Basic, Plus, Pro & Elite";
    if (labels.length === 1) return labels[0];
    return `${labels.slice(0, -1).join(", ")} & ${labels[labels.length - 1]}`;
  }, [segments]);

  // Helper for Plan badge color
  const getPlanTextColor = (plan: string) => {
    const p = plan.trim().toLowerCase();
    if (p === "pro") return "#f472b6";
    if (p === "basic") return "#38bdf8";
    if (p === "plus") return "#818cf8";
    if (p === "elite") return "#c084fc";
    const matched = segments.find((s) => s.key === p);
    return matched ? matched.color : "#94a3b8";
  };

  const activeDonutSegment = selectedDonutTier
    ? segments.find((s) => s.key === selectedDonutTier) || null
    : null;
  const donutCenterAmount = activeDonutSegment
    ? activeDonutSegment.revenueFormatted
    : planDistribution.revenueFormatted;
  const donutCenterLabel = activeDonutSegment
    ? `${activeDonutSegment.label.toUpperCase()} REVENUE`
    : "PLAN REVENUE";

  let currentDonutOffset = 0;

  return (
    <div className="mx-auto flex min-h-full w-full max-w-7xl flex-col gap-5 bg-[#090919] p-4 text-[#f8fafc] sm:p-6 lg:p-8 2xl:max-w-screen-2xl">
      {/* Selected Candidate User Detail View Modal */}
      {selectedUserDetail && (
        <div
          className="fixed inset-0 z-[10000] overflow-y-auto bg-[rgba(10,10,26,0.9)] p-4 backdrop-blur-md sm:p-6"
        >
          <div style={{ maxWidth: 1000, margin: "0 auto" }}>
            <UserDetailView
              user={selectedUserDetail}
              onDeletionUpdated={refreshDeletionAndUsers}
              onBack={() => setSelectedUserDetail(null)}
              onSuspend={promptSuspendUser}
              onIssueRefund={async (usr, amt) => {
                try {
                  await issueUserRefundApi(usr.id, amt);
                  toast.success(`Refund of ${amt} issued to ${usr.name}`);
                  addAuditLog(`Issued refund of ${amt} to ${usr.name}`, usr.id, "User Action");
                  await refreshDashboardAll();
                } catch (err: any) {
                  toast.error(err?.message || `Failed to issue refund to ${usr.name}`);
                }
              }}
              onResetPassword={async (usr) => {
                try {
                  await resetUserPasswordApi(usr.id);
                  toast.success(`Password reset link emailed to ${usr.email}`);
                  addAuditLog(`Reset password for ${usr.name}`, usr.id, "User Action");
                } catch (err: any) {
                  toast.error(err?.message || `Failed to send reset link to ${usr.email}`);
                }
              }}
            />
          </div>
        </div>
      )}

      {/* KPI Drilldown Modal */}
      {activeKpiModal && (
        <KpiDrilldownModal
          key={`${activeKpiModal.type}-${dashboardDateFilter}-${customStartDate}-${customEndDate}-${userStatusFilter}`}
          type={activeKpiModal.type}
          title={activeKpiModal.title}
          icon={activeKpiModal.icon}
          filterLabel={`${dashboardDateFilter === "Custom"
            ? `${customStartDate} to ${customEndDate}`
            : dashboardDateFilter
            }${userStatusFilter !== "All" ? ` • ${userStatusFilter} Users` : ""}`}
          users={drilldownUsers}
          isLoading={isDrilldownLoading}
          onClose={() => setActiveKpiModal(null)}
          onManageUser={(u) => {
            setActiveKpiModal(null);
            setSelectedUserDetail(u);
          }}
        />
      )}

      {/* TOP HEADER & SINGLE-LINE FILTER TOOLBAR */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-3">
            <h1 className="whitespace-nowrap text-2xl font-extrabold tracking-tight text-white">
              Admin Module
            </h1>

          </div>
          <div>
            <AdminNotificationBell />

          </div>
        </div>

        {/* Single-line glass toolbar: Notification Bell + USERS + TIMEFRAME + Custom Date Range */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[rgba(16,16,38,0.85)] px-2.5 py-1.5 shadow-[0_4px_20px_rgba(0,0,0,0.2)] xl:flex-nowrap">
          <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">

            <div className="flex items-center gap-1 rounded-lg border border-white/[0.07] bg-white/[0.03] px-1.5 py-1">
              <span className="flex shrink-0 items-center gap-1 whitespace-nowrap px-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.05em] text-[#94a3b8]">
                <span aria-hidden="true">👤</span>
                <span>USERS:</span>
              </span>

              {([
                { value: "All", label: "All" },
                { value: "Active", label: "Active" },
                { value: "Suspended", label: "Suspended" },
                { value: "Deleted", label: "Deleted" },
              ] as const).map((option) => {
                const isActive = userStatusFilter === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setUserStatusFilter(option.value);
                      setDashboardTablePage(1);
                      setCardTableFilter("all");
                    }}
                    className="shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-xs transition-all"
                    style={{
                      fontWeight: isActive ? 700 : 500,
                      border: "none",
                      background: isActive
                        ? option.value === "Suspended"
                          ? "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)"
                          : option.value === "Deleted"
                            ? "linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)"
                            : option.value === "Active"
                              ? "linear-gradient(135deg, #10b981 0%, #059669 100%)"
                              : "linear-gradient(135deg, #ec4899 0%, #d946ef 100%)"
                        : "transparent",
                      color: isActive ? "#ffffff" : "#cbd5e1",
                      boxShadow: isActive
                        ? option.value === "Suspended"
                          ? "0 2px 10px rgba(239, 68, 68, 0.4)"
                          : option.value === "Deleted"
                            ? "0 2px 10px rgba(244, 63, 94, 0.4)"
                            : option.value === "Active"
                              ? "0 2px 10px rgba(16, 185, 129, 0.35)"
                              : "0 2px 10px rgba(217, 70, 239, 0.4)"
                        : "none",
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 xl:flex-nowrap">
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/[0.07] bg-white/[0.03] px-1.5 py-1 sm:flex-nowrap">
              <span className="flex shrink-0 items-center gap-1 whitespace-nowrap px-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.05em] text-[#94a3b8]">
                <span aria-hidden="true">📅</span>
                <span>TIMEFRAME:</span>
              </span>

              {([
                { value: "1 Week", label: "1W" },
                { value: "1 Month", label: "1M" },
                { value: "6 Months", label: "6M" },
                { value: "1 Year", label: "1Y" },
                { value: "All Time", label: "All" },
                { value: "Custom", label: "Custom" },
              ] as const).map((filter) => {
                const isActive = dashboardDateFilter === filter.value;
                return (
                  <button
                    key={filter.value}
                    type="button"
                    title={filter.value}
                    onClick={() => {
                      setDashboardDateFilter(filter.value);
                      setDashboardTablePage(1);
                      setCardTableFilter("all");
                    }}
                    className="shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-xs transition-all"
                    style={{
                      fontWeight: isActive ? 700 : 500,
                      border: "none",
                      background: isActive
                        ? "linear-gradient(135deg, #ec4899 0%, #d946ef 100%)"
                        : "transparent",
                      color: isActive ? "#ffffff" : "#cbd5e1",
                      boxShadow: isActive ? "0 2px 10px rgba(217, 70, 239, 0.4)" : "none",
                    }}
                  >
                    {filter.label}
                  </button>
                );
              })}
            </div>

            {dashboardDateFilter === "Custom" && (
              <div className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 py-1 sm:flex-nowrap">
                <label className="whitespace-nowrap text-[11px] font-medium text-slate-400">
                  From:
                </label>
                <DatePicker
                  value={customStartDate}
                  maxDate={customEndDate ? shiftDateString(customEndDate, -1) : undefined}
                  onChange={(val) => {
                    if (val && customEndDate && val >= customEndDate) {
                      toast.error("Start date must be earlier than end date.");
                      return;
                    }
                    setCustomStartDate(val);
                    setDashboardTablePage(1);
                  }}
                  aria-label="Custom start date"
                  style={{
                    padding: "3px 8px",
                    fontSize: 11,
                    background: "rgba(255,255,255,0.06)",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: 6,
                    color: "white",
                  }}
                />
                <label className="whitespace-nowrap text-[11px] font-medium text-slate-400">
                  To:
                </label>
                <DatePicker
                  value={customEndDate}
                  minDate={customStartDate ? shiftDateString(customStartDate, 1) : undefined}
                  onChange={(val) => {
                    if (val && customStartDate && val <= customStartDate) {
                      toast.error("End date must be later than start date.");
                      return;
                    }
                    setCustomEndDate(val);
                    setDashboardTablePage(1);
                  }}
                  align="end"
                  aria-label="Custom end date"
                  style={{
                    padding: "3px 8px",
                    fontSize: 11,
                    background: "rgba(255,255,255,0.06)",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: 6,
                    color: "white",
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {isLoading ? (
        <div
          style={{
            background: "rgba(16, 16, 38, 0.6)",
            border: "1px solid rgba(255, 255, 255, 0.07)",
            borderRadius: 14,
            padding: 32,
          }}
        >
          <SquareSpin size="lg" text="Loading admin dashboard data..." minHeight={260} />
        </div>
      ) : (
        <>
          {/* KPI STAT CARDS */}
          <div
            className={`grid grid-cols-1 gap-4 md:grid-cols-2 ${userStatusFilter === "All" ? "lg:grid-cols-5" : "lg:grid-cols-3"
              }`}
          >
            {/* Card 1: TOTAL USERS */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => openKpiModal("total", "Total Registered Candidates Directory", "📋")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openKpiModal("total", "Total Registered Candidates Directory", "📋");
                }
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "translateY(-2px)";
                e.currentTarget.style.borderColor = "rgba(0, 229, 163, 0.35)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "none";
                e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.07)";
              }}
              style={{
                position: "relative",
                background: "rgba(16, 16, 38, 0.85)",
                border: "1px solid rgba(255, 255, 255, 0.07)",
                borderRadius: 12,
                padding: "16px 20px",
                overflow: "hidden",
                boxShadow: "0 4px 20px rgba(0, 0, 0, 0.2)",
                cursor: "pointer",
                transition: "transform 0.15s ease, border-color 0.15s ease",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: 4,
                  background: "#00e5a3",
                }}
              />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span
                  style={{
                    fontFamily: "JetBrains Mono, monospace",
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#00e5a3",
                    letterSpacing: "0.05em",
                  }}
                >
                  TOTAL USERS
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openKpiModal("total", "Total Registered Candidates Directory", "📋");
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    background: "rgba(0, 229, 163, 0.1)",
                    // border: "1px solid rgba(0, 229, 163, 0.35)",
                    // color: "#00e5a3",
                    // padding: "3px 10px",
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                    transition: "all 0.2s ease",
                  }}
                >
                  {/* <span>👤</span>
              <span>VIEW LIST</span> */}
                </button>
              </div>
              <div
                style={{
                  fontSize: 34,
                  fontWeight: 800,
                  color: "#00e5a3",
                  marginTop: 10,
                  lineHeight: 1,
                }}
              >
                {totalUsersCount}
              </div>

            </div>

            {/* Card 2: ACTIVE PLAN MEMBERS */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => openKpiModal("active", "Active Plan Members Directory", "⚡")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openKpiModal("active", "Active Plan Members Directory", "⚡");
                }
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "translateY(-2px)";
                e.currentTarget.style.borderColor = "rgba(0, 194, 255, 0.35)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "none";
                e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.07)";
              }}
              style={{
                position: "relative",
                background: "rgba(16, 16, 38, 0.85)",
                border: "1px solid rgba(255, 255, 255, 0.07)",
                borderRadius: 12,
                padding: "16px 20px",
                overflow: "hidden",
                boxShadow: "0 4px 20px rgba(0, 0, 0, 0.2)",
                cursor: "pointer",
                transition: "transform 0.15s ease, border-color 0.15s ease",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: 4,
                  background: "#00c2ff",
                }}
              />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span
                  style={{
                    fontFamily: "JetBrains Mono, monospace",
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#00c2ff",
                    letterSpacing: "0.05em",
                  }}
                >
                  ACTIVE PLAN MEMBERS
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openKpiModal("active", "Active Plan Members Directory", "⚡");
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    background: "rgba(0, 194, 255, 0.1)",
                    // border: "1px solid rgba(0, 194, 255, 0.35)",
                    // color: "#00c2ff",
                    // padding: "3px 10px",
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                    transition: "all 0.2s ease",
                  }}
                >
                  {/* <span>⚡</span>
              <span>VIEW ACTIVE</span> */}
                </button>
              </div>
              <div
                style={{
                  fontSize: 34,
                  fontWeight: 800,
                  color: "#00c2ff",
                  marginTop: 10,
                  lineHeight: 1,
                }}
              >
                {activePlanMembersCount}
              </div>

            </div>

            {/* Card 3: NON-PLAN MEMBERS */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => openKpiModal("unsubscribed", "Non-Plan Members Directory", "⚠️")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openKpiModal("unsubscribed", "Non-Plan Members Directory", "⚠️");
                }
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "translateY(-2px)";
                e.currentTarget.style.borderColor = "rgba(255, 42, 122, 0.35)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "none";
                e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.07)";
              }}
              style={{
                position: "relative",
                background: "rgba(16, 16, 38, 0.85)",
                border: "1px solid rgba(255, 255, 255, 0.07)",
                borderRadius: 12,
                padding: "16px 20px",
                overflow: "hidden",
                boxShadow: "0 4px 20px rgba(0, 0, 0, 0.2)",
                cursor: "pointer",
                transition: "transform 0.15s ease, border-color 0.15s ease",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: 4,
                  background: "#ff2a7a",
                }}
              />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span
                  style={{
                    fontFamily: "JetBrains Mono, monospace",
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#ff2a7a",
                    letterSpacing: "0.05em",
                  }}
                >
                  NON-PLAN MEMBERS
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openKpiModal("unsubscribed", "Non-Plan Members Directory", "⚠️");
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    background: "rgba(255, 42, 122, 0.1)",
                    // border: "1px solid rgba(255, 42, 122, 0.35)",
                    // color: "#fbbf24",
                    // padding: "3px 10px",
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                    transition: "all 0.2s ease",
                  }}
                >
                  {/* <span>⚠️</span>
              <span>VIEW LIST</span> */}
                </button>
              </div>
              <div
                style={{
                  fontSize: 34,
                  fontWeight: 800,
                  color: "#ff2a7a",
                  marginTop: 10,
                  lineHeight: 1,
                }}
              >
                {nonPlanMembersCount}
              </div>

            </div>

            {/* Card 4: SUSPENDED USERS (shown only under All Users filter) */}
            {userStatusFilter === "All" && (
              <div
                role="button"
                tabIndex={0}
                onClick={() => openKpiModal("suspended", "Suspended Users Directory", "🚫")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openKpiModal("suspended", "Suspended Users Directory", "🚫");
                  }
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = "translateY(-2px)";
                  e.currentTarget.style.borderColor = "rgba(239, 68, 68, 0.35)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = "none";
                  e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.07)";
                }}
                style={{
                  position: "relative",
                  background: "rgba(16, 16, 38, 0.85)",
                  border: "1px solid rgba(255, 255, 255, 0.07)",
                  borderRadius: 12,
                  padding: "16px 20px",
                  overflow: "hidden",
                  boxShadow: "0 4px 20px rgba(0, 0, 0, 0.2)",
                  cursor: "pointer",
                  transition: "transform 0.15s ease, border-color 0.15s ease",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: 4,
                    background: "#ef4444",
                  }}
                />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span
                    style={{
                      fontFamily: "JetBrains Mono, monospace",
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#f87171",
                      letterSpacing: "0.05em",
                    }}
                  >
                    SUSPENDED USERS
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openKpiModal("suspended", "Suspended Users Directory", "🚫");
                    }}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      background: "rgba(239, 68, 68, 0.1)",
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: "pointer",
                      transition: "all 0.2s ease",
                    }}
                  >
                  </button>
                </div>
                <div
                  style={{
                    fontSize: 34,
                    fontWeight: 800,
                    color: "#f87171",
                    marginTop: 10,
                    lineHeight: 1,
                  }}
                >
                  {suspendedUsersCount}
                </div>

              </div>
            )}

            {/* Card 5: DELETED USERS (shown only under All Users filter) */}
            {userStatusFilter === "All" && (
              <div
                role="button"
                tabIndex={0}
                onClick={() => openKpiModal("deleted", "Deleted Users Directory", "🗑️")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openKpiModal("deleted", "Deleted Users Directory", "🗑️");
                  }
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = "translateY(-2px)";
                  e.currentTarget.style.borderColor = "rgba(244, 63, 94, 0.35)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = "none";
                  e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.07)";
                }}
                style={{
                  position: "relative",
                  background: "rgba(16, 16, 38, 0.85)",
                  border: "1px solid rgba(255, 255, 255, 0.07)",
                  borderRadius: 12,
                  padding: "16px 20px",
                  overflow: "hidden",
                  boxShadow: "0 4px 20px rgba(0, 0, 0, 0.2)",
                  cursor: "pointer",
                  transition: "transform 0.15s ease, border-color 0.15s ease",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: 4,
                    background: "#f43f5e",
                  }}
                />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span
                    style={{
                      fontFamily: "JetBrains Mono, monospace",
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#fb7185",
                      letterSpacing: "0.05em",
                    }}
                  >
                    DELETED USERS
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openKpiModal("deleted", "Deleted Users Directory", "🗑️");
                    }}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      background: "rgba(244, 63, 94, 0.1)",
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: "pointer",
                      transition: "all 0.2s ease",
                    }}
                  >
                  </button>
                </div>
                <div
                  style={{
                    fontSize: 34,
                    fontWeight: 800,
                    color: "#fb7185",
                    marginTop: 10,
                    lineHeight: 1,
                  }}
                >
                  {deletedUsersCount}
                </div>
              </div>
            )}
          </div>

          {/* MIDDLE SECTION: CHARTS ROW (Revenue Growth & Plan Distribution) */}
          <div
            className="mt-1 grid grid-cols-1 gap-4 lg:grid-cols-[1.1fr_1.05fr]"
          >
            {/* Left Chart: Revenue Growth (₹) */}
            <div
              className="flex min-w-0 flex-col justify-between rounded-xl border border-white/[0.07] bg-[rgba(16,16,38,0.85)] p-4 shadow-[0_4px_20px_rgba(0,0,0,0.2)] sm:px-5 sm:py-4"
            >
              {/* Header */}
              <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span>📈</span>
                    <span style={{ fontSize: 15, fontWeight: 700, color: "white" }}>Revenue Growth (₹)</span>
                  </div>

                </div>
                <div
                  style={{
                    background: "rgba(236, 72, 153, 0.12)",
                    border: "1px solid rgba(236, 72, 153, 0.35)",
                    color: "#f472b6",
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "3px 12px",
                    borderRadius: 9999,
                  }}
                >
                  {dashboardStats?.yoyGrowth || "+0.0% Growth"}
                </div>
              </div>

              {/* Bar Chart Area */}
              <div
                className="flex h-[180px] items-end justify-between gap-1.5 overflow-x-auto px-1 sm:gap-3 sm:px-3.5"
              >
                {revenueChartData.map((bar, idx) => (
                  <div
                    key={idx}
                    style={{
                      flex: 1,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      height: "100%",
                      justifyContent: "flex-end",
                    }}
                  >
                    {/* Revenue text above bar */}
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: "#cbd5e1",
                        marginBottom: 5,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {bar.value}
                    </span>

                    {/* The Bar */}
                    <div
                      style={{
                        width: "100%",
                        maxWidth: 48,
                        height: `${bar.heightPct}%`,
                        borderRadius: "8px 8px 0 0",
                        background: bar.isHighlight
                          ? "linear-gradient(180deg, #ec4899 0%, #a855f7 100%)"
                          : "#1e1e3b",
                        boxShadow: bar.isHighlight ? "0 0 20px rgba(236, 72, 153, 0.45)" : "none",
                        transition: "all 0.3s ease",
                      }}
                    />

                    {/* Month label below bar */}
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: bar.isHighlight ? 700 : 500,
                        color: bar.isHighlight ? "#ffffff" : "#94a3b8",
                        marginTop: 6,
                      }}
                    >
                      {bar.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Chart: Subscription Plan Distribution */}
            <div
              className="flex min-w-0 flex-col justify-between gap-2.5 rounded-xl border border-white/[0.07] bg-[rgba(16,16,38,0.85)] p-4 shadow-[0_4px_20px_rgba(0,0,0,0.2)] sm:px-5 sm:py-4"
            >
              {/* Header */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span>📊</span>
                    <span style={{ fontSize: 15, fontWeight: 700, color: "white" }}>
                      Subscription Plan Distribution
                    </span>
                  </div>

                </div>
                <div
                  style={{
                    background: "rgba(236, 72, 153, 0.1)",
                    border: "1px solid rgba(236, 72, 153, 0.35)",
                    color: "#f472b6",
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "3px 11px",
                    borderRadius: 9999,
                    whiteSpace: "nowrap",
                  }}
                >
                  {planDistribution.totalWithPlan} USERS
                </div>
              </div>

              {/* SVG Donut Chart */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  minHeight: 156,
                  padding: "0",
                  position: "relative",
                }}
              >
                <svg width={donutSize} height={donutSize} viewBox={`0 0 ${donutSize} ${donutSize}`}>
                  <circle
                    cx={donutCenter}
                    cy={donutCenter}
                    r={donutRadius}
                    fill="transparent"
                    stroke="rgba(255, 255, 255, 0.07)"
                    strokeWidth="18"
                  />
                  {segments.map((seg) => {
                    const dash = (seg.pct / 100) * donutCircumference;
                    const offset = -currentDonutOffset;
                    currentDonutOffset += dash;
                    const isSelected = selectedDonutTier === seg.key;
                    const isDimmed = selectedDonutTier !== null && !isSelected;

                    return (
                      <circle
                        key={seg.key}
                        cx={donutCenter}
                        cy={donutCenter}
                        r={donutRadius}
                        fill="transparent"
                        stroke={seg.color}
                        strokeWidth={isSelected ? "21" : "18"}
                        strokeDasharray={`${dash} ${Math.max(0, donutCircumference - dash)}`}
                        strokeDashoffset={offset}
                        transform={`rotate(-90 ${donutCenter} ${donutCenter})`}
                        onClick={() =>
                          setSelectedDonutTier((prev) => (prev === seg.key ? null : seg.key))
                        }
                        style={{
                          cursor: seg.pct > 0 ? "pointer" : "default",
                          opacity: isDimmed ? 0.35 : 1,
                          transition: "all 0.25s ease",
                        }}
                      />
                    );
                  })}
                </svg>

                {/* Donut Center Text */}
                <div
                  style={{
                    position: "absolute",
                    maxWidth: 90,
                    padding: "2px 4px",
                    textAlign: "center",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    pointerEvents: "none",
                  }}
                >
                  <span
                    style={{
                      fontSize: donutCenterAmount.length > 8 ? 15 : 17,
                      fontWeight: 800,
                      color: "#ffffff",
                      letterSpacing: "-0.01em",
                      lineHeight: 1.15,
                      wordBreak: "break-word",
                    }}
                  >
                    {donutCenterAmount}
                  </span>
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      color: activeDonutSegment ? activeDonutSegment.color : "#94a3b8",
                      letterSpacing: "0.06em",
                      marginTop: 3,
                      lineHeight: 1.2,
                    }}
                  >
                    {donutCenterLabel}
                  </span>
                  {activeDonutSegment && (
                    <span style={{ fontSize: 9, color: "#cbd5e1", marginTop: 2 }}>
                      {activeDonutSegment.pct}% ({activeDonutSegment.count})
                    </span>
                  )}
                </div>
              </div>

              {/* Donut Amount Selection Grid (2x2 Grid with clear spacing & click targets) */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {segments.map((seg) => {
                  const isSelected = selectedDonutTier === seg.key;
                  return (
                    <button
                      key={seg.key}
                      type="button"
                      onClick={() =>
                        setSelectedDonutTier((prev) => (prev === seg.key ? null : seg.key))
                      }
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        minHeight: 38,
                        padding: "6px 10px",
                        borderRadius: 8,
                        background: isSelected
                          ? "rgba(255, 255, 255, 0.09)"
                          : "rgba(255, 255, 255, 0.03)",
                        border: isSelected
                          ? `1px solid ${seg.color}`
                          : "1px solid rgba(255, 255, 255, 0.08)",
                        boxShadow: isSelected ? `0 0 14px ${seg.color}30` : "none",
                        cursor: "pointer",
                        textAlign: "left",
                        transition: "all 0.18s ease",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                        <span
                          style={{
                            width: 9,
                            height: 9,
                            borderRadius: "50%",
                            background: seg.color,
                            flexShrink: 0,
                          }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: "#e2e8f0", lineHeight: 1.2 }}>
                            {seg.label}
                          </div>
                          <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>
                            {seg.pct}% ({seg.count})
                          </div>
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: isSelected ? seg.color : "#ffffff",
                          whiteSpace: "nowrap",
                          flexShrink: 0,
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {seg.revenueFormatted}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* SUMMARY STRIP ROW */}
          <div
            className="mt-1.5 flex flex-col gap-2 px-3.5 py-2.5 text-[13px] font-semibold text-slate-400 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
          >
            <div>
              Filtered Candidates: <span style={{ color: "white", fontWeight: 700 }}>{totalCandidatesCount}</span>
            </div>
            <div>
              Active Subscribers: <span style={{ color: "#00c2ff", fontWeight: 700 }}>{activePlanMembersCount}</span>
            </div>
            <div>
              User Filter: <span style={{ color: userStatusFilter === "Suspended" ? "#f87171" : userStatusFilter === "Deleted" ? "#fb7185" : userStatusFilter === "Active" ? "#10b981" : "#cbd5e1", fontWeight: 700 }}>{userStatusFilter === "All" ? "All Users" : `${userStatusFilter} Users`}</span>
            </div>
            <div>
              Timeframe: <span style={{ color: "#ec4899", fontWeight: 700 }}>{dashboardDateFilter}</span>
            </div>
          </div>

          {/* CANDIDATES DIRECTORY (ALL TIME) TABLE SECTION */}
          <div
            style={{
              background: "rgba(16, 16, 38, 0.85)",
              border: "1px solid rgba(255, 255, 255, 0.07)",
              borderRadius: 12,
              padding: "20px 24px",
              boxShadow: "0 4px 20px rgba(0, 0, 0, 0.2)",
            }}
          >
            {/* Section Header */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span>👥</span>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: "white" }}>
                  Candidates Directory ({dashboardDateFilter}{userStatusFilter !== "All" ? ` • ${userStatusFilter} Users` : ""})
                </h2>
              </div>
              <p style={{ margin: "4px 0 0", fontSize: 12, color: "#ec4899" }}>
                {/* Live candidate breakdown filtered by {dashboardDateFilter} */}
                {cardTableFilter !== "all" && (
                  <span style={{ marginLeft: 8, color: "#94a3b8" }}>
                    (showing {cardTableFilter === "active" ? "active plan members" : "non-plan members"}) &bull;{" "}
                    <button
                      onClick={() => setCardTableFilter("all")}
                      style={{
                        background: "none",
                        border: "none",
                        color: "#38bdf8",
                        cursor: "pointer",
                        textDecoration: "underline",
                        fontSize: 12,
                      }}
                    >
                      Clear filter
                    </button>
                  </span>
                )}
              </p>
            </div>

            {/* Candidate Table */}
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, textAlign: "left" }}>
                <thead>
                  <tr
                    style={{
                      borderBottom: "1px solid rgba(255,255,255,0.08)",
                      color: "#64748b",
                      fontFamily: "JetBrains Mono, monospace",
                      fontSize: 11,
                      letterSpacing: "0.05em",
                    }}
                  >
                    <th style={{ padding: "12px 14px", fontWeight: 700 }}>CANDIDATE</th>
                    <th style={{ padding: "12px 14px", fontWeight: 700 }}>ACTIVE PLAN</th>
                    <th style={{ padding: "12px 14px", fontWeight: 700 }}>PLAN EXPIRY</th>
                    <th style={{ padding: "12px 14px", fontWeight: 700 }}>STATUS</th>
                    <th style={{ padding: "12px 14px", fontWeight: 700 }}>JOINED DATE</th>
                    <th style={{ padding: "12px 14px", fontWeight: 700 }}>TOTAL SPENT</th>
                    <th style={{ padding: "12px 14px", fontWeight: 700, textAlign: "right" }}>ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  {isTableLoading ? (
                    <tr>
                      <td colSpan={7} style={{ padding: "32px 14px", textAlign: "center" }}>
                        <SquareSpin size="md" text="Refreshing candidates from MongoDB..." minHeight={140} />
                      </td>
                    </tr>
                  ) : paginatedCandidates.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ padding: "40px 14px", textAlign: "center" }}>
                        <EmptyState
                          icon="👥"
                          title="No candidates found"
                          description="No registered candidates found for the selected filters."
                        />
                      </td>
                    </tr>
                  ) : (
                    paginatedCandidates.map((u) => (
                      <tr
                        key={u.id}
                        style={{
                          borderBottom: "1px solid rgba(255,255,255,0.04)",
                          transition: "background 0.15s ease",
                        }}
                      >
                        {/* Candidate Name & Email */}
                        <td style={{ padding: "14px" }}>
                          <div style={{ fontWeight: 700, color: "white", fontSize: 13 }}>{u.name}</div>
                          <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>{u.email}</div>
                        </td>

                        {/* Active Plan */}
                        <td style={{ padding: "14px" }}>
                          <span style={{ color: getPlanTextColor(u.plan), fontWeight: 700, fontSize: 13 }}>
                            {u.plan}
                          </span>
                        </td>

                        {/* Plan Expiry */}
                        <td style={{ padding: "14px", color: "#fbbf24", fontSize: 12 }}>
                          {u.planExpiry || "N/A"}
                        </td>

                        {/* Status */}
                        <td style={{ padding: "14px" }}>
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              padding: "3px 10px",
                              borderRadius: 9999,
                              fontSize: 11,
                              fontWeight: 700,
                              background:
                                u.status === "Active"
                                  ? "rgba(16, 185, 129, 0.12)"
                                  : u.status === "Suspended" || u.status === "Deleted"
                                    ? "rgba(239, 68, 68, 0.12)"
                                    : "rgba(234, 179, 8, 0.12)",
                              color:
                                u.status === "Active"
                                  ? "#10b981"
                                  : u.status === "Suspended" || u.status === "Deleted"
                                    ? "#f87171"
                                    : "#fbbf24",
                              border: `1px solid ${u.status === "Active"
                                ? "rgba(16, 185, 129, 0.3)"
                                : u.status === "Suspended" || u.status === "Deleted"
                                  ? "rgba(239, 68, 68, 0.3)"
                                  : "rgba(234, 179, 8, 0.3)"
                                }`,
                            }}
                          >
                            <span>●</span>
                            <span>{u.status}</span>
                          </span>
                        </td>

                        {/* Joined Date */}
                        <td style={{ padding: "14px", color: "#94a3b8", fontSize: 12 }}>
                          {u.joined}
                        </td>

                        {/* Total Spent */}
                        <td style={{ padding: "14px", color: "white", fontWeight: 700, fontSize: 13 }}>
                          {u.spent}
                        </td>

                        {/* Action Manage Button */}
                        <td style={{ padding: "14px", textAlign: "right" }}>
                          <button
                            onClick={() => setSelectedUserDetail(u)}
                            style={{
                              background: "rgba(255, 255, 255, 0.03)",
                              border: "1px solid rgba(236, 72, 153, 0.35)",
                              color: "#f472b6",
                              padding: "5px 16px",
                              borderRadius: 6,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: "pointer",
                              transition: "all 0.2s ease",
                            }}
                          >
                            Manage
                          </button>
                        </td>
                      </tr>
                    )))}
                </tbody>
              </table>
            </div>

            {/* Table Pagination Footer */}
            <div
              className="mt-[18px] flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3"
            >
              <span style={{ fontSize: 12, color: "#64748b" }}>
                Showing Page {totalCandidatesCount === 0 ? 0 : safeTablePage} of {totalCandidatesCount === 0 ? 1 : totalTablePages} ({totalCandidatesCount} candidates)
              </span>

              <div style={{ display: "flex", gap: 8 }}>
                <button
                  disabled={safeTablePage <= 1}
                  onClick={() => setDashboardTablePage((p) => Math.max(1, p - 1))}
                  style={{
                    padding: "6px 16px",
                    fontSize: 12,
                    background: "rgba(255, 255, 255, 0.03)",
                    border: "1px solid rgba(255, 255, 255, 0.06)",
                    borderRadius: 6,
                    color: safeTablePage <= 1 ? "#475569" : "white",
                    cursor: safeTablePage <= 1 ? "not-allowed" : "pointer",
                    opacity: safeTablePage <= 1 ? 0.5 : 1,
                  }}
                >
                  Previous
                </button>
                <button
                  disabled={safeTablePage >= totalTablePages}
                  onClick={() => setDashboardTablePage((p) => Math.min(totalTablePages, p + 1))}
                  style={{
                    padding: "6px 16px",
                    fontSize: 12,
                    fontWeight: 600,
                    background: "rgba(255, 255, 255, 0.08)",
                    border: "1px solid rgba(255, 255, 255, 0.15)",
                    borderRadius: 6,
                    color: "white",
                    cursor: safeTablePage >= totalTablePages ? "not-allowed" : "pointer",
                    opacity: safeTablePage >= totalTablePages ? 0.5 : 1,
                  }}
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Screen fallback if rendered standalone for other screens */}
      {activeAdminScreen === "admin-users" && (
        <UserDirectory
          users={users}
          onSuspendUser={promptSuspendUser}
          onIssueRefund={async (usr, amt) => {
            try {
              await issueUserRefundApi(usr.id, amt);
              toast.success(`Refund of ${amt} issued to ${usr.name}`);
            } catch (err: any) {
              toast.error(err?.message || "Failed to issue refund");
            }
          }}
          onResetPassword={async (usr) => {
            try {
              await resetUserPasswordApi(usr.id);
              toast.success(`Password reset link emailed to ${usr.email}`);
            } catch (err: any) {
              toast.error(err?.message || "Failed to send reset link");
            }
          }}
        />
      )}
    </div>
  );
}
