"use client";

import React, { useState, useEffect, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AdminUser, AdminScreen, AccountDeletionRequestItem } from "@/types";
import {
  fetchAdminUsersApi,
  fetchDeletionRequestsApi,
  suspendUserApi,
  issueUserRefundApi,
  resetUserPasswordApi,
} from "@/services/adminUserService";
import { fetchPlansApi } from "@/services/planService";
import { PlanData } from "@/components/admin/PlanModal";
import { logAdminActivity } from "@/services/activityLogService";
import UserDirectory from "@/features/admin/components/UserDirectory";
import UserDetailView from "@/features/admin/components/UserDetailView";
import DeletionRequestsSection from "@/features/admin/components/DeletionRequestsSection";
import { SquareSpin } from "@/components/ui/loader";

export default function AdminUsersPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto min-h-full w-full max-w-7xl bg-[#0a0a1a] p-4 text-[#f8fafc] sm:p-6 lg:p-8 2xl:max-w-screen-2xl">
          <div className="glass-card p-10 text-center text-slate-400">
            <SquareSpin size="md" text="Loading candidates from MongoDB database..." />
          </div>
        </div>
      }
    >
      <AdminUsersPageContent />
    </Suspense>
  );
}

function AdminUsersPageContent() {
  const searchParams = useSearchParams();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [plans, setPlans] = useState<PlanData[]>([]);
  const [deletionRequests, setDeletionRequests] = useState<AccountDeletionRequestItem[]>([]);
  const [pendingDeletionCount, setPendingDeletionCount] = useState(0);
  const [activeTab, setActiveTab] = useState<"directory" | "deletion-requests">(() =>
    searchParams.get("tab") === "deletion-requests" ? "deletion-requests" : "directory"
  );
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

  const loadData = useCallback(async () => {
    try {
      const [userData, planData, delData] = await Promise.all([
        fetchAdminUsersApi({ force: true }),
        fetchPlansApi({ force: true }),
        fetchDeletionRequestsApi({ force: true }),
      ]);
      setUsers(userData);
      setPlans(planData);
      setDeletionRequests(delData.requests || []);
      setPendingDeletionCount(delData.pendingCount || 0);
      setSelectedUserDetail((prev) =>
        prev ? userData.find((u) => u.id === prev.id) || prev : null
      );
    } catch (err) {
      console.error("Error loading users & plans from database:", err);
      toast.error("Failed to load candidate directory from database.");
    }
  }, []);

  useEffect(() => {
    if (searchParams.get("tab") === "deletion-requests") {
      setSelectedUserDetail(null);
      setActiveTab("deletion-requests");
    } else if (searchParams.get("status")) {
      setSelectedUserDetail(null);
      setActiveTab("directory");
    }
  }, [searchParams]);

  useEffect(() => {
    setIsLoading(true);
    loadData().finally(() => setIsLoading(false));
  }, [loadData]);

  useEffect(() => {
    const handleRefresh = () => {
      loadData();
    };
    window.addEventListener("focus", handleRefresh);
    window.addEventListener("admin-deletion-requests-updated", handleRefresh);
    window.addEventListener("admin-users-updated", handleRefresh);
    return () => {
      window.removeEventListener("focus", handleRefresh);
      window.removeEventListener("admin-deletion-requests-updated", handleRefresh);
      window.removeEventListener("admin-users-updated", handleRefresh);
    };
  }, [loadData]);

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
      await loadData();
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
    <div className="mx-auto min-h-full w-full max-w-7xl bg-[#0a0a1a] p-4 text-[#f8fafc] sm:p-6 lg:p-8 2xl:max-w-screen-2xl">
      {/* Page Header */}
      <div style={{ marginBottom: 20 }} className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: "white" }}>
            👥 Candidate &amp; User Directory
          </h2>

        </div>

        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-1">
          <button
            type="button"
            onClick={() => setActiveTab("directory")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${activeTab === "directory"
                ? "bg-pink-500/20 text-pink-300 border border-pink-500/40"
                : "text-slate-300 hover:bg-white/5"
              }`}
          >
            All Candidates ({users.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedUserDetail(null);
              setActiveTab("deletion-requests");
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${activeTab === "deletion-requests"
                ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                : "text-slate-300 hover:bg-white/5"
              }`}
          >
            Deletion Requests
            {pendingDeletionCount > 0 && (
              <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {pendingDeletionCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div
          className="glass-card"
          style={{
            padding: 40,
            textAlign: "center",
            color: "#94a3b8",
          }}
        >
          <SquareSpin size="md" text="Loading candidates from MongoDB database..." />
        </div>
      ) : (
        /* 4. USERS: USER DIRECTORY & USER DETAIL VIEW */
        activeAdminScreen === 'admin-users' && (
          activeTab === "deletion-requests" ? (
            <DeletionRequestsSection
              requests={deletionRequests}
              onUpdated={loadData}
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {selectedUserDetail ? (
                <UserDetailView
                  user={selectedUserDetail}
                  deletionRequests={deletionRequests}
                  onDeletionUpdated={loadData}
                  onBack={() => setSelectedUserDetail(null)}
                  onSuspend={promptSuspendUser}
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
                      <SquareSpin size="md" text="Loading candidate directory..." />
                    </div>
                  }
                >
                  <UserDirectory
                    users={users}
                    plans={plans}
                    deletionRequests={deletionRequests}
                    onDeletionUpdated={loadData}
                    onSuspendUser={promptSuspendUser}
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
        )
      )}
    </div>
  );
}
