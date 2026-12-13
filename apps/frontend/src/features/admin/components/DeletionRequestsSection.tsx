"use client";

import React, { useState } from "react";
import { CheckCircle2, Clock, ShieldAlert, X, XCircle } from "lucide-react";
import { toast } from "sonner";
import type { AccountDeletionRequestItem } from "@/types";
import {
  confirmDeletionRequestApi,
  rejectDeletionRequestApi,
} from "@/services/adminUserService";

interface DeletionRequestsSectionProps {
  requests: AccountDeletionRequestItem[];
  onUpdated: () => void | Promise<void>;
}

export default function DeletionRequestsSection({
  requests,
  onUpdated,
}: DeletionRequestsSectionProps) {
  const [statusFilter, setStatusFilter] = useState<"All" | "Pending" | "Confirmed" | "Rejected">("All");
  const [selectedAction, setSelectedAction] = useState<{
    mode: "confirm" | "reject";
    request: AccountDeletionRequestItem;
  } | null>(null);
  const [adminNote, setAdminNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const filteredRequests = requests.filter((item) =>
    statusFilter === "All" ? true : item.status === statusFilter
  );

  const pendingCount = requests.filter((r) => r.status === "Pending").length;

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAction) return;

    const { mode, request } = selectedAction;
    try {
      setIsSubmitting(true);
      if (mode === "confirm") {
        const res = await confirmDeletionRequestApi(request.requestId, adminNote.trim());
        if (res?.data?.confirmationEmailSent === false) {
          toast.warning(
            res?.message ||
              `Deleted account for ${request.userEmail}, but confirmation email could not be sent.`
          );
        } else {
          toast.success(
            res?.message ||
              `Account deleted for ${request.userEmail} and confirmation email sent.`
          );
        }
      } else {
        const res = await rejectDeletionRequestApi(request.requestId, adminNote.trim());
        toast.success(
          res?.message ||
            `Rejected deletion request for ${request.userEmail}; account kept active.`
        );
      }
      setSelectedAction(null);
      setAdminNote("");
      await onUpdated();
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Failed to process account deletion request.";
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="glass-card" style={{ padding: 22 }}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-white">
            Account Deletion Requests &amp; 5-Year Retention History
          </h3>
          
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(["All", "Pending", "Confirmed", "Rejected"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === tab
                  ? "border-pink-500/50 bg-pink-500/20 text-pink-300"
                  : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
              }`}
            >
              {tab}
              {tab === "Pending" && pendingCount > 0 ? ` (${pendingCount})` : ""}
            </button>
          ))}
        </div>
      </div>

      {filteredRequests.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-8 text-center text-sm text-slate-400">
          No account deletion requests matching the selected filter.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRequests.map((reqItem) => (
            <div
              key={reqItem.requestId}
              className="rounded-xl border border-white/10 bg-white/[0.03] p-4"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-200">
                      {reqItem.requestId}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        reqItem.status === "Pending"
                          ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                          : reqItem.status === "Confirmed"
                          ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                          : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      {reqItem.status === "Pending" ? (
                        <Clock aria-hidden="true" className="size-3" />
                      ) : reqItem.status === "Confirmed" ? (
                        <XCircle aria-hidden="true" className="size-3" />
                      ) : (
                        <CheckCircle2 aria-hidden="true" className="size-3" />
                      )}
                      {reqItem.status}
                    </span>
                  </div>

                  <div className="text-sm font-semibold text-white">
                    {reqItem.userName}{" "}
                    <span className="font-normal text-slate-400">({reqItem.userEmail})</span>
                  </div>

                  <p className="text-xs text-slate-400">
                    Requested: {new Date(reqItem.requestedAt).toLocaleString()}
                    {reqItem.reviewedAt &&
                      ` · Reviewed: ${new Date(reqItem.reviewedAt).toLocaleString()}`}
                    
                  </p>

                  {reqItem.reason && (
                    <p className="text-xs text-slate-300">
                      <span className="text-slate-400">User Reason:</span> {reqItem.reason}
                    </p>
                  )}

                  {reqItem.archivedSnapshot && (
                    <p className="text-[11px] text-slate-400">
                      Records Preserved: {reqItem.archivedSnapshot.resumeCount ?? 0} Resumes ·{" "}
                      {reqItem.archivedSnapshot.atsCount ?? 0} ATS Reports ·{" "}
                      {reqItem.archivedSnapshot.mockCount ?? 0} Mock Interviews
                    </p>
                  )}

                  {reqItem.adminNote && (
                    <p className="text-xs text-slate-200">
                      <span className="text-slate-400">Admin Note:</span> {reqItem.adminNote}
                    </p>
                  )}
                </div>

                {reqItem.status === "Pending" && (
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAdminNote("");
                        setSelectedAction({ mode: "confirm", request: reqItem });
                      }}
                      className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/25"
                    >
                      Confirm Deletion
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdminNote("");
                        setSelectedAction({ mode: "reject", request: reqItem });
                      }}
                      className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
                    >
                      Reject Request
                    </button>
                  </div>
                )}
              </div>

              
            </div>
          ))}
        </div>
      )}

      {selectedAction && (
        <div
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!isSubmitting) setSelectedAction(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#111127] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`flex size-10 shrink-0 items-center justify-center rounded-full border ${
                    selectedAction.mode === "confirm"
                      ? "border-rose-500/35 bg-rose-500/15 text-rose-300"
                      : "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  <ShieldAlert aria-hidden="true" className="size-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-white">
                    {selectedAction.mode === "confirm"
                      ? "Confirm Account Deletion"
                      : "Reject Deletion Request"}
                  </h4>
                  <p className="text-xs text-slate-400">
                    {selectedAction.request.userName} ({selectedAction.request.userEmail})
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setSelectedAction(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>

          </section>
        </div>
      )}
    </div>
  );
}
