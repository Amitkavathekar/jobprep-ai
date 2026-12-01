"use client";

import React, { useState, useEffect } from "react";
import AdminMembershipScreen from "@/components/admin/AdminMembershipScreen";
import PlanModal, { PlanData } from "@/components/admin/PlanModal";
import { ConfirmModal } from "@/components/common";
import { Coupon } from "@/types";
import { fetchCouponsApi } from "@/services/couponService";
import { fetchAdminUsersApi } from "@/services/adminUserService";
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
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<PlanData | null>(null);
  const [planToDelete, setPlanToDelete] = useState<PlanData | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        const [dbPlans, dbCoupons, dbUsers] = await Promise.all([
          fetchPlansApi(),
          fetchCouponsApi(),
          fetchAdminUsersApi().catch(() => []),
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
      } catch (err) {
        console.error("Error loading plans from database:", err);
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
  }, []);

  const showNotification = (msg: string) => {
    setSaveStatus(msg);
    setTimeout(() => {
      setSaveStatus((current) => (current === msg ? null : current));
    }, 3500);
  };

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
      showNotification(`Plan "${plan.name}" status updated to ${nextStatus} in database.`);
    } catch (err) {
      console.error("Failed to toggle status in database:", err);
      // Revert if error
      setPlans((prev) =>
        prev.map((p) => (p.id === plan.id ? { ...p, status: plan.status } : p))
      );
    }
  };

  const handleSavePlan = async (plan: PlanData) => {
    try {
      if (editingPlan) {
        showNotification(`Updating plan "${plan.name}" in database...`);
        const updated = await updatePlanApi(editingPlan.id, plan);
        setPlans((prev) =>
          prev.map((p) => (p.id === editingPlan.id || p.id === updated.id ? updated : p))
        );
        showNotification(`Plan "${plan.name}" saved successfully to database.`);
      } else {
        showNotification(`Creating plan "${plan.name}" in database...`);
        const created = await createPlanApi(plan);
        setPlans((prev) => [...prev.filter((p) => p.id !== created.id), created]);
        showNotification(`New plan "${plan.name}" stored in database.`);
      }
    } catch (err) {
      console.error("Failed to save plan in database:", err);
      showNotification("Error saving plan to database. Please check backend connection.");
    }
  };

  const handleConfirmDeletePlan = async () => {
    if (!planToDelete) return;
    setIsDeleting(true);
    try {
      await deletePlanApi(planToDelete.id);
      setPlans((prev) => prev.filter((p) => p.id !== planToDelete.id));
      showNotification(`Plan "${planToDelete.name}" deleted from database.`);
      setPlanToDelete(null);
    } catch (err) {
      console.error("Failed to delete plan from database:", err);
      showNotification("Error deleting plan from database. Please check backend connection.");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div style={{ padding: "28px 32px", minHeight: "100%", background: "#0a0a1a", color: "#f8fafc", position: "relative" }}>
      {/* Database status toast */}
      {saveStatus && (
        <div
          style={{
            position: "fixed",
            top: 24,
            right: 24,
            zIndex: 99999,
            background: "linear-gradient(135deg, #10b981, #059669)",
            color: "#ffffff",
            padding: "10px 18px",
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 600,
            boxShadow: "0 10px 25px rgba(0, 0, 0, 0.5)",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <span>💾</span>
          <span>{saveStatus}</span>
        </div>
      )}

      {isLoading && (
        <div style={{ color: "#94a3b8", fontSize: 12, marginBottom: 12 }}>
          Loading plans...
        </div>
      )}

      <AdminMembershipScreen
        plans={plans}
        coupons={coupons}
        onAddPlan={handleOpenAdd}
        onEditPlan={handleOpenEdit}
        onToggleStatus={handleToggleStatus}
        onDeletePlan={(plan) => setPlanToDelete(plan)}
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
