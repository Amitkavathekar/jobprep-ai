import api from "@/lib/axios";
import { PlanData } from "@/components/admin/PlanModal";
import { logAdminActivity } from "./activityLogService";

// In-memory cache for fast synchronous access fetched dynamically from MongoDB database
let inMemoryPlans: PlanData[] = [];
let inMemoryPlansFetchedAt = 0;
let inflightPlansRequest: Promise<PlanData[]> | null = null;
const PLANS_CLIENT_CACHE_TTL_MS = 15_000;

function invalidateClientPlansCache(): void {
  inMemoryPlansFetchedAt = 0;
  inflightPlansRequest = null;
}

function notifyPlansUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("plans-updated"));
  }
}

// Clean up any legacy localStorage entry so plans are never stored in localStorage
if (typeof window !== "undefined") {
  try {
    localStorage.removeItem("jobprep_admin_plans");
  } catch {}
}

/**
 * Fetch all membership plans directly from the MongoDB database via backend API
 */
export async function fetchPlansApi(options?: { force?: boolean }): Promise<PlanData[]> {
  if (
    !options?.force &&
    inMemoryPlans.length > 0 &&
    Date.now() - inMemoryPlansFetchedAt < PLANS_CLIENT_CACHE_TTL_MS
  ) {
    return inMemoryPlans;
  }

  if (!options?.force && inflightPlansRequest) {
    return inflightPlansRequest;
  }

  inflightPlansRequest = (async () => {
    try {
      const res = await api.get("/admin/plans");
      if (res.data?.success && Array.isArray(res.data.data) && res.data.data.length > 0) {
        inMemoryPlans = res.data.data;
        inMemoryPlansFetchedAt = Date.now();
        return inMemoryPlans;
      }
    } catch {
      try {
        // Fallback to subscriptions endpoint
        const subRes = await api.get("/subscriptions/plans");
        if (subRes.data?.success && Array.isArray(subRes.data.data) && subRes.data.data.length > 0) {
          inMemoryPlans = subRes.data.data;
          inMemoryPlansFetchedAt = Date.now();
          return inMemoryPlans;
        }
      } catch (fallbackErr) {
        console.warn("Could not fetch plans from database, using cached plans:", fallbackErr);
      }
    }

    return inMemoryPlans;
  })().finally(() => {
    inflightPlansRequest = null;
  });

  return inflightPlansRequest;
}

/**
 * Create a new membership plan directly in the MongoDB database
 */
export async function createPlanApi(plan: PlanData): Promise<PlanData> {
  let createdPlan: PlanData = { ...plan };

  const res = await api.post("/admin/plans", plan);
  if (res.data?.success && res.data.data) {
    createdPlan = res.data.data;
  }

  // Update in-memory cache (NOT localStorage)
  inMemoryPlans = [...inMemoryPlans.filter((p) => p.id !== createdPlan.id), createdPlan];
  inMemoryPlansFetchedAt = Date.now();
  notifyPlansUpdated();

  logAdminActivity({
    action: `Added new membership plan "${createdPlan.name}" (₹${createdPlan.priceINR} / ${createdPlan.duration})`,
    target: `Plan: ${createdPlan.name}`,
    type: "Pricing",
  });

  return createdPlan;
}

/**
 * Update a membership plan directly in the MongoDB database
 */
export async function updatePlanApi(id: string, updates: Partial<PlanData>): Promise<PlanData> {
  let updatedPlan: PlanData = {
    ...(inMemoryPlans.find((p) => p.id === id) || ({} as PlanData)),
    ...updates,
    id,
  };

  const res = await api.put(`/admin/plans/${id}`, updates);
  if (res.data?.success && res.data.data) {
    updatedPlan = res.data.data;
  }

  // Update in-memory cache (NOT localStorage)
  inMemoryPlans = inMemoryPlans.map((p) => (p.id === id ? updatedPlan : p));
  inMemoryPlansFetchedAt = Date.now();
  notifyPlansUpdated();

  logAdminActivity({
    action: `Updated membership plan "${updatedPlan.name || id}" (Price set to ₹${updatedPlan.priceINR})`,
    target: `Plan: ${updatedPlan.name || id}`,
    type: "Pricing",
  });

  return updatedPlan;
}

/**
 * Toggle plan status (Active <-> Draft) directly in the database
 */
export async function togglePlanStatusApi(id: string, nextStatus?: string): Promise<PlanData> {
  const current = inMemoryPlans.find((p) => p.id === id);
  const statusToSet = nextStatus || (current?.status === "Active" ? "Draft" : "Active");

  const res = await api.patch(`/admin/plans/${id}/status`, { status: statusToSet });
  if (res.data?.success && res.data.data) {
    const updated = res.data.data;
    inMemoryPlans = inMemoryPlans.map((p) => (p.id === id ? updated : p));
    inMemoryPlansFetchedAt = Date.now();
    notifyPlansUpdated();
    return updated;
  }
  throw new Error(res.data?.message || "Failed to update plan status");
}

/**
 * Delete a membership plan from the database
 */
export async function deletePlanApi(id: string): Promise<boolean> {
  await api.delete(`/admin/plans/${id}`);

  const planToDelete = inMemoryPlans.find((p) => p.id === id);
  inMemoryPlans = inMemoryPlans.filter((p) => p.id !== id);
  invalidateClientPlansCache();
  notifyPlansUpdated();

  logAdminActivity({
    action: `Deleted membership plan "${planToDelete?.name || id}"`,
    target: `Plan: ${planToDelete?.name || id}`,
    type: "Pricing",
  });

  return true;
}

// In-memory backward-compatible helper methods (strictly without localStorage)
export function getStoredPlans(): PlanData[] {
  return inMemoryPlans;
}

export function saveStoredPlans(plans: PlanData[]): void {
  inMemoryPlans = plans;
}

export function createPlan(plan: PlanData): PlanData {
  const newPlan: PlanData = {
    ...plan,
    id: plan.id || `plan-${Date.now()}`,
  };
  inMemoryPlans = [...inMemoryPlans, newPlan];
  // Persist asynchronously in database
  createPlanApi(newPlan).catch(() => {});
  return newPlan;
}

export function updatePlan(id: string, updates: Partial<PlanData>): PlanData | null {
  const existing = inMemoryPlans.find((p) => p.id === id);
  if (!existing) return null;

  const updatedPlan: PlanData = { ...existing, ...updates };
  inMemoryPlans = inMemoryPlans.map((p) => (p.id === id ? updatedPlan : p));
  // Persist asynchronously in database
  updatePlanApi(id, updates).catch(() => {});
  return updatedPlan;
}

export function deletePlan(id: string): boolean {
  inMemoryPlans = inMemoryPlans.filter((p) => p.id !== id);
  // Persist asynchronously in database
  deletePlanApi(id).catch(() => {});
  return true;
}
