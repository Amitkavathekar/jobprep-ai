"use client";

import React, { useState, useEffect, Suspense } from "react";
import { toast } from "sonner";
import { AdminUser, AdminScreen } from "@/types";
import {
  fetchAdminUsersApi,
  suspendUserApi,
  changeUserPlanApi,
  issueUserRefundApi,
  resetUserPasswordApi,
} from "@/services/adminUserService";
import { fetchPlansApi } from "@/services/planService";
import { PlanData } from "@/components/admin/PlanModal";
import { logAdminActivity } from "@/services/activityLogService";
import UserDirectory from "@/features/admin/components/UserDirectory";
import UserDetailView from "@/features/admin/components/UserDetailView";

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [plans, setPlans] = useState<PlanData[]>([]);
  const [selectedUserDetail, setSelectedUserDetail] = useState<AdminUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const activeAdminScreen: AdminScreen = "admin-users";

  const addAuditLog = (action: string, targetId: string, type: string = "User Action") => {
    logAdminActivity({
      action,
      target: `User ID: ${targetId}`,
      type,
    });
  };

  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        const [userData, planData] = await Promise.all([
          fetchAdminUsersApi(),
          fetchPlansApi(),
        ]);
        setUsers(userData);
        setPlans(planData);
      } catch (err) {
        console.error("Error loading users & plans from database:", err);
        toast.error("Failed to load candidate directory from database.");
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, []);

  const promptSuspendUser = async (user: AdminUser) => {
    const toastId = toast.loading(`Updating status for ${user.name}...`);
    try {
      const updated = await suspendUserApi(user.id);
      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? updated : u))
      );
      if (selectedUserDetail && selectedUserDetail.id === user.id) {
        setSelectedUserDetail(updated);
      }
      toast.success(`Account status for ${user.name} is now ${updated.status}`, { id: toastId });
      addAuditLog(
        `${updated.status === "Suspended" ? "Suspended" : "Activated"} candidate account ${user.email}`,
        user.id,
        "User Action"
      );
    } catch (err: any) {
      console.error("Failed to suspend user:", err);
      toast.error(err?.message || "Failed to update user status in database", { id: toastId });
    }
  };

  return (
    <div style={{ padding: "28px 32px", minHeight: "100%", background: "#0a0a1a", color: "#f8fafc" }}>
      {/* Page Header */}
      <div style={{ marginBottom: 24 }}>
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: "white" }}>
          👥 Candidate &amp; User Directory
        </h2>
        <p style={{ margin: "4px 0 0", fontSize: 13, color: "#94a3b8" }}>
          Manage registered candidate accounts, active subscriptions, payment adjustments, and security privileges.
        </p>
      </div>

      {isLoading ? (
        <div
          className="glass-card"
          style={{
            padding: 40,
            textAlign: "center",
            color: "#94a3b8",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
          }}
        >
          <div
            style={{
              width: 20,
              height: 20,
              border: "2px solid rgba(236, 72, 153, 0.3)",
              borderTopColor: "#ec4899",
              borderRadius: "50%",
              animation: "spin 1s linear infinite",
            }}
          />
          <span>Loading candidates from MongoDB database...</span>
        </div>
      ) : (
        /* 4. USERS: USER DIRECTORY & USER DETAIL VIEW */
        activeAdminScreen === 'admin-users' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {selectedUserDetail ? (
              <UserDetailView
                user={selectedUserDetail}
                plans={plans}
                onBack={() => setSelectedUserDetail(null)}
                onSuspend={promptSuspendUser}
                onChangePlan={async (usr, newPlan) => {
                  try {
                    const updated = await changeUserPlanApi(usr.id, newPlan);
                    setUsers((prev) =>
                      prev.map((u) => (u.id === usr.id ? updated : u))
                    );
                    setSelectedUserDetail({
                      ...selectedUserDetail,
                      ...updated,
                      plan: newPlan,
                    });
                    toast.success(`Plan updated to ${newPlan}`);
                    addAuditLog(`Changed plan of ${usr.name} to ${newPlan}`, usr.id, 'User Action');
                  } catch (err: any) {
                    console.error("Failed to change plan:", err);
                    toast.error(err?.message || "Failed to update plan in database");
                  }
                }}
                onIssueRefund={async (usr, amt) => {
                  try {
                    await issueUserRefundApi(usr.id, amt);
                    toast.success(`Refund of ${amt} issued to ${usr.name}`);
                    addAuditLog(`Issued refund of ${amt} to ${usr.name}`, usr.id, 'User Action');
                  } catch (err: any) {
                    console.error("Failed to issue refund:", err);
                    toast.error(err?.message || "Failed to issue refund in database");
                  }
                }}
                onResetPassword={async (usr) => {
                  try {
                    await resetUserPasswordApi(usr.id);
                    toast.success(`Password reset link emailed to ${usr.email}`);
                    addAuditLog(`Reset password for ${usr.name}`, usr.id, 'User Action');
                  } catch (err: any) {
                    console.error("Failed to reset password:", err);
                    toast.error(err?.message || "Failed to send reset link");
                  }
                }}
              />
            ) : (
              <Suspense
                fallback={
                  <div className="glass-card" style={{ padding: 40, textAlign: "center", color: "#94a3b8" }}>
                    Loading candidate directory...
                  </div>
                }
              >
                <UserDirectory
                  users={users}
                  plans={plans}
                  onSuspendUser={promptSuspendUser}
                  onChangePlan={async (usr, newPlan) => {
                    try {
                      const updated = await changeUserPlanApi(usr.id, newPlan);
                      setUsers((prev) =>
                        prev.map((u) => (u.id === usr.id ? updated : u))
                      );
                      toast.success(`Plan updated to ${newPlan}`);
                      addAuditLog(`Changed plan of ${usr.name} to ${newPlan}`, usr.id, 'User Action');
                    } catch (err: any) {
                      console.error("Failed to change plan:", err);
                      toast.error(err?.message || "Failed to update plan in database");
                    }
                  }}
                  onIssueRefund={async (usr, amt) => {
                    try {
                      await issueUserRefundApi(usr.id, amt);
                      toast.success(`Refund of ${amt} issued to ${usr.name}`);
                      addAuditLog(`Issued refund of ${amt} to ${usr.name}`, usr.id, 'User Action');
                    } catch (err: any) {
                      console.error("Failed to issue refund:", err);
                      toast.error(err?.message || "Failed to issue refund in database");
                    }
                  }}
                  onResetPassword={async (usr) => {
                    try {
                      await resetUserPasswordApi(usr.id);
                      toast.success(`Password reset link emailed to ${usr.email}`);
                      addAuditLog(`Reset password for ${usr.name}`, usr.id, 'User Action');
                    } catch (err: any) {
                      console.error("Failed to reset password:", err);
                      toast.error(err?.message || "Failed to send reset link");
                    }
                  }}
                />
              </Suspense>
            )}
          </div>
        )
      )}
    </div>
  );
}
