"use client";

import React, { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import AdminMembershipScreen from "@/components/admin/AdminMembershipScreen";
import type { PlanData } from "@/components/admin/PlanModal";

const PlanModal = dynamic(
  () => import("@/components/admin/PlanModal"),
  { ssr: false }
);
import { ConfirmModal } from "@/components/common";
import { SquareSpin } from "@/components/ui/loader";
import { AdminUser, Coupon } from "@/types";
import { fetchCouponsApi } from "@/services/couponService";
import {
  fetchAdminUsersApi,
  suspendUserApi,
  issueUserRefundApi,
  resetUserPasswordApi,
} from "@/services/adminUserService";
import { logAdminActivity } from "@/services/activityLogService";
import {
  fetchPlansApi,
  createPlanApi,
  updatePlanApi,
  togglePlanStatusApi,
  deletePlanApi,
} from "@/services/planService";

export default function AdminPlansPage() {
  const [plans, setPlans] = useState<PlanData[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<PlanData | null>(null);
  const [planToDelete, setPlanToDelete] = useState<PlanData | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async (showLoader = true) => {
    if (showLoader) setIsLoading(true);
    try {
      const [dbPlans, dbCoupons, dbUsers] = await Promise.all([
        fetchPlansApi({ force: true }),
        fetchCouponsApi(),
        fetchAdminUsersApi({ force: true }).catch(() => []),
      ]);

      const activeCountByPlan = new Map<string, number>();
      for (const u of dbUsers) {
        if (u.status === "Active" && u.plan && u.plan !== "None") {
          const key = u.plan.trim().toLowerCase();
          activeCountByPlan.set(key, (activeCountByPlan.get(key) || 0) + 1);
        }
      }

      const plansWithRealSubscribers =
        dbUsers.length > 0
          ? dbPlans.map((p) => ({
              ...p,
              subscribersCount: activeCountByPlan.get(p.name.trim().toLowerCase()) || 0,
            }))
          : dbPlans;

      setPlans(plansWithRealSubscribers);
      setCoupons(dbCoupons);
      setUsers(dbUsers);
    } catch (err) {
      console.error("Error loading plans from database:", err);
      toast.error("Failed to load membership plans from database.");
    } finally {
      if (showLoader) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(true);
    const handleSync = () => {
      void loadData(false);
    };
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void loadData(false);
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
  }, [loadData]);

  const handleOpenAdd = () => {
    setEditingPlan(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (plan: PlanData) => {
    setEditingPlan(plan);
    setIsModalOpen(true);
  };

  const handleToggleStatus = async (plan: PlanData) => {
    const nextStatus = plan.status === "Active" ? "Draft" : "Active";
    // Optimistic UI update
    setPlans((prev) =>
      prev.map((p) => (p.id === plan.id ? { ...p, status: nextStatus } : p))
    );

    try {
      const updated = await togglePlanStatusApi(plan.id, nextStatus);
      setPlans((prev) =>
        prev.map((p) => (p.id === plan.id || p.id === updated.id ? updated : p))
      );
      await loadData(false);
      toast.success(`Plan "${plan.name}" status updated to ${nextStatus} in database.`);
    } catch (err) {
      console.error("Failed to toggle status in database:", err);
      toast.error("Failed to update plan status in database.");
      // Revert if error
      setPlans((prev) =>
        prev.map((p) => (p.id === plan.id ? { ...p, status: plan.status } : p))
      );
    }
  };

  const handleSavePlan = async (plan: PlanData): Promise<boolean> => {
    const toastId = toast.loading(
      editingPlan
        ? `Updating plan "${plan.name}" in database...`
        : `Creating plan "${plan.name}" in database...`
    );
    try {
      if (editingPlan) {
        const updated = await updatePlanApi(editingPlan.id, plan);
        const mergedUpdated: PlanData = {
          ...updated,
          subscribersCount: editingPlan.subscribersCount ?? updated.subscribersCount ?? 0,
        };
        setPlans((prev) =>
          prev.map((p) => (p.id === editingPlan.id || p.id === updated.id ? mergedUpdated : p))
        );
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("plans-updated"));
        }
        toast.success(`Plan "${plan.name}" saved successfully to database.`, { id: toastId });
      } else {
        const created = await createPlanApi(plan);
        setPlans((prev) => [...prev.filter((p) => p.id !== created.id), created]);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("plans-updated"));
        }
        toast.success(`New plan "${plan.name}" stored in database.`, { id: toastId });
      }
      await loadData(false);
      return true;
    } catch (err) {
      console.error("Failed to save plan in database:", err);
      toast.error("Error saving plan to database. Please check backend connection.", { id: toastId });
      return false;
    }
  };

  const handleConfirmDeletePlan = async () => {
    if (!planToDelete) return;
    setIsDeleting(true);
    try {
      await deletePlanApi(planToDelete.id);
      setPlans((prev) => prev.filter((p) => p.id !== planToDelete.id));
      await loadData(false);
      toast.success(`Plan "${planToDelete.name}" deleted from database.`);
      setPlanToDelete(null);
      setIsModalOpen(false);
      setEditingPlan(null);
    } catch (err) {
      console.error("Failed to delete plan from database:", err);
      toast.error("Error deleting plan from database. Please check backend connection.");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSuspendUser = async (user: AdminUser) => {
    const toastId = toast.loading(`Updating status for ${user.name}...`);
    try {
      const updated = await suspendUserApi(user.id);
      setUsers((prev) => prev.map((u) => (u.id === user.id ? updated : u)));
      await loadData(false);
      toast.success(`Account status for ${user.name} is now ${updated.status}`, { id: toastId });
      logAdminActivity({
        action: `${updated.status === "Suspended" ? "Suspended" : "Activated"} candidate account ${user.email}`,
        target: `User ID: ${user.id}`,
        type: "User Action",
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update user status in database";
      toast.error(msg, { id: toastId });
    }
  };

  const handleIssueRefund = async (user: AdminUser, amount: string) => {
    try {
      await issueUserRefundApi(user.id, amount);
      await loadData(false);
      toast.success(`Refund of ${amount} issued to ${user.name}`);
      logAdminActivity({
        action: `Issued refund of ${amount} to ${user.name}`,
        target: `User ID: ${user.id}`,
        type: "User Action",
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : `Failed to issue refund to ${user.name}`;
      toast.error(msg);
    }
  };

  const handleResetPassword = async (user: AdminUser) => {
    try {
      await resetUserPasswordApi(user.id);
      toast.success(`Password reset link emailed to ${user.email}`);
      logAdminActivity({
        action: `Reset password for ${user.name}`,
        target: `User ID: ${user.id}`,
        type: "User Action",
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : `Failed to send reset link to ${user.email}`;
      toast.error(msg);
    }
  };

  return (
    <div className="relative mx-auto min-h-full w-full max-w-7xl bg-[#0a0a1a] p-4 text-[#f8fafc] sm:p-6 lg:p-8 2xl:max-w-screen-2xl">
      {isLoading && (
        <div className="mb-3 flex items-center gap-2.5 text-xs text-slate-400">
          <SquareSpin size="sm" />
          <span>Loading plans...</span>
        </div>
      )}

      <AdminMembershipScreen
        plans={plans}
        coupons={coupons}
        users={users}
        onAddPlan={handleOpenAdd}
        onEditPlan={handleOpenEdit}
        onToggleStatus={handleToggleStatus}
        onDeletePlan={(plan) => setPlanToDelete(plan)}
        onSuspendUser={handleSuspendUser}
        onIssueRefund={handleIssueRefund}
        onResetPassword={handleResetPassword}
      />

      {isModalOpen && (
        <PlanModal
          key={editingPlan ? editingPlan.id : "new-plan"}
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setEditingPlan(null);
          }}
          onSave={handleSavePlan}
          onDelete={(plan) => setPlanToDelete(plan)}
          initialData={editingPlan}
        />
      )}

      <ConfirmModal
        isOpen={Boolean(planToDelete)}
        title={planToDelete ? `Delete Plan ${planToDelete.name}?` : ""}
        message={
          planToDelete
            ? `Are you sure you want to remove membership plan "${planToDelete.name}"?`
            : ""
        }
        infoMessage={
          planToDelete && (planToDelete.subscribersCount || 0) > 0
            ? `${planToDelete.subscribersCount} active ${
                planToDelete.subscribersCount === 1 ? "subscriber is" : "subscribers are"
              } currently on this plan.`
            : undefined
        }
        confirmText="Delete Plan"
        cancelText="Cancel"
        isLoading={isDeleting}
        onCancel={() => {
          if (!isDeleting) setPlanToDelete(null);
        }}
        onConfirm={handleConfirmDeletePlan}
      />
    </div>
  );
}
