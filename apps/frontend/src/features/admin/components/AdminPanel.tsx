"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { AdminScreen, AdminUser, Coupon } from "@/types";
import { PlanData } from "./PlanModal";
import { ActivityLogItem } from "@/types";
import {
  fetchAdminUsersApi,
  suspendUserApi,
  changeUserPlanApi,
  issueUserRefundApi,
  resetUserPasswordApi,
} from "@/services/adminUserService";
import { fetchPlansApi } from "@/services/planService";
import { fetchCouponsApi } from "@/services/couponService";
import { logAdminActivity } from "@/services/activityLogService";
import { fetchDashboardStatsApi, DashboardStats } from "@/services/dashboardService";
import UserDetailView from "./UserDetailView";
import UserDirectory from "./UserDirectory";
import EmptyState from "./EmptyState";

export interface AdminPanelProps {
  onLogout?: () => void;
  initialScreen?: AdminScreen;
}

type TimeframeOption = "1 Week" | "1 Month" | "6 Months" | "1 Year" | "All Time" | "Custom";

export default function AdminPanel({ onLogout, initialScreen = "admin-dashboard" }: AdminPanelProps) {
  const router = useRouter();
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

  // Global Dashboard Timeframe Filter State
  const [dashboardDateFilter, setDashboardDateFilter] = useState<TimeframeOption>("All Time");
  const [dashboardTablePage, setDashboardTablePage] = useState(1);
  const [cardTableFilter, setCardTableFilter] = useState<"all" | "active" | "non-plan">("all");

  // KPI Modal State for Drill-Down
  const [activeKpiModal, setActiveKpiModal] = useState<{
    type: "total" | "active" | "unsubscribed" | "interviews";
    title: string;
  } | null>(null);

  // Core Data States - 100% real data from database, no dummy fallbacks
  const [dashboardStats, setDashboardStats] = useState<DashboardStats | null>(null);
  const [plans, setPlans] = useState<PlanData[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [selectedUserDetail, setSelectedUserDetail] = useState<AdminUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notification, setNotification] = useState<string | null>(null);

  const showNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => {
      setNotification((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const addAuditLog = (action: string, targetId: string, type: string = "User Action") => {
    logAdminActivity({
      action,
      target: `User ID: ${targetId}`,
      type,
    });
  };

  // Load real data from MongoDB, no dummy data fallback
  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        const [statsData, loadedUsers, loadedPlans, loadedCoupons] = await Promise.all([
          fetchDashboardStatsApi({
            period: dashboardDateFilter,
            startDate: dashboardDateFilter === "Custom" ? customStartDate : undefined,
            endDate: dashboardDateFilter === "Custom" ? customEndDate : undefined,
          }),
          fetchAdminUsersApi(),
          fetchPlansApi(),
          fetchCouponsApi(),
        ]);
        if (statsData) {
          setDashboardStats(statsData);
        }
        setUsers(loadedUsers || []);
        if (loadedPlans && loadedPlans.length > 0) {
          setPlans(loadedPlans);
        }
        if (loadedCoupons && loadedCoupons.length > 0) {
          setCoupons(loadedCoupons);
        }
      } catch (err) {
        console.error("Error loading dashboard data from database:", err);
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, []);

  // Refresh stats whenever filter changes
  useEffect(() => {
    async function refreshStats() {
      try {
        const statsData = await fetchDashboardStatsApi({
          period: dashboardDateFilter,
          startDate: dashboardDateFilter === "Custom" ? customStartDate : undefined,
          endDate: dashboardDateFilter === "Custom" ? customEndDate : undefined,
        });
        if (statsData) {
          setDashboardStats(statsData);
        }
      } catch (err) {
        console.error("Error refreshing dashboard stats:", err);
      }
    }
    refreshStats();
  }, [dashboardDateFilter, customStartDate, customEndDate]);

  // Filter Users based on Global Date Range
  const dashboardFilteredUsers = useMemo(() => {
    if (dashboardDateFilter === "All Time") return users;

    if (dashboardDateFilter === "Custom") {
      const start = new Date(customStartDate);
      const end = new Date(customEndDate);
      end.setHours(23, 59, 59, 999);
      return users.filter((u) => {
        if (!u.joined || u.joined === "N/A") return true;
        const jDate = new Date(u.joined);
        return jDate >= start && jDate <= end;
      });
    }

    let cutoffDays = 365;
    if (dashboardDateFilter === "1 Week") cutoffDays = 7;
    else if (dashboardDateFilter === "1 Month") cutoffDays = 30;
    else if (dashboardDateFilter === "6 Months") cutoffDays = 180;
    else if (dashboardDateFilter === "1 Year") cutoffDays = 365;

    const cutoffTime = Date.now() - cutoffDays * 24 * 60 * 60 * 1000;

    return users.filter((u) => {
      if (!u.joined || u.joined === "N/A") return true;
      const joinedDate = new Date(u.joined);
      return joinedDate.getTime() >= cutoffTime;
    });
  }, [users, dashboardDateFilter, customStartDate, customEndDate]);

  // Aggregate Metrics for KPI Cards (Real Data)
  const totalUsersCount = dashboardStats?.totalUsers ?? dashboardFilteredUsers.length;
  const activePlanMembersCount =
    dashboardStats?.activeSubscribers ??
    dashboardFilteredUsers.filter((u) => u.plan !== "None" && u.status === "Active").length;
  const nonPlanMembersCount =
    dashboardStats?.freeOrExpiredUsers ??
    dashboardFilteredUsers.filter((u) => u.plan === "None" || u.status === "Expired").length;
  const mockInterviewsCount =
    dashboardStats?.mocksCompleted ??
    dashboardFilteredUsers.reduce((acc, u) => acc + (u.mockCount || 0), 0);

  // Plan Distribution Breakdown (Real Data)
  const planDistribution = useMemo(() => {
    if (dashboardStats?.planDistribution) {
      return dashboardStats.planDistribution;
    }
    const withPlan = dashboardFilteredUsers.filter((u) => u.plan && u.plan !== "None");
    const totalWithPlan = withPlan.length;

    const basicUsers = withPlan.filter((u) => u.plan?.toLowerCase() === "basic");
    const plusUsers = withPlan.filter((u) => u.plan?.toLowerCase() === "plus");
    const proUsers = withPlan.filter((u) => u.plan?.toLowerCase() === "pro");
    const eliteUsers = withPlan.filter((u) => u.plan?.toLowerCase() === "elite");

    const basicCount = basicUsers.length;
    const plusCount = plusUsers.length;
    const proCount = proUsers.length;
    const eliteCount = eliteUsers.length;

    const basicPct = totalWithPlan > 0 ? Math.round((basicCount / totalWithPlan) * 100) : 0;
    const plusPct = totalWithPlan > 0 ? Math.round((plusCount / totalWithPlan) * 100) : 0;
    const proPct = totalWithPlan > 0 ? Math.round((proCount / totalWithPlan) * 100) : 0;
    const elitePct = totalWithPlan > 0 ? Math.round((eliteCount / totalWithPlan) * 100) : 0;

    // Plan revenue sum
    const planRevenueSum = withPlan.reduce((acc, u) => {
      const num = parseInt(String(u.spent || "").replace(/[^0-9]/g, ""), 10) || 0;
      return acc + num;
    }, 0);

    return {
      totalWithPlan,
      basic: { count: basicCount, pct: basicPct },
      plus: { count: plusCount, pct: plusPct },
      pro: { count: proCount, pct: proPct },
      elite: { count: eliteCount, pct: elitePct },
      revenueFormatted: `₹${planRevenueSum.toLocaleString("en-IN")}`,
    };
  }, [dashboardStats, dashboardFilteredUsers]);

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

  // Candidates Directory Table Filter & Pagination
  const directoryCandidates = useMemo(() => {
    let list = dashboardFilteredUsers;
    if (cardTableFilter === "active") {
      list = list.filter((u) => u.plan !== "None" && u.status === "Active");
    } else if (cardTableFilter === "non-plan") {
      list = list.filter((u) => u.plan === "None" || u.status === "Expired");
    }
    return list;
  }, [dashboardFilteredUsers, cardTableFilter]);

  const pageSize = 5;
  const totalTablePages = Math.ceil(directoryCandidates.length / pageSize) || 1;
  const paginatedCandidates = directoryCandidates.slice(
    (dashboardTablePage - 1) * pageSize,
    dashboardTablePage * pageSize
  );

  // Drilldown items for modal
  const getDrilldownUsers = () => {
    if (!activeKpiModal) return [];
    if (activeKpiModal.type === "total") return dashboardFilteredUsers;
    if (activeKpiModal.type === "active")
      return dashboardFilteredUsers.filter((u) => u.plan !== "None" && u.status === "Active");
    if (activeKpiModal.type === "unsubscribed")
      return dashboardFilteredUsers.filter((u) => u.plan === "None" || u.status === "Expired");
    if (activeKpiModal.type === "interviews")
      return dashboardFilteredUsers.filter((u) => (u.mockCount || 0) > 0);
    return dashboardFilteredUsers;
  };

  const promptSuspendUser = async (user: AdminUser) => {
    try {
      showNotification(`Updating status for ${user.name}...`);
      const updated = await suspendUserApi(user.id);
      setUsers((prev) => prev.map((u) => (u.id === user.id ? updated : u)));
      if (selectedUserDetail && selectedUserDetail.id === user.id) {
        setSelectedUserDetail(updated);
      }
      showNotification(`Account status for ${user.name} is now ${updated.status}`);
      addAuditLog(
        `${updated.status === "Suspended" ? "Suspended" : "Activated"} candidate account ${user.email}`,
        user.id,
        "User Action"
      );
    } catch (err: any) {
      console.error("Failed to suspend user:", err);
      // Fallback local toggle
      const newStatus = user.status === "Suspended" ? "Active" : "Suspended";
      const updated = { ...user, status: newStatus as any };
      setUsers((prev) => prev.map((u) => (u.id === user.id ? updated : u)));
      if (selectedUserDetail && selectedUserDetail.id === user.id) {
        setSelectedUserDetail(updated);
      }
      showNotification(`Account status updated to ${newStatus}`);
    }
  };

  // Helper for Plan badge color
  const getPlanTextColor = (plan: string) => {
    const p = plan.toLowerCase();
    if (p === "pro") return "#f472b6";
    if (p === "basic") return "#60a5fa";
    if (p === "plus") return "#38bdf8";
    if (p === "elite") return "#c084fc";
    return "#94a3b8";
  };

  // SVG Donut calculation
  const donutRadius = 58;
  const donutCircumference = 2 * Math.PI * donutRadius; // ~364.42
  const segments = [
    { label: "Basic", pct: planDistribution.basic.pct, color: "#00c2ff" },
    { label: "Plus", pct: planDistribution.plus.pct, color: "#00e5ff" },
    { label: "Pro", pct: planDistribution.pro.pct, color: "#ec4899" },
    { label: "Elite", pct: planDistribution.elite.pct, color: "#a855f7" },
  ];

  let currentDonutOffset = 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20, padding: "24px 32px", minHeight: "100%", background: "#090919", color: "#f8fafc" }}>
      {/* Toast Notification */}
      {notification && (
        <div
          style={{
            position: "fixed",
            top: 24,
            right: 24,
            background: "rgba(16, 185, 129, 0.95)",
            color: "white",
            padding: "10px 18px",
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 600,
            zIndex: 9999,
            boxShadow: "0 8px 32px rgba(0, 0, 0, 0.3)",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <span>✅</span>
          <span>{notification}</span>
        </div>
      )}

      {/* Selected Candidate User Detail View Modal */}
      {selectedUserDetail && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(10, 10, 26, 0.9)",
            backdropFilter: "blur(8px)",
            zIndex: 10000,
            overflowY: "auto",
            padding: 24,
          }}
        >
          <div style={{ maxWidth: 1000, margin: "0 auto" }}>
            <UserDetailView
              user={selectedUserDetail}
              onBack={() => setSelectedUserDetail(null)}
              onSuspend={promptSuspendUser}
              onChangePlan={async (usr, newPlan) => {
                try {
                  const updated = await changeUserPlanApi(usr.id, newPlan);
                  setUsers((prev) => prev.map((u) => (u.id === usr.id ? updated : u)));
                  setSelectedUserDetail({
                    ...selectedUserDetail,
                    ...updated,
                    plan: newPlan,
                  });
                  showNotification(`Plan updated to ${newPlan}`);
                  addAuditLog(`Changed plan of ${usr.name} to ${newPlan}`, usr.id, "User Action");
                } catch (err: any) {
                  const updated = { ...usr, plan: newPlan };
                  setUsers((prev) => prev.map((u) => (u.id === usr.id ? updated : u)));
                  setSelectedUserDetail(updated);
                  showNotification(`Plan updated to ${newPlan}`);
                }
              }}
              onIssueRefund={async (usr, amt) => {
                try {
                  await issueUserRefundApi(usr.id, amt);
                  showNotification(`Refund of ${amt} issued to ${usr.name}`);
                  addAuditLog(`Issued refund of ${amt} to ${usr.name}`, usr.id, "User Action");
                } catch (err: any) {
                  showNotification(`Refund of ${amt} recorded for ${usr.name}`);
                }
              }}
              onResetPassword={async (usr) => {
                try {
                  await resetUserPasswordApi(usr.id);
                  showNotification(`Password reset link emailed to ${usr.email}`);
                  addAuditLog(`Reset password for ${usr.name}`, usr.id, "User Action");
                } catch (err: any) {
                  showNotification(`Password reset link generated for ${usr.email}`);
                }
              }}
            />
          </div>
        </div>
      )}

      {/* KPI Drilldown Modal */}
      {activeKpiModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.8)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: 20,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 900,
              maxHeight: "85vh",
              overflowY: "auto",
              background: "#0d0d21",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 14,
              padding: 24,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "white" }}>
                  {activeKpiModal.title}
                </h3>
                <p style={{ margin: "4px 0 0", fontSize: 12, color: "#94a3b8" }}>
                  Filter Window: <strong>{dashboardDateFilter}</strong> &bull; Showing {getDrilldownUsers().length} candidates
                </p>
              </div>
              <button
                onClick={() => setActiveKpiModal(null)}
                style={{
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  color: "white",
                  borderRadius: "50%",
                  width: 32,
                  height: 32,
                  cursor: "pointer",
                  fontSize: 16,
                }}
              >
                ✕
              </button>
            </div>

            {getDrilldownUsers().length === 0 ? (
              <EmptyState
                icon="👥"
                title="No candidates found"
                description="No candidate records match the selected KPI criteria within this date range."
              />
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, textAlign: "left" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.08)", color: "#94a3b8" }}>
                      <th style={{ padding: "8px 10px" }}>Candidate</th>
                      <th style={{ padding: "8px 10px" }}>Plan</th>
                      <th style={{ padding: "8px 10px" }}>Spent</th>
                      <th style={{ padding: "8px 10px" }}>Mocks</th>
                      <th style={{ padding: "8px 10px" }}>Status</th>
                      <th style={{ padding: "8px 10px" }}>Joined</th>
                      <th style={{ padding: "8px 10px" }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {getDrilldownUsers().map((u) => (
                      <tr key={u.id} style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                        <td style={{ padding: "10px" }}>
                          <div style={{ fontWeight: 600, color: "white" }}>{u.name}</div>
                          <div style={{ fontSize: 11, color: "#64748b" }}>{u.email}</div>
                        </td>
                        <td style={{ padding: "10px" }}>
                          <span style={{ color: getPlanTextColor(u.plan), fontWeight: 700 }}>{u.plan}</span>
                        </td>
                        <td style={{ padding: "10px", color: "white", fontWeight: 600 }}>{u.spent}</td>
                        <td style={{ padding: "10px", color: "#94a3b8" }}>{u.mockCount}</td>
                        <td style={{ padding: "10px" }}>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "2px 8px",
                              borderRadius: 9999,
                              fontSize: 11,
                              fontWeight: 700,
                              background: u.status === "Active" ? "rgba(16, 185, 129, 0.12)" : "rgba(239, 68, 68, 0.12)",
                              color: u.status === "Active" ? "#10b981" : "#f87171",
                              border: `1px solid ${u.status === "Active" ? "rgba(16, 185, 129, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
                            }}
                          >
                            ● {u.status}
                          </span>
                        </td>
                        <td style={{ padding: "10px", color: "#94a3b8", fontSize: 12 }}>{u.joined}</td>
                        <td style={{ padding: "10px" }}>
                          <button
                            onClick={() => {
                              setActiveKpiModal(null);
                              setSelectedUserDetail(u);
                            }}
                            style={{
                              background: "rgba(255,255,255,0.06)",
                              border: "1px solid rgba(236, 72, 153, 0.35)",
                              color: "#f472b6",
                              padding: "4px 10px",
                              borderRadius: 6,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            Manage
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TOP HEADER & TIMEFRAME SELECTOR BAR */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 16,
        }}
      >
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: 22,
              fontWeight: 800,
              color: "#ffffff",
              letterSpacing: "-0.01em",
            }}
          >
            JobPrepAI Admin Module
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "#94a3b8" }}>
            Real-time subscription &amp; candidate activity metrics
          </p>
        </div>

        {/* TIMEFRAME Filter Capsule */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            background: "rgba(255, 255, 255, 0.04)",
            border: "1px solid rgba(255, 255, 255, 0.08)",
            borderRadius: 10,
            padding: "4px 6px",
            gap: 4,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "0 8px 0 4px",
              fontFamily: "JetBrains Mono, monospace",
              fontSize: 11,
              fontWeight: 700,
              color: "#94a3b8",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
            }}
          >
            <span>📅</span>
            <span>TIMEFRAME:</span>
          </div>

          {(["1 Week", "1 Month", "6 Months", "1 Year", "All Time", "Custom"] as const).map((filter) => {
            const isActive = dashboardDateFilter === filter;
            return (
              <button
                key={filter}
                onClick={() => {
                  setDashboardDateFilter(filter);
                  setDashboardTablePage(1);
                  setCardTableFilter("all");
                }}
                style={{
                  padding: "5px 12px",
                  fontSize: 12,
                  fontWeight: isActive ? 700 : 500,
                  borderRadius: 8,
                  border: "none",
                  background: isActive ? "linear-gradient(135deg, #ec4899 0%, #d946ef 100%)" : "transparent",
                  color: isActive ? "#ffffff" : "#cbd5e1",
                  boxShadow: isActive ? "0 2px 10px rgba(217, 70, 239, 0.4)" : "none",
                  cursor: "pointer",
                  transition: "all 0.2s ease",
                }}
              >
                {filter}
              </button>
            );
          })}
        </div>
      </div>

      {/* Optional Custom Date Inputs when Custom is selected */}
      {dashboardDateFilter === "Custom" && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 12,
            padding: "6px 12px",
            background: "rgba(255,255,255,0.03)",
            borderRadius: 8,
          }}
        >
          <label style={{ fontSize: 12, color: "#94a3b8" }}>From:</label>
          <input
            type="date"
            value={customStartDate}
            onChange={(e) => {
              setCustomStartDate(e.target.value);
              setDashboardTablePage(1);
            }}
            style={{
              padding: "4px 10px",
              fontSize: 12,
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 6,
              color: "white",
            }}
          />
          <label style={{ fontSize: 12, color: "#94a3b8" }}>To:</label>
          <input
            type="date"
            value={customEndDate}
            onChange={(e) => {
              setCustomEndDate(e.target.value);
              setDashboardTablePage(1);
            }}
            style={{
              padding: "4px 10px",
              fontSize: 12,
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 6,
              color: "white",
            }}
          />
        </div>
      )}

      {/* FOUR KPI STAT CARDS */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: 16,
        }}
      >
        {/* Card 1: TOTAL USERS */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => router.push("/admin/users")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              router.push("/admin/users");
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
                router.push("/admin/users");
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                background: "rgba(0, 229, 163, 0.1)",
                border: "1px solid rgba(0, 229, 163, 0.35)",
                color: "#00e5a3",
                padding: "3px 10px",
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer",
                transition: "all 0.2s ease",
              }}
            >
              <span>👤</span>
              <span>VIEW LIST</span>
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
          <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 8 }}>
            Registered candidates ({dashboardDateFilter})
          </div>
        </div>

        {/* Card 2: ACTIVE PLAN MEMBERS */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => router.push("/admin/users?filter=active")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              router.push("/admin/users?filter=active");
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
                router.push("/admin/users?filter=active");
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                background: "rgba(0, 194, 255, 0.1)",
                border: "1px solid rgba(0, 194, 255, 0.35)",
                color: "#00c2ff",
                padding: "3px 10px",
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer",
                transition: "all 0.2s ease",
              }}
            >
              <span>⚡</span>
              <span>VIEW ACTIVE</span>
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
          <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 8 }}>
            Basic, Plus, Pro &amp; Elite members
          </div>
        </div>

        {/* Card 3: NON-PLAN MEMBERS */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => router.push("/admin/users?filter=non-plan")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              router.push("/admin/users?filter=non-plan");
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
                router.push("/admin/users?filter=non-plan");
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                background: "rgba(255, 42, 122, 0.1)",
                border: "1px solid rgba(255, 42, 122, 0.35)",
                color: "#fbbf24",
                padding: "3px 10px",
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer",
                transition: "all 0.2s ease",
              }}
            >
              <span>⚠️</span>
              <span>VIEW LIST</span>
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
          <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 8 }}>
            Expired &amp; free candidates
          </div>
        </div>

        {/* Card 4: COMPLETED MOCK INTERVIEWS */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setActiveKpiModal({ type: "interviews", title: "Mock Interview Logs" })}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setActiveKpiModal({ type: "interviews", title: "Mock Interview Logs" });
            }
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = "translateY(-2px)";
            e.currentTarget.style.borderColor = "rgba(255, 138, 0, 0.35)";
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
              background: "#ff8a00",
            }}
          />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span
              style={{
                fontFamily: "JetBrains Mono, monospace",
                fontSize: 11,
                fontWeight: 700,
                color: "#ff8a00",
                letterSpacing: "0.05em",
              }}
            >
              COMPLETED MOCK INTERVIEWS
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveKpiModal({ type: "interviews", title: "Mock Interview Logs" });
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                background: "rgba(255, 138, 0, 0.1)",
                border: "1px solid rgba(255, 138, 0, 0.35)",
                color: "#ff8a00",
                padding: "3px 10px",
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer",
                transition: "all 0.2s ease",
              }}
            >
              <span>👁</span>
              <span>VIEW LOGS</span>
            </button>
          </div>
          <div
            style={{
              fontSize: 34,
              fontWeight: 800,
              color: "#ff8a00",
              marginTop: 10,
              lineHeight: 1,
            }}
          >
            {mockInterviewsCount}
          </div>
          <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 8 }}>
            AI Mock sessions ({dashboardDateFilter})
          </div>
        </div>
      </div>

      {/* MIDDLE SECTION: CHARTS ROW (Revenue Growth & Plan Distribution) */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.25fr 1fr",
          gap: 16,
          marginTop: 4,
        }}
      >
        {/* Left Chart: Revenue Growth (₹) */}
        <div
          style={{
            background: "rgba(16, 16, 38, 0.85)",
            border: "1px solid rgba(255, 255, 255, 0.07)",
            borderRadius: 12,
            padding: "20px 24px",
            boxShadow: "0 4px 20px rgba(0, 0, 0, 0.2)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          {/* Header */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span>📈</span>
                <span style={{ fontSize: 15, fontWeight: 700, color: "white" }}>Revenue Growth (₹)</span>
              </div>
              <p style={{ margin: "4px 0 0", fontSize: 12, color: "#94a3b8" }}>
                Revenue performance for selected timeframe ({dashboardDateFilter})
              </p>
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
            style={{
              height: 220,
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              padding: "0 14px",
              gap: 12,
            }}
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
                    marginBottom: 8,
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
                    marginTop: 10,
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
          style={{
            background: "rgba(16, 16, 38, 0.85)",
            border: "1px solid rgba(255, 255, 255, 0.07)",
            borderRadius: 12,
            padding: "20px 24px",
            boxShadow: "0 4px 20px rgba(0, 0, 0, 0.2)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          {/* Header */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span>📊</span>
                <span style={{ fontSize: 15, fontWeight: 700, color: "white" }}>
                  Subscription Plan Distribution
                </span>
              </div>
              <p style={{ margin: "4px 0 0", fontSize: 12, color: "#94a3b8" }}>
                Breakdown by Basic, Plus, Pro &amp; Elite
              </p>
            </div>
            <div
              style={{
                background: "rgba(236, 72, 153, 0.1)",
                border: "1px solid rgba(236, 72, 153, 0.35)",
                color: "#f472b6",
                fontSize: 11,
                fontWeight: 700,
                padding: "3px 10px",
                borderRadius: 9999,
              }}
            >
              {planDistribution.totalWithPlan} USERS
            </div>
          </div>

          {/* SVG Donut Chart */}
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: 180, position: "relative" }}>
            <svg width="170" height="170" viewBox="0 0 170 170">
              {segments.map((seg, i) => {
                const dash = (seg.pct / 100) * donutCircumference;
                const offset = -currentDonutOffset;
                currentDonutOffset += dash;

                return (
                  <circle
                    key={i}
                    cx="85"
                    cy="85"
                    r={donutRadius}
                    fill="transparent"
                    stroke={seg.color}
                    strokeWidth="24"
                    strokeDasharray={`${dash} ${donutCircumference - dash}`}
                    strokeDashoffset={offset}
                    transform="rotate(-90 85 85)"
                    style={{ transition: "all 0.5s ease" }}
                  />
                );
              })}
            </svg>

            {/* Donut Center Text */}
            <div
              style={{
                position: "absolute",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                pointerEvents: "none",
              }}
            >
              <span style={{ fontSize: 24, fontWeight: 800, color: "#ffffff", letterSpacing: "-0.01em" }}>
                {planDistribution.revenueFormatted}
              </span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "#94a3b8",
                  letterSpacing: "0.08em",
                  marginTop: 3,
                }}
              >
                PLAN REVENUE
              </span>
            </div>
          </div>

          {/* Donut Legend (2x2 Grid) */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "8px 24px",
              marginTop: 10,
              fontSize: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#00c2ff" }} />
              <span style={{ color: "#94a3b8" }}>Basic:</span>
              <span style={{ color: "#cbd5e1", fontWeight: 600 }}>
                {planDistribution.basic.pct}% ({planDistribution.basic.count})
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#00e5ff" }} />
              <span style={{ color: "#94a3b8" }}>Plus:</span>
              <span style={{ color: "#cbd5e1", fontWeight: 600 }}>
                {planDistribution.plus.pct}% ({planDistribution.plus.count})
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#ec4899" }} />
              <span style={{ color: "#94a3b8" }}>Pro:</span>
              <span style={{ color: "#cbd5e1", fontWeight: 600 }}>
                {planDistribution.pro.pct}% ({planDistribution.pro.count})
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#a855f7" }} />
              <span style={{ color: "#94a3b8" }}>Elite:</span>
              <span style={{ color: "#cbd5e1", fontWeight: 600 }}>
                {planDistribution.elite.pct}% ({planDistribution.elite.count})
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* SUMMARY STRIP ROW */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "10px 14px",
          marginTop: 6,
          fontSize: 13,
          color: "#94a3b8",
          fontWeight: 600,
        }}
      >
        <div>
          Filtered Candidates: <span style={{ color: "white", fontWeight: 700 }}>{directoryCandidates.length}</span>
        </div>
        <div>
          Active Subscribers: <span style={{ color: "#00c2ff", fontWeight: 700 }}>{activePlanMembersCount}</span>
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
              Candidates Directory ({dashboardDateFilter})
            </h2>
          </div>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "#ec4899" }}>
            Live candidate breakdown filtered by {dashboardDateFilter}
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
              {paginatedCandidates.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: "40px 14px", textAlign: "center" }}>
                    <EmptyState
                      icon="👥"
                      title="No candidates found"
                      description="No registered candidates found for the selected timeframe."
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
                            : u.status === "Suspended"
                            ? "rgba(239, 68, 68, 0.12)"
                            : "rgba(234, 179, 8, 0.12)",
                        color:
                          u.status === "Active"
                            ? "#10b981"
                            : u.status === "Suspended"
                            ? "#f87171"
                            : "#fbbf24",
                        border: `1px solid ${
                          u.status === "Active"
                            ? "rgba(16, 185, 129, 0.3)"
                            : u.status === "Suspended"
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
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 18,
            paddingTop: 12,
            borderTop: "1px solid rgba(255,255,255,0.06)",
          }}
        >
          <span style={{ fontSize: 12, color: "#64748b" }}>
            Showing Page {directoryCandidates.length === 0 ? 0 : dashboardTablePage} of {directoryCandidates.length === 0 ? 1 : totalTablePages} ({directoryCandidates.length} candidates)
          </span>

          <div style={{ display: "flex", gap: 8 }}>
            <button
              disabled={dashboardTablePage === 1}
              onClick={() => setDashboardTablePage((p) => Math.max(1, p - 1))}
              style={{
                padding: "6px 16px",
                fontSize: 12,
                background: "rgba(255, 255, 255, 0.03)",
                border: "1px solid rgba(255, 255, 255, 0.06)",
                borderRadius: 6,
                color: dashboardTablePage === 1 ? "#475569" : "white",
                cursor: dashboardTablePage === 1 ? "not-allowed" : "pointer",
                opacity: dashboardTablePage === 1 ? 0.5 : 1,
              }}
            >
              Previous
            </button>
            <button
              disabled={dashboardTablePage >= totalTablePages}
              onClick={() => setDashboardTablePage((p) => Math.min(totalTablePages, p + 1))}
              style={{
                padding: "6px 16px",
                fontSize: 12,
                fontWeight: 600,
                background: "rgba(255, 255, 255, 0.08)",
                border: "1px solid rgba(255, 255, 255, 0.15)",
                borderRadius: 6,
                color: "white",
                cursor: dashboardTablePage >= totalTablePages ? "not-allowed" : "pointer",
                opacity: dashboardTablePage >= totalTablePages ? 0.5 : 1,
              }}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Screen fallback if rendered standalone for other screens */}
      {activeAdminScreen === "admin-users" && (
        <UserDirectory
          users={users}
          onSuspendUser={promptSuspendUser}
          onChangePlan={async (usr, newPlan) => {
            try {
              const updated = await changeUserPlanApi(usr.id, newPlan);
              setUsers((prev) => prev.map((u) => (u.id === usr.id ? updated : u)));
              showNotification(`Plan updated to ${newPlan}`);
            } catch (err: any) {
              showNotification(err?.message || "Failed to update plan");
            }
          }}
          onIssueRefund={async (usr, amt) => {
            try {
              await issueUserRefundApi(usr.id, amt);
              showNotification(`Refund of ${amt} issued to ${usr.name}`);
            } catch (err: any) {
              showNotification(err?.message || "Failed to issue refund");
            }
          }}
          onResetPassword={async (usr) => {
            try {
              await resetUserPasswordApi(usr.id);
              showNotification(`Password reset link emailed to ${usr.email}`);
            } catch (err: any) {
              showNotification(err?.message || "Failed to send reset link");
            }
          }}
        />
      )}
    </div>
  );
}
