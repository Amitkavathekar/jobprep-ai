"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { AdminUser, Coupon } from "@/types";
import { PlanData } from "./PlanModal";
import EmptyState from "./EmptyState";
import UserDetailView from "./UserDetailView";
import { FilterDropdown } from "@/components/common";
import type { KpiModalType } from "./KpiDrilldownModal";

const KpiDrilldownModal = dynamic(
  () => import("./KpiDrilldownModal"),
  { ssr: false }
);

type KpiUserFilter = "All" | "Active" | "Suspended" | "Deleted";

interface AdminMembershipScreenProps {
  plans: PlanData[];
  coupons?: Coupon[];
  users?: AdminUser[];
  onAddPlan: () => void;
  onEditPlan: (plan: PlanData) => void;
  onToggleStatus?: (plan: PlanData) => void;
  onDeletePlan?: (plan: PlanData) => void;
  onSuspendUser?: (user: AdminUser) => void;
  onIssueRefund?: (user: AdminUser, amount: string) => void;
  onResetPassword?: (user: AdminUser) => void;
}

const DASHBOARD_PLAN_COLORS = [
  "#00c2ff", // Dashboard Card 2 cyan
  "#ff2a7a", // Dashboard Card 3 pink
  "#f87171", // Dashboard Card 4 coral/red
  "#a855f7", // purple
  "#f59e0b", // amber
  "#38bdf8", // sky
];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(255, 255, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getPlanKey(plan: PlanData, fallbackIdx?: number): string {
  return plan.id || plan.name || String(fallbackIdx ?? 0);
}

function doesUserMatchPlan(user: AdminUser, plan: PlanData): boolean {
  const userPlanNorm = (user.plan || "None").trim().toLowerCase();
  if (!userPlanNorm || userPlanNorm === "none" || userPlanNorm === "free") return false;
  const planNameNorm = plan.name.trim().toLowerCase();
  const durationNorm = (plan.duration || "").trim().toLowerCase();
  const monthsLabel =
    plan.months === 12
      ? "1 year"
      : plan.months === 1
        ? "1 month"
        : plan.months
          ? `${plan.months} months`
          : "";
  const combinedWithDuration = durationNorm ? `${planNameNorm} (${durationNorm})` : "";
  const combinedWithMonths = monthsLabel ? `${planNameNorm} (${monthsLabel})` : "";

  return (
    userPlanNorm === planNameNorm ||
    (durationNorm !== "" && userPlanNorm === durationNorm) ||
    (monthsLabel !== "" && userPlanNorm === monthsLabel) ||
    (combinedWithDuration !== "" && userPlanNorm === combinedWithDuration) ||
    (combinedWithMonths !== "" && userPlanNorm === combinedWithMonths)
  );
}

function filterUsersByKpiStatus(
  list: AdminUser[],
  filter: KpiUserFilter
): AdminUser[] {
  if (filter === "Active") {
    return list.filter((u) => u.status === "Active");
  }
  if (filter === "Suspended") {
    return list.filter((u) => u.status === "Suspended");
  }
  if (filter === "Deleted") {
    return list.filter((u) => u.status === "Deleted");
  }
  return list;
}

export default function AdminMembershipScreen({
  plans,
  users = [],
  onAddPlan,
  onEditPlan,
  onSuspendUser = () => { },
  onIssueRefund = () => { },
  onResetPassword = () => { },
}: AdminMembershipScreenProps) {
  const sortedPlans = useMemo(() => {
    return [...(plans || [])].sort((a, b) => (a.months || 0) - (b.months || 0));
  }, [plans]);

  // Global Top User Status Filter
  const [userStatusFilter, setUserStatusFilter] = useState<KpiUserFilter>("All");

  // Plans Table Filter & Pagination States
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;

  // Drilldown & User Detail States
  const [drilldownConfig, setDrilldownConfig] = useState<{
    title: string;
    icon: string;
    filterLabel: string;
    type: KpiModalType;
    planKey: string | "TOTAL";
    userFilter: KpiUserFilter;
  } | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const selectedUserDetail = useMemo(() => {
    if (!selectedUserId) return null;
    return users.find((u) => u.id === selectedUserId) ?? null;
  }, [selectedUserId, users]);

  // All users who hold a membership plan (not "None")
  const allPlanUsers = useMemo(() => {
    return users.filter((u) => {
      const p = (u.plan || "None").trim().toLowerCase();
      return p !== "" && p !== "none" && p !== "free";
    });
  }, [users]);

  // Fallback total count when users array hasn't loaded or is empty
  const fallbackTotalSubscribers = useMemo(
    () => sortedPlans.reduce((sum, p) => sum + (p.subscribersCount || 0), 0),
    [sortedPlans]
  );

  const totalCardDisplayCount = useMemo(() => {
    if (users.length === 0 && userStatusFilter === "All") {
      return fallbackTotalSubscribers;
    }
    return filterUsersByKpiStatus(allPlanUsers, userStatusFilter).length;
  }, [
    users.length,
    fallbackTotalSubscribers,
    allPlanUsers,
    userStatusFilter,
  ]);

  // Compute per-plan user counts
  const planMetricsByKey = useMemo(() => {
    const map = new Map<
      string,
      {
        all: AdminUser[];
        activeCount: number;
        suspendedCount: number;
        deletedCount: number;
        totalCount: number;
      }
    >();

    sortedPlans.forEach((plan, idx) => {
      const key = getPlanKey(plan, idx);
      const matched = allPlanUsers.filter((u) => doesUserMatchPlan(u, plan));
      const deletedCount = matched.filter((u) => u.status === "Deleted").length;
      const activeCount =
        users.length > 0
          ? matched.filter((u) => u.status === "Active").length
          : plan.subscribersCount || 0;
      const suspendedCount = matched.filter((u) => u.status === "Suspended").length;
      const totalCount =
        users.length > 0 ? matched.length : plan.subscribersCount || 0;

      map.set(key, {
        all: matched,
        activeCount,
        suspendedCount,
        deletedCount,
        totalCount,
      });
    });

    return map;
  }, [sortedPlans, allPlanUsers, users.length]);

  // Users for active KPI Drilldown Modal
  const drilldownUsers = useMemo(() => {
    if (!drilldownConfig) return [];
    if (drilldownConfig.planKey === "TOTAL") {
      return filterUsersByKpiStatus(allPlanUsers, drilldownConfig.userFilter);
    }
    const targetPlan = sortedPlans.find(
      (p, idx) => getPlanKey(p, idx) === drilldownConfig.planKey
    );
    const matched = targetPlan
      ? allPlanUsers.filter((u) => doesUserMatchPlan(u, targetPlan))
      : [];
    return filterUsersByKpiStatus(matched, drilldownConfig.userFilter);
  }, [drilldownConfig, allPlanUsers, sortedPlans]);

  // Filtered plans for the table below
  const filteredPlans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedPlans.filter((plan) => {
      if (statusFilter !== "All" && plan.status !== statusFilter) {
        return false;
      }

      if (q) {
        const matchesName = plan.name.toLowerCase().includes(q);
        const matchesDuration = (plan.duration || "").toLowerCase().includes(q);
        const matchesStatus = plan.status.toLowerCase().includes(q);
        if (!matchesName && !matchesDuration && !matchesStatus) {
          return false;
        }
      }

      return true;
    });
  }, [sortedPlans, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredPlans.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedPlans = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredPlans.slice(start, start + pageSize);
  }, [filteredPlans, safePage]);

  const resetTableFilters = () => {
    setSearchQuery("");
    setStatusFilter("All");
    setCurrentPage(1);
  };

  const openTotalDrilldown = (filter: KpiUserFilter) => {
    const type: KpiModalType =
      filter === "Active"
        ? "active"
        : filter === "Suspended"
          ? "suspended"
          : filter === "Deleted"
            ? "deleted"
            : "total";
    setDrilldownConfig({
      title:
        filter === "All"
          ? "Total Plan Users Directory"
          : `${filter} Plan Users Directory`,
      icon: filter === "Deleted" ? "🗑️" : filter === "Suspended" ? "🚫" : filter === "Active" ? "⚡" : "👥",
      filterLabel: `All Plans • ${filter === "All" ? "All Statuses" : `${filter} Users`}`,
      type,
      planKey: "TOTAL",
      userFilter: filter,
    });
  };

  const openPlanDrilldown = (
    plan: PlanData,
    planKey: string,
    filter: KpiUserFilter
  ) => {
    const type: KpiModalType =
      filter === "Active"
        ? "active"
        : filter === "Suspended"
          ? "suspended"
          : filter === "Deleted"
            ? "deleted"
            : "total";
    setDrilldownConfig({
      title: `${plan.duration || plan.name} (${plan.name}) Users`,
      icon: filter === "Deleted" ? "🗑️" : filter === "Suspended" ? "🚫" : filter === "Active" ? "⚡" : "💳",
      filterLabel: `${plan.name} (${plan.duration}) • ${filter === "All" ? "All Users" : `${filter} Users`
        }`,
      type,
      planKey,
      userFilter: filter,
    });
  };

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    statusFilter !== "All";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      {/* User Detail View Overlay when managing a user from KPI drilldown */}
      {selectedUserDetail && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(5, 5, 16, 0.92)",
            backdropFilter: "blur(8px)",
            zIndex: 9998,
            overflowY: "auto",
            padding: 24,
          }}
        >
          <div style={{ maxWidth: 1000, margin: "0 auto" }}>
            <UserDetailView
              user={selectedUserDetail}
              onBack={() => setSelectedUserId(null)}
              onSuspend={onSuspendUser}
              onIssueRefund={onIssueRefund}
              onResetPassword={onResetPassword}
            />
          </div>
        </div>
      )}

      {/* KPI Drilldown Modal */}
      {drilldownConfig && (
        <KpiDrilldownModal
          key={`${drilldownConfig.planKey}-${drilldownConfig.userFilter}`}
          type={drilldownConfig.type}
          title={drilldownConfig.title}
          icon={drilldownConfig.icon}
          filterLabel={drilldownConfig.filterLabel}
          users={drilldownUsers}
          onClose={() => setDrilldownConfig(null)}
          onManageUser={(u) => {
            setDrilldownConfig(null);
            setSelectedUserId(u.id);
          }}
        />
      )}

      {/* TOP HEADER & USERS FILTER CAPSULE (Matches Admin Dashboard) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1
            style={{
              margin: 0,
              fontSize: 22,
              fontWeight: 800,
              color: "#ffffff",
              letterSpacing: "-0.01em",
            }}
          >
            Membership Plans
          </h1>

        </div>

        {/* USERS Filter Capsule (All Users | Active Users | Suspended Users | Deleted Users) */}
        <div className="flex w-full flex-wrap items-center justify-end gap-1 rounded-[10px] border border-white/[0.08] bg-white/[0.04] px-1.5 py-1 sm:w-auto sm:flex-nowrap">
          <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap px-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.05em] text-[#94a3b8]">
            <span>👤</span>
            <span>USERS:</span>
          </div>

          {(
            [
              { value: "All", label: "All Users" },
              { value: "Active", label: "Active Users" },
              { value: "Suspended", label: "Suspended Users" },
              { value: "Deleted", label: "Deleted Users" },
            ] as const
          ).map((option) => {
            const isActive = userStatusFilter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => {
                  setUserStatusFilter(option.value);
                  setCurrentPage(1);
                }}
                className="shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs transition-all"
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
                  cursor: "pointer",
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TOP KPI CARDS (Dashboard KPI card design & basic colors) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {/* Card 1: TOTAL PLAN USERS */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => openTotalDrilldown(userStatusFilter)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openTotalDrilldown(userStatusFilter);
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
              TOTAL PLAN USERS
            </span>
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
            {totalCardDisplayCount}
          </div>
        </div>

        {/* Cards 2..N: Per-Plan KPI Cards (Basic • 1 Month, Plus • 3 Months, ...) */}
        {sortedPlans.map((plan, idx) => {
          const planKey = getPlanKey(plan, idx);
          const color = DASHBOARD_PLAN_COLORS[idx % DASHBOARD_PLAN_COLORS.length];
          const metrics = planMetricsByKey.get(planKey) || {
            all: [],
            activeCount: plan.subscribersCount || 0,
            suspendedCount: 0,
            deletedCount: 0,
            totalCount: plan.subscribersCount || 0,
          };

          const displayCount =
            userStatusFilter === "Active"
              ? metrics.activeCount
              : userStatusFilter === "Suspended"
                ? metrics.suspendedCount
                : userStatusFilter === "Deleted"
                  ? metrics.deletedCount
                  : metrics.totalCount;

          const hasDurationInName =
            Boolean(plan.duration) &&
            plan.name.toLowerCase().includes(plan.duration.toLowerCase());
          const headerLabel =
            plan.duration && !hasDurationInName
              ? `${plan.name.toUpperCase()} • ${plan.duration.toUpperCase()}`
              : plan.name.toUpperCase();

          return (
            <div
              key={planKey}
              role="button"
              tabIndex={0}
              onClick={() => openPlanDrilldown(plan, planKey, userStatusFilter)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openPlanDrilldown(plan, planKey, userStatusFilter);
                }
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "translateY(-2px)";
                e.currentTarget.style.borderColor = hexToRgba(color, 0.35);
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
                  background: color,
                }}
              />

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span
                  style={{
                    fontFamily: "JetBrains Mono, monospace",
                    fontSize: 11,
                    fontWeight: 700,
                    color,
                    letterSpacing: "0.05em",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                  title={`${plan.name}${plan.duration ? ` (${plan.duration})` : ""}`}
                >
                  {headerLabel}
                </span>
              </div>

              <div
                style={{
                  fontSize: 34,
                  fontWeight: 800,
                  color,
                  marginTop: 10,
                  lineHeight: 1,
                }}
              >
                {displayCount}
              </div>
            </div>
          );
        })}
      </div>

      {/* MEMBERSHIP PLANS DIRECTORY TABLE (Dashboard / User Directory Table Style) */}
      <div
        style={{
          background: "rgba(16, 16, 38, 0.85)",
          border: "1px solid rgba(255, 255, 255, 0.07)",
          borderRadius: 12,
          padding: "20px 24px",
          boxShadow: "0 4px 20px rgba(0, 0, 0, 0.2)",
        }}
      >
        {/* Table Section Header */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span>💳</span>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: "white" }}>
                Membership &amp; Subscription Plans
              </h2>
            </div>

          </div>

          <button
            type="button"
            className="btn-primary"
            onClick={onAddPlan}
            style={{
              fontSize: 12,
              padding: "8px 16px",
              borderRadius: 8,
              background: "linear-gradient(135deg, #ec4899, #7c3aed)",
              cursor: "pointer",
            }}
          >
            + Add New Plan
          </button>
        </div>

        {/* Search & Status Filter Controls Bar */}
        <div
          style={{
            display: "flex",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 16,
            background: "rgba(255, 255, 255, 0.03)",
            padding: 12,
            borderRadius: 10,
            alignItems: "center",
          }}
        >
          <input
            type="text"
            placeholder="Search plans..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            className="glass-input"
            style={{
              width: 210,
              maxWidth: "100%",
              flexShrink: 0,
              padding: "7px 12px",
              fontSize: 12,
              background: "rgba(255, 255, 255, 0.05)",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              borderRadius: 8,
              color: "white",
            }}
          />

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <label
              style={{
                fontSize: 11,
                color: "#94a3b8",
                textTransform: "uppercase",
                fontWeight: 600,
              }}
            >
              Status:
            </label>
            <FilterDropdown
              aria-label="Filter plans by status"
              value={statusFilter}
              onChange={(nextVal) => {
                setStatusFilter(nextVal);
                setCurrentPage(1);
              }}
              options={[
                { label: "All Statuses", value: "All" },
                { label: "Active", value: "Active" },
                { label: "Draft", value: "Draft" },
                { label: "Archived", value: "Archived" },
              ]}
              triggerStyle={{
                background: "rgba(255, 255, 255, 0.06)",
                border: "1px solid rgba(255, 255, 255, 0.12)",
                color: "white",
                padding: "6px 10px",
                borderRadius: 6,
                fontSize: 12,
              }}
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetTableFilters}
              style={{
                fontSize: 11,
                background: "none",
                border: "none",
                color: "#ec4899",
                cursor: "pointer",
                textDecoration: "underline",
                fontWeight: 600,
              }}
            >
              Reset Filters
            </button>
          )}
        </div>

        {/* Plans Table */}
        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: 13,
              textAlign: "left",
            }}
          >
            <thead>
              <tr
                style={{
                  borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                  color: "#64748b",
                  fontFamily: "JetBrains Mono, monospace",
                  fontSize: 11,
                  letterSpacing: "0.05em",
                }}
              >
                <th style={{ padding: "12px 14px", fontWeight: 700 }}>PLAN NAME</th>
                <th style={{ padding: "12px 14px", fontWeight: 700 }}>DURATION</th>
                <th style={{ padding: "12px 14px", fontWeight: 700 }}>STATUS</th>
                <th style={{ padding: "12px 14px", fontWeight: 700 }}>AMOUNT</th>
                <th style={{ padding: "12px 14px", fontWeight: 700, textAlign: "right" }}>
                  VIEW
                </th>
              </tr>
            </thead>
            <tbody>
              {paginatedPlans.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: "36px 14px", textAlign: "center" }}>
                    <EmptyState
                      icon="💳"
                      title="No Plans Found"
                      description="No membership plans match your current search or filter criteria."
                      actionLabel={hasActiveFilters ? "Reset Filters" : undefined}
                      onAction={hasActiveFilters ? resetTableFilters : undefined}
                    />
                  </td>
                </tr>
              ) : (
                paginatedPlans.map((plan, idx) => {
                  const key = getPlanKey(plan, idx);
                  const isActiveStatus = plan.status === "Active";
                  const isArchivedStatus = plan.status === "Archived";

                  return (
                    <tr
                      key={key}
                      style={{
                        borderBottom: "1px solid rgba(255, 255, 255, 0.04)",
                        transition: "background 0.15s ease",
                      }}
                    >
                      {/* Plan Name */}
                      <td style={{ padding: "14px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontWeight: 700, color: "white", fontSize: 13 }}>
                            {plan.name}
                          </span>
                          {plan.popular && (
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: "1px 7px",
                                borderRadius: 9999,
                                background: "rgba(236, 72, 153, 0.16)",
                                border: "1px solid rgba(236, 72, 153, 0.35)",
                                color: "#f472b6",
                              }}
                            >
                              Popular
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Duration */}
                      <td style={{ padding: "14px", color: "#fbbf24", fontSize: 12, fontWeight: 600 }}>
                        {plan.duration || `${plan.months} Month${plan.months > 1 ? "s" : ""}`}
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
                            background: isActiveStatus
                              ? "rgba(16, 185, 129, 0.12)"
                              : isArchivedStatus
                                ? "rgba(239, 68, 68, 0.12)"
                                : "rgba(234, 179, 8, 0.12)",
                            color: isActiveStatus
                              ? "#10b981"
                              : isArchivedStatus
                                ? "#f87171"
                                : "#fbbf24",
                            border: `1px solid ${isActiveStatus
                                ? "rgba(16, 185, 129, 0.3)"
                                : isArchivedStatus
                                  ? "rgba(239, 68, 68, 0.3)"
                                  : "rgba(234, 179, 8, 0.3)"
                              }`,
                          }}
                        >
                          <span>●</span>
                          <span>{plan.status}</span>
                        </span>
                      </td>

                      {/* Amount */}
                      <td
                        style={{
                          padding: "14px",
                          color: "white",
                          fontWeight: 700,
                          fontSize: 13,
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        ₹{(plan.priceINR || 0).toLocaleString("en-IN")}
                      </td>

                      {/* View Button -> opens uploaded PlanModal */}
                      <td style={{ padding: "14px", textAlign: "right" }}>
                        <button
                          type="button"
                          onClick={() => onEditPlan(plan)}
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
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Pagination Footer */}
        <div className="mt-[18px] flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
          <span style={{ fontSize: 12, color: "#64748b" }}>
            Showing Page {filteredPlans.length === 0 ? 0 : safePage} of{" "}
            {filteredPlans.length === 0 ? 1 : totalPages} ({filteredPlans.length} plan
            {filteredPlans.length === 1 ? "" : "s"})
          </span>

          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              style={{
                padding: "6px 16px",
                fontSize: 12,
                background: "rgba(255, 255, 255, 0.03)",
                border: "1px solid rgba(255, 255, 255, 0.06)",
                borderRadius: 6,
                color: safePage <= 1 ? "#475569" : "white",
                cursor: safePage <= 1 ? "not-allowed" : "pointer",
                opacity: safePage <= 1 ? 0.5 : 1,
              }}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              style={{
                padding: "6px 16px",
                fontSize: 12,
                fontWeight: 600,
                background: "rgba(255, 255, 255, 0.08)",
                border: "1px solid rgba(255, 255, 255, 0.15)",
                borderRadius: 6,
                color: "white",
                cursor: safePage >= totalPages ? "not-allowed" : "pointer",
                opacity: safePage >= totalPages ? 0.5 : 1,
              }}
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
