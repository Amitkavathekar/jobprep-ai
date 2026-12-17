import { UserModel } from "../../user/users/user.model";
import { SubscriptionModel } from "../../user/subscriptions/subscription.model";
import { MockInterviewsReport } from "../../user/reports/mock-interview-report.model";
import { TransactionModel } from "../../user/payments/transaction.model";
import { getAdminUsersService, AdminUserResponse } from "../user/user.service";
import { getAdminPlansService } from "../plan/plan.service";
import { BadRequestError } from "../../../errors/BadRequestError";

export interface DashboardFilterQuery {
  period?: "1 Week" | "1 Month" | "6 Months" | "1 Year" | "All Time" | "Custom" | string;
  startDate?: string;
  endDate?: string;
  status?: "All" | "Active" | "Suspended" | "Deleted" | string;
  cardFilter?: "all" | "active" | "non-plan" | string;
  plan?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface RevenueChartPoint {
  label: string;
  value: string;
  rawValue: number;
  heightPct: number;
  isHighlight: boolean;
}

export interface PlanTierDistribution {
  count: number;
  pct: number;
  revenue: number;
  revenueFormatted: string;
}

export interface PlanDistributionItem extends PlanTierDistribution {
  key: string;
  name: string;
}

export interface PlanDistributionStats {
  totalWithPlan: number;
  plans: PlanDistributionItem[];
  basic: PlanTierDistribution;
  plus: PlanTierDistribution;
  pro: PlanTierDistribution;
  elite: PlanTierDistribution;
  revenueFormatted: string;
}

export interface DashboardStatsResponse {
  totalUsers: number;
  totalUsersGrowth: string;
  activeSubscribers: number;
  conversionRate: string;
  freeOrExpiredUsers: number;
  suspendedUsers: number;
  deletedUsers: number;
  mocksCompleted: number;
  mocksGrowth: string;
  totalRevenue: string;
  yoyGrowth: string;
  revenueChartData: RevenueChartPoint[];
  planDistribution: PlanDistributionStats;
}

function normalizeStatusFilter(status?: string): "all" | "active" | "suspended" | "deleted" | "deletion_pending" {
  const norm = typeof status === "string" ? status.trim().toLowerCase() : "all";
  if (norm === "active") return "active";
  if (norm === "suspended") return "suspended";
  if (norm === "deleted") return "deleted";
  if (norm === "deletion_pending") return "deletion_pending";
  return "all";
}

function matchesUserStatusFilter(user: AdminUserResponse, status?: string): boolean {
  const norm = normalizeStatusFilter(status);
  // "Active" filter excludes Suspended, DELETION_PENDING, and Deleted accounts
  if (norm === "active")
    return user.status !== "Suspended" && user.status !== "Deleted" && user.status !== "DELETION_PENDING";
  if (norm === "suspended") return user.status === "Suspended";
  if (norm === "deleted") return user.status === "Deleted";
  if (norm === "deletion_pending") return user.status === "DELETION_PENDING";
  return true;
}

function isDeletedUser(user: AdminUserResponse): boolean {
  return user.status === "Deleted";
}

function isPendingDeletionUser(user: AdminUserResponse): boolean {
  return user.status === "DELETION_PENDING";
}

function hasPaidPlan(user: AdminUserResponse): boolean {
  const plan = String(user.plan || "").trim().toLowerCase();
  return Boolean(plan && plan !== "none" && plan !== "free");
}

function isActivePlanMember(user: AdminUserResponse): boolean {
  return !isDeletedUser(user) && !isPendingDeletionUser(user) && user.status === "Active" && hasPaidPlan(user);
}

function isSuspendedUser(user: AdminUserResponse): boolean {
  return !isDeletedUser(user) && user.status === "Suspended";
}

function isNonPlanMember(user: AdminUserResponse): boolean {
  return !isDeletedUser(user) && !isPendingDeletionUser(user) && !isSuspendedUser(user) && !isActivePlanMember(user);
}

function matchesActivePlanCard(user: AdminUserResponse, normalizedStatus: string): boolean {
  if (normalizedStatus === "suspended" || normalizedStatus === "deleted") {
    return hasPaidPlan(user);
  }
  return isActivePlanMember(user);
}

function matchesNonPlanCard(user: AdminUserResponse, normalizedStatus: string): boolean {
  if (normalizedStatus === "suspended" || normalizedStatus === "deleted") {
    return !hasPaidPlan(user);
  }
  return isNonPlanMember(user);
}

/**
 * Filter users consistently across dashboard stats, table, and drilldowns
 */
function filterDashboardUsers(
  users: AdminUserResponse[],
  query: DashboardFilterQuery,
  start?: Date,
  end?: Date,
  includeDeleted = true
): AdminUserResponse[] {
  const normalizedStatus = normalizeStatusFilter(query.status);
  return users.filter((u) => {
    if (!includeDeleted && isDeletedUser(u)) return false;
    if (!matchesUserStatusFilter(u, normalizedStatus)) return false;
    if (!start || !end) return true;
    if (!u.joined || u.joined === "N/A") return false;
    const jDate = new Date(u.joined);
    if (Number.isNaN(jDate.getTime())) return false;
    return jDate >= start && jDate <= end;
  });
}

/**
 * Helper to compute date range window based on filter period
 */
export function getDateRange(query: DashboardFilterQuery): { start?: Date; end?: Date; prevStart?: Date; prevEnd?: Date } {
  const { period = "All Time", startDate, endDate } = query;
  const now = new Date();

  if (period === "Custom" && startDate && endDate) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new BadRequestError("Invalid custom date range");
    }
    if (startDate >= endDate || start.getTime() >= end.getTime()) {
      throw new BadRequestError("Start date must be earlier than end date");
    }
    end.setUTCHours(23, 59, 59, 999);
    const duration = end.getTime() - start.getTime();
    const prevStart = new Date(start.getTime() - duration);
    const prevEnd = new Date(start.getTime() - 1);
    return { start, end, prevStart, prevEnd };
  }

  let days = 0;
  if (period === "1 Week") days = 7;
  else if (period === "1 Month") days = 30;
  else if (period === "6 Months") days = 180;
  else if (period === "1 Year") days = 365;

  if (days > 0) {
    const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    start.setUTCHours(0, 0, 0, 0);
    const prevStart = new Date(start.getTime() - days * 24 * 60 * 60 * 1000);
    const prevEnd = new Date(start.getTime() - 1);
    return { start, end: now, prevStart, prevEnd };
  }

  return {};
}

/**
 * Fetch real aggregate statistics for the Admin Dashboard
 */
export async function getDashboardStatsService(query: DashboardFilterQuery): Promise<DashboardStatsResponse> {
  const { start, end, prevStart, prevEnd } = getDateRange(query);
  const now = new Date();
  const normalizedStatus = normalizeStatusFilter(query.status);

  const [allUsers, allTxns, configuredPlans] = await Promise.all([
    getAdminUsersService(),
    TransactionModel.find({ status: "Success" })
      .select("userId userEmail amount createdAt completedAt")
      .lean()
      .catch((err) => {
        console.warn("Could not query transactions for revenue:", err);
        return [] as any[];
      }),
    getAdminPlansService().catch((err) => {
      console.warn("Could not load configured plans for dashboard:", err);
      return [] as any[];
    }),
  ]);

  // Include all database users matching date & status filters
  const allFilteredUsers = filterDashboardUsers(allUsers, query, start, end, true);

  const totalUsers = allFilteredUsers.length;

  // Calculate actual user growth comparing to previous period
  let totalUsersGrowth = "+0.0%";
  if (prevStart && prevEnd) {
    const prevUsers = allUsers.filter((u) => {
      if (!matchesUserStatusFilter(u, normalizedStatus)) return false;
      if (!u.joined || u.joined === "N/A") return false;
      const jDate = new Date(u.joined);
      return jDate >= prevStart && jDate <= prevEnd;
    });
    if (prevUsers.length > 0) {
      const diff = ((totalUsers - prevUsers.length) / prevUsers.length) * 100;
      totalUsersGrowth = `${diff >= 0 ? "+" : ""}${diff.toFixed(1)}%`;
    } else if (totalUsers > 0) {
      totalUsersGrowth = "+100%";
    } else {
      totalUsersGrowth = "0.0%";
    }
  }

  // Active Paid Subscribers (within Suspended/Deleted filters, counts users in that group with a paid plan)
  const activeSubscribers = allFilteredUsers.filter((u) =>
    matchesActivePlanCard(u, normalizedStatus)
  ).length;

  // Real conversion rate
  const conversionRate = totalUsers > 0
    ? `${((activeSubscribers / totalUsers) * 100).toFixed(1)}%`
    : "0.0%";

  // Non-Plan Members (within Suspended/Deleted filters, counts users in that group without a paid plan)
  const freeOrExpiredUsers = allFilteredUsers.filter((u) =>
    matchesNonPlanCard(u, normalizedStatus)
  ).length;

  // Suspended accounts
  const suspendedUsers = allFilteredUsers.filter(isSuspendedUser).length;

  // Soft-deleted accounts
  const deletedUsers = allFilteredUsers.filter(isDeletedUser).length;

  // Real Mock Interviews completed count
  const mocksCompleted = allFilteredUsers.reduce((acc, u) => acc + (u.mockCount || 0), 0);

  // Mocks volume growth comparing to previous period
  let mocksGrowth = "+0.0%";
  if (prevStart && prevEnd) {
    const prevUsers = allUsers.filter((u) => {
      if (!matchesUserStatusFilter(u, normalizedStatus)) return false;
      if (!u.joined || u.joined === "N/A") return false;
      const jDate = new Date(u.joined);
      return jDate >= prevStart && jDate <= prevEnd;
    });
    const prevMocks = prevUsers.reduce((acc, u) => acc + (u.mockCount || 0), 0);
    if (prevMocks > 0) {
      const diff = ((mocksCompleted - prevMocks) / prevMocks) * 100;
      mocksGrowth = `${diff >= 0 ? "+" : ""}${diff.toFixed(1)}%`;
    } else if (mocksCompleted > 0) {
      mocksGrowth = "+100%";
    } else {
      mocksGrowth = "0.0%";
    }
  }

  // Scope transactions by selected user status when Active/Suspended filter is active
  let statusFilteredTxns = allTxns;
  if (normalizedStatus !== "all") {
    const matchingUserIds = new Set<string>();
    const matchingEmails = new Set<string>();
    for (const u of allUsers) {
      if (matchesUserStatusFilter(u, normalizedStatus)) {
        matchingUserIds.add(u.id);
        if (u.email) {
          matchingEmails.add(u.email.toLowerCase().trim());
        }
      }
    }
    statusFilteredTxns = allTxns.filter((t: any) => {
      const uid = t.userId ? String(t.userId) : "";
      const email = t.userEmail ? String(t.userEmail).toLowerCase().trim() : "";
      return (uid && matchingUserIds.has(uid)) || (email && matchingEmails.has(email));
    });
  }

  // Total Revenue from successful transactions in the selected date window
  const windowTxns = statusFilteredTxns.filter((t: any) => {
    if (!start || !end) return true;
    const tDate = t.createdAt ? new Date(t.createdAt) : (t.completedAt ? new Date(t.completedAt) : null);
    if (!tDate) return true;
    return tDate >= start && tDate <= end;
  });

  const totalRevenueNum = windowTxns.reduce((acc, t: any) => acc + (t.amount || 0), 0);
  const totalRevenue = `₹${totalRevenueNum.toLocaleString("en-IN")}`;

  // Generate real revenue growth chart buckets based on selected timeframe
  const period = query.period || "All Time";
  const buckets: { label: string; start: Date; end: Date; rawValue: number }[] = [];

  if (period === "1 Week") {
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      d.setHours(0, 0, 0, 0);
      const dayEnd = new Date(d);
      dayEnd.setHours(23, 59, 59, 999);
      buckets.push({
        label: dayNames[d.getDay()],
        start: d,
        end: dayEnd,
        rawValue: 0,
      });
    }
  } else if (period === "1 Month") {
    for (let i = 3; i >= 0; i--) {
      const wEnd = new Date(now.getTime() - i * 7 * 24 * 60 * 60 * 1000);
      const wStart = new Date(wEnd.getTime() - 7 * 24 * 60 * 60 * 1000);
      buckets.push({
        label: `W${4 - i}`,
        start: wStart,
        end: wEnd,
        rawValue: 0,
      });
    }
  } else if (period === "Custom" && start && end) {
    const diffMs = end.getTime() - start.getTime();
    const steps = 6;
    const stepMs = Math.max(diffMs / steps, 24 * 60 * 60 * 1000);
    for (let i = 0; i < steps; i++) {
      const bStart = new Date(start.getTime() + i * stepMs);
      const bEnd = new Date(Math.min(bStart.getTime() + stepMs - 1, end.getTime()));
      const label = `${bStart.getDate()}/${bStart.getMonth() + 1}`;
      buckets.push({
        label,
        start: bStart,
        end: bEnd,
        rawValue: 0,
      });
    }
  } else {
    // 6 Months, 1 Year, All Time
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const count = period === "1 Year" ? 12 : 6;
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const mEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
      buckets.push({
        label: monthNames[d.getMonth()],
        start: d,
        end: mEnd,
        rawValue: 0,
      });
    }
  }

  // Populate buckets with real transaction amounts
  for (const t of statusFilteredTxns) {
    const tDate = t.createdAt ? new Date(t.createdAt) : (t.completedAt ? new Date(t.completedAt) : null);
    if (!tDate) continue;
    for (const b of buckets) {
      if (tDate >= b.start && tDate <= b.end) {
        b.rawValue += (t.amount || 0);
        break;
      }
    }
  }

  const maxBucketVal = Math.max(...buckets.map((b) => b.rawValue), 0);
  const revenueChartData: RevenueChartPoint[] = buckets.map((b, idx) => {
    const heightPct = maxBucketVal > 0 ? Math.max(12, Math.round((b.rawValue / maxBucketVal) * 100)) : 8;
    let valueStr = "₹0";
    if (b.rawValue >= 100000) {
      valueStr = `₹${(b.rawValue / 100000).toFixed(2)}L`;
    } else if (b.rawValue >= 1000) {
      valueStr = `₹${(b.rawValue / 1000).toFixed(0)}K`;
    } else if (b.rawValue > 0) {
      valueStr = `₹${b.rawValue.toLocaleString("en-IN")}`;
    }
    return {
      label: b.label,
      value: valueStr,
      rawValue: b.rawValue,
      heightPct,
      isHighlight: idx === buckets.length - 1,
    };
  });

  // Calculate real YoY Growth
  let yoyGrowth = "+0.0% Growth";
  const currentWindowRev = windowTxns.reduce((acc, t: any) => acc + (t.amount || 0), 0);
  let prevRev = 0;
  if (prevStart && prevEnd) {
    for (const t of statusFilteredTxns) {
      const tDate = t.createdAt ? new Date(t.createdAt) : (t.completedAt ? new Date(t.completedAt) : null);
      if (tDate && tDate >= prevStart && tDate <= prevEnd) {
        prevRev += (t.amount || 0);
      }
    }
  }
  if (prevRev > 0) {
    const diff = ((currentWindowRev - prevRev) / prevRev) * 100;
    yoyGrowth = `${diff >= 0 ? "+" : ""}${diff.toFixed(1)}% YoY Growth`;
  } else if (currentWindowRev > 0) {
    yoyGrowth = "+100% Growth";
  } else {
    yoyGrowth = "0.0% Growth";
  }

  // Calculate real Plan Distribution dynamically from Admin plans & filtered user subscriptions
  const withPlan =
    normalizedStatus === "all"
      ? allFilteredUsers.filter((u) => !isDeletedUser(u) && hasPaidPlan(u))
      : allFilteredUsers.filter(hasPaidPlan);
  const totalWithPlan = withPlan.length;

  const sumTierSpent = (list: AdminUserResponse[]) =>
    list.reduce((acc, u) => {
      const num = parseInt(String(u.spent || "").replace(/[^0-9]/g, ""), 10) || 0;
      return acc + num;
    }, 0);

  const planEntries = new Map<string, { key: string; name: string; users: AdminUserResponse[] }>();

  for (const plan of configuredPlans) {
    const displayName = String(plan?.name || "").trim();
    const key = displayName.toLowerCase();
    if (!key || plan?.status === "Archived") continue;
    if (!planEntries.has(key)) {
      planEntries.set(key, { key, name: displayName, users: [] });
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

  const buildTier = (usersList: AdminUserResponse[]): PlanTierDistribution => {
    const count = usersList.length;
    const pct = totalWithPlan > 0 ? Math.round((count / totalWithPlan) * 100) : 0;
    const revenue = sumTierSpent(usersList);
    return {
      count,
      pct,
      revenue,
      revenueFormatted: `₹${revenue.toLocaleString("en-IN")}`,
    };
  };

  const plansList: PlanDistributionItem[] = Array.from(planEntries.values()).map((entry) => ({
    key: entry.key,
    name: entry.name,
    ...buildTier(entry.users),
  }));

  const emptyTier = (): PlanTierDistribution => ({
    count: 0,
    pct: 0,
    revenue: 0,
    revenueFormatted: "₹0",
  });

  const tierByKey = new Map(plansList.map((p) => [p.key, p]));
  const toLegacyTier = (key: string): PlanTierDistribution => {
    const found = tierByKey.get(key);
    return found
      ? {
          count: found.count,
          pct: found.pct,
          revenue: found.revenue,
          revenueFormatted: found.revenueFormatted,
        }
      : emptyTier();
  };

  const planRevenueSum = sumTierSpent(withPlan);

  const planDistribution: PlanDistributionStats = {
    totalWithPlan,
    plans: plansList,
    basic: toLegacyTier("basic"),
    plus: toLegacyTier("plus"),
    pro: toLegacyTier("pro"),
    elite: toLegacyTier("elite"),
    revenueFormatted: `₹${planRevenueSum.toLocaleString("en-IN")}`,
  };

  return {
    totalUsers,
    totalUsersGrowth,
    activeSubscribers,
    conversionRate,
    freeOrExpiredUsers,
    suspendedUsers,
    deletedUsers,
    mocksCompleted,
    mocksGrowth,
    totalRevenue,
    yoyGrowth,
    revenueChartData,
    planDistribution,
  };
}

/**
 * Fetch filtered candidates for recent registrations table
 */
export async function getDashboardCandidatesService(query: DashboardFilterQuery): Promise<{
  candidates: AdminUserResponse[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  const { page = 1, limit = 8, cardFilter = "all", plan, search } = query;
  const { start, end } = getDateRange(query);

  const [allUsers] = await Promise.all([
    getAdminUsersService(),
  ]);

  let filtered = filterDashboardUsers(allUsers, query, start, end, true);
  const normalizedStatus = normalizeStatusFilter(query.status);

  const normalizedCard = String(cardFilter || "all").trim().toLowerCase();
  if (normalizedCard === "active") {
    filtered = filtered.filter((u) => matchesActivePlanCard(u, normalizedStatus));
  } else if (normalizedCard === "non-plan") {
    filtered = filtered.filter((u) => matchesNonPlanCard(u, normalizedStatus));
  } else if (normalizedCard === "suspended") {
    filtered = filtered.filter(isSuspendedUser);
  } else if (normalizedCard === "deleted") {
    filtered = filtered.filter(isDeletedUser);
  }

  const normalizedPlan = typeof plan === "string" ? plan.trim().toLowerCase() : "";
  if (normalizedPlan && normalizedPlan !== "all") {
    filtered = filtered.filter(
      (u) => String(u.plan || "").trim().toLowerCase() === normalizedPlan
    );
  }

  const normalizedSearch = typeof search === "string" ? search.trim().toLowerCase() : "";
  if (normalizedSearch) {
    filtered = filtered.filter(
      (u) =>
        u.name.toLowerCase().includes(normalizedSearch) ||
        u.email.toLowerCase().includes(normalizedSearch) ||
        u.id.toLowerCase().includes(normalizedSearch)
    );
  }

  const total = filtered.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const startIdx = (page - 1) * limit;
  const candidates = filtered.slice(startIdx, startIdx + limit);

  return {
    candidates,
    total,
    page,
    limit,
    totalPages,
  };
}

/**
 * Fetch candidates matching a specific KPI modal drill-down
 */
export async function getDashboardDrilldownService(
  type: "total" | "active" | "unsubscribed" | "suspended" | "deleted" | "interviews",
  query: DashboardFilterQuery
): Promise<AdminUserResponse[]> {
  const { start, end } = getDateRange(query);
  const [allUsers] = await Promise.all([
    getAdminUsersService(),
  ]);

  const filtered = filterDashboardUsers(allUsers, query, start, end, true);
  const normalizedStatus = normalizeStatusFilter(query.status);

  switch (type) {
    case "total":
      return filtered;
    case "active":
      return filtered.filter((u) => matchesActivePlanCard(u, normalizedStatus));
    case "unsubscribed":
      return filtered.filter((u) => matchesNonPlanCard(u, normalizedStatus));
    case "suspended":
      return filtered.filter(isSuspendedUser);
    case "deleted":
      return filtered.filter(isDeletedUser);
    case "interviews":
      return filtered.filter((u) => (u.mockCount || 0) > 0);
    default:
      return filtered;
  }
}
