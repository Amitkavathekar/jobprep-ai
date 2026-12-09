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
        toast.success(
          res?.message ||
            `Confirmed deletion for ${request.userEmail} with 5-year data retention.`
        );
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
          <p className="mt-1 text-xs text-slate-400">
            Review pending deletion requests. Confirming applies soft deletion, disables login,
            notifies the user by email, and retains data securely for 5 years.
          </p>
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
                    {reqItem.retentionExpiresAt &&
                      ` · Retained Until: ${new Date(reqItem.retentionExpiresAt).toLocaleDateString()}`}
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

              {Array.isArray(reqItem.history) && reqItem.history.length > 0 && (
                <div className="mt-3 border-t border-white/[0.06] pt-2.5">
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Audit &amp; Confirmation History
                  </div>
                  <ul className="space-y-1 text-[11px] text-slate-300">
                    {reqItem.history.map((entry, idx) => (
                      <li key={idx} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <span className="font-semibold text-white">{entry.status}</span> —{" "}
                          {entry.action}
                          {entry.actorLabel ? ` (${entry.actorLabel})` : ""}
                        </span>
                        <span className="text-slate-400">
                          {new Date(entry.timestamp).toLocaleString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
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

            <form onSubmit={handleReviewSubmit} className="mt-4 space-y-4">
              <p className="text-xs leading-relaxed text-slate-300">
                {selectedAction.mode === "confirm"
                  ? "This will soft-delete the user's account, block future sign-ins, send a confirmation email to their registered address, and securely retain their records in the database for 5 years."
                  : "This will reject the deletion request, keep the user's account active, and notify the user immediately via website notification and email."}
              </p>

              <div>
                <label
                  htmlFor="admin-deletion-note"
                  className="mb-1.5 block text-xs font-medium text-slate-300"
                >
                  Admin Note (optional)
                </label>
                <textarea
                  id="admin-deletion-note"
                  rows={3}
                  maxLength={500}
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                  placeholder={
                    selectedAction.mode === "confirm"
                      ? "e.g., Confirmed per user GDPR / privacy request..."
                      : "e.g., Account retained as requested..."
                  }
                  className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-pink-400 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setSelectedAction(null)}
                  className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-60 ${
                    selectedAction.mode === "confirm"
                      ? "bg-rose-600 hover:bg-rose-500"
                      : "bg-emerald-600 hover:bg-emerald-500"
                  }`}
                >
                  {isSubmitting
                    ? "Processing..."
                    : selectedAction.mode === "confirm"
                    ? "Confirm Soft Deletion"
                    : "Reject & Keep Active"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
