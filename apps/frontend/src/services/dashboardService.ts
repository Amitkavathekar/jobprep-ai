import api from "@/lib/axios";
import { AdminUser } from "@/types";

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
  revenue?: number;
  revenueFormatted?: string;
}

export interface PlanDistributionItem extends PlanTierDistribution {
  key: string;
  name: string;
}

export interface PlanDistributionStats {
  totalWithPlan: number;
  plans?: PlanDistributionItem[];
  basic: PlanTierDistribution;
  plus: PlanTierDistribution;
  pro: PlanTierDistribution;
  elite: PlanTierDistribution;
  revenueFormatted: string;
}

export interface DashboardStats {
  totalUsers: number;
  totalUsersGrowth: string;
  activeSubscribers: number;
  conversionRate: string;
  freeOrExpiredUsers: number;
  suspendedUsers?: number;
  mocksCompleted: number;
  mocksGrowth: string;
  totalRevenue: string;
  yoyGrowth?: string;
  revenueChartData?: RevenueChartPoint[];
  planDistribution?: PlanDistributionStats;
}

export interface DashboardFilterParams {
  period?: "1 Week" | "1 Month" | "6 Months" | "1 Year" | "All Time" | "Custom" | string;
  startDate?: string;
  endDate?: string;
  status?: "All" | "Active" | "Suspended" | string;
  page?: number;
  limit?: number;
}

/**
 * Fetch dashboard overview aggregate metrics from MongoDB
 */
export async function fetchDashboardStatsApi(params?: DashboardFilterParams): Promise<DashboardStats | null> {
  try {
    const res = await api.get("/admin/dashboard/stats", { params });
    if (res.data?.success && res.data.data) {
      return res.data.data;
    }
  } catch (err) {
    console.error("Failed to fetch dashboard stats from database API:", err);
  }
  return null;
}

/**
 * Fetch paginated recent candidate registrations & subscriptions
 */
export async function fetchDashboardCandidatesApi(params?: DashboardFilterParams): Promise<{
  candidates: AdminUser[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  try {
    const res = await api.get("/admin/dashboard/candidates", { params });
    if (res.data?.success && res.data.data) {
      return res.data.data;
    }
  } catch (err) {
    console.error("Failed to fetch dashboard candidates from database API:", err);
  }
  return { candidates: [], total: 0, page: 1, limit: 8, totalPages: 1 };
}

/**
 * Fetch real candidate records for KPI modal drilldown
 */
export async function fetchDashboardDrilldownApi(
  type: "total" | "active" | "unsubscribed" | "suspended" | "interviews",
  params?: DashboardFilterParams
): Promise<AdminUser[]> {
  try {
    const res = await api.get("/admin/dashboard/drilldown", {
      params: { ...params, type },
    });
    if (res.data?.success && Array.isArray(res.data.data)) {
      return res.data.data;
    }
  } catch (err) {
    console.error(`Failed to fetch drilldown for ${type} from database API:`, err);
  }
  return [];
}
