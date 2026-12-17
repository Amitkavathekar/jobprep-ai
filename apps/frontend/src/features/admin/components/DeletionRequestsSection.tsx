"use client";

import React, { useState } from "react";
import { CheckCircle2, Clock, RotateCcw, XCircle } from "lucide-react";
import type { AccountDeletionRequestItem } from "@/types";

interface DeletionRequestsSectionProps {
  requests: AccountDeletionRequestItem[];
}

type HistoryFilter = "All" | "Pending" | "Recovered" | "Confirmed";

export default function DeletionRequestsSection({
  requests,
}: DeletionRequestsSectionProps) {
  const [statusFilter, setStatusFilter] = useState<HistoryFilter>("All");

  const filteredRequests = requests.filter((item) =>
    statusFilter === "All" ? true : item.status === statusFilter
  );

  const pendingCount = requests.filter((r) => r.status === "Pending").length;
  const recoveredCount = requests.filter((r) => r.status === "Recovered").length;
  const deletedCount = requests.filter((r) => r.status === "Confirmed").length;

  const filterTabs: Array<{ key: HistoryFilter; label: string; count?: number }> = [
    { key: "All", label: "All", count: requests.length },
    { key: "Pending", label: "Pending Auto-Deletion", count: pendingCount },
    { key: "Recovered", label: "Recovered", count: recoveredCount },
    { key: "Confirmed", label: "Permanently Deleted", count: deletedCount },
  ];

  return (
    <div className="glass-card" style={{ padding: 22 }}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-white">
            Account Deletion &amp; Recovery History
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Users who request deletion enter a 30-day recovery window. Accounts not recovered within 30 days are automatically permanently deleted.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {filterTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === tab.key
                  ? "border-pink-500/50 bg-pink-500/20 text-pink-300"
                  : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
              }`}
            >
              {tab.label}
              {typeof tab.count === "number" && tab.count > 0 ? ` (${tab.count})` : ""}
            </button>
          ))}
        </div>
      </div>

      {filteredRequests.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-8 text-center text-sm text-slate-400">
          No account deletion history records matching the selected filter.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRequests.map((reqItem) => {
            const badgeConfig =
              reqItem.status === "Pending"
                ? {
                    style: "border-amber-500/40 bg-amber-500/15 text-amber-300",
                    label: "Pending Auto-Deletion (30-Day Grace)",
                    Icon: Clock,
                  }
                : reqItem.status === "Recovered"
                ? {
                    style: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
                    label: "Recovered by User",
                    Icon: RotateCcw,
                  }
                : reqItem.status === "Confirmed"
                ? {
                    style: "border-rose-500/40 bg-rose-500/15 text-rose-300",
                    label: "Permanently Deleted",
                    Icon: XCircle,
                  }
                : {
                    style: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
                    label: reqItem.status,
                    Icon: CheckCircle2,
                  };
            const StatusIcon = badgeConfig.Icon;

            return (
              <div
                key={reqItem.requestId}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-4"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-200">
                      {reqItem.requestId}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeConfig.style}`}
                    >
                      <StatusIcon aria-hidden="true" className="size-3" />
                      {badgeConfig.label}
                    </span>
                  </div>

                  <div className="text-sm font-semibold text-white">
                    {reqItem.userName}{" "}
                    <span className="font-normal text-slate-400">({reqItem.userEmail})</span>
                  </div>

                  <p className="text-xs text-slate-400">
                    Requested: {new Date(reqItem.requestedAt).toLocaleString()}
                    {reqItem.status === "Pending" && reqItem.scheduledDeletionAt && (
                      <>
                        {" · "}
                        <span className="text-amber-300">
                          Auto-Deletes On:{" "}
                          {new Date(reqItem.scheduledDeletionAt).toLocaleDateString()}
                        </span>
                      </>
                    )}
                    {reqItem.status === "Recovered" && reqItem.reviewedAt && (
                      <>
                        {" · "}
                        <span className="text-cyan-300">
                          Recovered: {new Date(reqItem.reviewedAt).toLocaleString()}
                        </span>
                      </>
                    )}
                    {reqItem.status === "Confirmed" && reqItem.reviewedAt && (
                      <>
                        {" · "}
                        <span className="text-rose-300">
                          Permanently Deleted: {new Date(reqItem.reviewedAt).toLocaleString()}
                        </span>
                      </>
                    )}
                  </p>

                  {reqItem.status === "Confirmed" && reqItem.retentionExpiresAt && (
                    <p className="text-[11px] text-slate-400">
                      Legal Financial/Audit Retention Until:{" "}
                      {new Date(reqItem.retentionExpiresAt).toLocaleDateString()}
                    </p>
                  )}

                  {reqItem.reason && (
                    <p className="text-xs text-slate-300">
                      <span className="text-slate-400">User Reason:</span> {reqItem.reason}
                    </p>
                  )}

                  {reqItem.archivedSnapshot && (
                    <p className="text-[11px] text-slate-400">
                      Records at Request: {reqItem.archivedSnapshot.resumeCount ?? 0} Resumes ·{" "}
                      {reqItem.archivedSnapshot.atsCount ?? 0} ATS Reports ·{" "}
                      {reqItem.archivedSnapshot.mockCount ?? 0} Mock Interviews
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
