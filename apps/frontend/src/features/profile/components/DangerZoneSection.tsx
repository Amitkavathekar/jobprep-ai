"use client"

import { AlertTriangle, CheckCircle2, Clock, Power, ShieldAlert, Trash2, X, XCircle } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import ConfirmModal from "@/components/common/confirm-modal"
import type { AccountDeletionRequestItem } from "@/types"
import {
  fetchCurrentUserApi,
  getAccountDeletionStatusApi,
  getCachedUser,
  requestAccountDeletionApi,
  toggleAccountStatusApi,
} from "@/services/userService"

interface DangerZoneSectionProps {
  userId?: string
  panelClassName: string
}

export function DangerZoneSection({
  panelClassName,
}: DangerZoneSectionProps) {
  const [accountStatus, setAccountStatus] = useState<string>(
    () => getCachedUser()?.status || "Active"
  )
  const [isToggleModalOpen, setIsToggleModalOpen] = useState(false)
  const [isTogglingStatus, setIsTogglingStatus] = useState(false)

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [deletionReason, setDeletionReason] = useState("")
  const [isSubmittingDeletion, setIsSubmittingDeletion] = useState(false)
  const [actionError, setActionError] = useState("")

  const [isLoadingStatus, setIsLoadingStatus] = useState(true)
  const [deletionRequests, setDeletionRequests] = useState<AccountDeletionRequestItem[]>([])
  const [latestRequest, setLatestRequest] = useState<AccountDeletionRequestItem | null>(null)
  const [retentionUntil, setRetentionUntil] = useState<string | null>(null)

  const loadAccountAndDeletionState = useCallback(async () => {
    setIsLoadingStatus(true)
    try {
      const [profile, delState] = await Promise.all([
        fetchCurrentUserApi(),
        getAccountDeletionStatusApi().catch(() => null),
      ])
      if (profile?.status) {
        setAccountStatus(profile.status)
      }
      if (delState) {
        setAccountStatus(delState.accountStatus || profile?.status || "Active")
        setLatestRequest(delState.latestRequest || null)
        setDeletionRequests(Array.isArray(delState.requests) ? delState.requests : [])
        setRetentionUntil(delState.retentionUntil || null)
      }
    } catch (err) {
      console.warn("Could not fetch account deletion status:", err)
    } finally {
      setIsLoadingStatus(false)
    }
  }, [])

  useEffect(() => {
    loadAccountAndDeletionState()
  }, [loadAccountAndDeletionState])

  const isDeactivated = accountStatus === "Deactivated"
  const hasPendingDeletion = latestRequest?.status === "Pending"

  const handleToggleAccountStatus = async () => {
    try {
      setIsTogglingStatus(true)
      setActionError("")
      const nextAction = isDeactivated ? "reactivate" : "deactivate"
      const result = await toggleAccountStatusApi(nextAction)
      const updatedStatus = result?.data?.status || (isDeactivated ? "Active" : "Deactivated")
      setAccountStatus(updatedStatus)
      toast.success(
        result?.message ||
          (updatedStatus === "Deactivated"
            ? "Your account has been deactivated."
            : "Your account has been reactivated.")
      )
      setIsToggleModalOpen(false)
    } catch (error: unknown) {
      const apiMessage =
        (error as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Could not update account status. Please try again."
      setActionError(apiMessage)
      toast.error(apiMessage)
      setIsToggleModalOpen(false)
    } finally {
      setIsTogglingStatus(false)
    }
  }

  const handleSubmitDeletionRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      setIsSubmittingDeletion(true)
      setActionError("")
      const res = await requestAccountDeletionApi(deletionReason.trim())
      toast.success(
        res?.message ||
          "Account deletion request sent to Admin for approval."
      )
      setDeletionReason("")
      setIsDeleteModalOpen(false)
      await loadAccountAndDeletionState()
    } catch (error: unknown) {
      const apiMessage =
        (error as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "We couldn't submit your deletion request right now. Please try again."
      setActionError(apiMessage)
      toast.error(apiMessage)
    } finally {
      setIsSubmittingDeletion(false)
    }
  }

  return (
    <section className={`${panelClassName} border-red-500/40 bg-red-500/[0.05]`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <AlertTriangle
            aria-hidden="true"
            className="size-5 shrink-0 text-red-400"
          />
          <h2 className="text-base font-semibold text-red-400">Danger Zone</h2>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
            isDeactivated
              ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
              : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
          }`}
        >
          <span
            className={`size-2 rounded-full ${
              isDeactivated ? "bg-amber-400" : "bg-emerald-400"
            }`}
          />
          Account Status: {accountStatus}
        </span>
      </div>

      {/* Account Activation / Deactivation (Single toggle button) */}
      <div className="mt-4 flex flex-col gap-4 border-t border-red-500/20 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Account Activation &amp; Deactivation
          </h3>
          <p className="mt-1 text-sm text-slate-300/80">
            {isDeactivated
              ? "Your account is currently deactivated. Protected features are locked until you reactivate your account."
              : "Temporarily deactivate your account. While deactivated, protected features are disabled until you reactivate."}
          </p>
        </div>

        <button
          type="button"
          disabled={isTogglingStatus || accountStatus === "Deleted"}
          onClick={() => {
            setActionError("")
            setIsToggleModalOpen(true)
          }}
          className={`inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-lg border px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 sm:self-center ${
            isDeactivated
              ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 hover:text-emerald-200"
              : "border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 hover:text-amber-200"
          }`}
        >
          <Power aria-hidden="true" className="size-4" />
          {isDeactivated ? "Reactivate Account" : "Deactivate Account"}
        </button>
      </div>

      {/* Account Deletion Request (Admin Approval + 5-Year Soft Retention) */}
      <div className="flex flex-col gap-4 border-y border-red-500/20 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-red-200">Delete Account</h3>
          <p className="mt-1 text-sm text-red-200/75">
            Submit an account deletion request for Admin approval. Accounts are never erased
            immediately — once confirmed, access is disabled and data is securely retained for 5
            years.
          </p>
        </div>

        <button
          type="button"
          disabled={isSubmittingDeletion || hasPendingDeletion || accountStatus === "Deleted"}
          onClick={() => {
            setActionError("")
            setIsDeleteModalOpen(true)
          }}
          className="inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-lg border border-red-500/50 bg-red-500/15 px-4 py-2 text-sm font-semibold text-red-300 transition hover:bg-red-500/25 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-60 sm:self-center"
        >
          <Trash2 aria-hidden="true" className="size-4" />
          {hasPendingDeletion ? "Deletion Request Pending" : "Delete Account"}
        </button>
      </div>

      {actionError && (
        <p role="alert" className="mt-4 text-sm text-red-300">
          {actionError}
        </p>
      )}

      {/* Deletion Request Status & History (MongoDB-backed) */}
      {!isLoadingStatus && deletionRequests.length > 0 && (
        <div className="mt-5 rounded-xl border border-white/10 bg-black/25 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Account Deletion Request Status &amp; History
            </h4>
            {latestRequest && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  latestRequest.status === "Pending"
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                    : latestRequest.status === "Confirmed"
                    ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                    : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                }`}
              >
                {latestRequest.status === "Pending" ? (
                  <Clock aria-hidden="true" className="size-3.5" />
                ) : latestRequest.status === "Confirmed" ? (
                  <XCircle aria-hidden="true" className="size-3.5" />
                ) : (
                  <CheckCircle2 aria-hidden="true" className="size-3.5" />
                )}
                {latestRequest.status} ({latestRequest.requestId})
              </span>
            )}
          </div>

          {retentionUntil && (
            <p className="mt-2 text-xs text-slate-300">
              5-Year Data Retention Expiry:{" "}
              <span className="font-semibold text-white">
                {new Date(retentionUntil).toLocaleDateString()}
              </span>
            </p>
          )}

          <div className="mt-3 space-y-2.5">
            {deletionRequests.map((reqItem) => (
              <div
                key={reqItem.requestId}
                className="rounded-lg border border-white/[0.08] bg-white/[0.03] p-3 text-xs text-slate-300"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">
                    Request {reqItem.requestId}
                  </span>
                  <span className="text-slate-400">
                    Submitted {new Date(reqItem.requestedAt).toLocaleString()}
                  </span>
                </div>
                {reqItem.reason && (
                  <p className="mt-1 text-slate-300">
                    <span className="text-slate-400">Reason:</span> {reqItem.reason}
                  </p>
                )}
                {reqItem.adminNote && (
                  <p className="mt-1 text-slate-200">
                    <span className="text-slate-400">Admin Note:</span> {reqItem.adminNote}
                  </p>
                )}
                {Array.isArray(reqItem.history) && reqItem.history.length > 0 && (
                  <ul className="mt-2 space-y-1 border-t border-white/[0.06] pt-2 text-[11px] text-slate-400">
                    {reqItem.history.map((h, idx) => (
                      <li key={idx} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <strong className="text-slate-200">{h.status}:</strong> {h.action}
                        </span>
                        <span>{new Date(h.timestamp).toLocaleString()}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Deactivate / Reactivate Confirmation Modal */}
      <ConfirmModal
        isOpen={isToggleModalOpen}
        title={isDeactivated ? "Reactivate Account" : "Deactivate Account"}
        message={
          isDeactivated
            ? "Reactivate your account now to restore access to all JobPrep AI features?"
            : "Are you sure you want to deactivate your account?"
        }
        infoMessage={
          isDeactivated
            ? "Your profile, resumes, reports, and subscription access will be restored immediately."
            : "While deactivated, you will remain signed out of protected features until you reactivate your account from Danger Zone."
        }
        confirmText={isDeactivated ? "Reactivate Account" : "Deactivate Account"}
        cancelText="Cancel"
        isLoading={isTogglingStatus}
        onCancel={() => {
          if (!isTogglingStatus) {
            setIsToggleModalOpen(false)
          }
        }}
        onConfirm={handleToggleAccountStatus}
      />

      {/* Deletion Request Modal (Admin Approval Required) */}
      {isDeleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!isSubmittingDeletion) setIsDeleteModalOpen(false)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="deletion-request-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-red-500/30 bg-[#111127] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-red-500/30 bg-red-500/15 text-red-400">
                  <ShieldAlert aria-hidden="true" className="size-5" />
                </div>
                <div>
                  <h3
                    id="deletion-request-modal-title"
                    className="text-base font-bold text-white"
                  >
                    Request Account Deletion
                  </h3>
                  <p className="text-xs text-slate-400">
                    Requires Admin approval · 5-year retention policy
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSubmittingDeletion}
                onClick={() => setIsDeleteModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitDeletionRequest} className="mt-4 space-y-4">
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
                Submitting this request sends a notification to the Admin. Your account stays intact
                until reviewed. If confirmed by Admin, login access will be disabled, a confirmation
                email will be sent, and your data will be retained securely for 5 years.
              </div>

              <div>
                <label
                  htmlFor="deletion-reason-input"
                  className="mb-1.5 block text-xs font-medium text-slate-300"
                >
                  Reason for deletion (optional)
                </label>
                <textarea
                  id="deletion-reason-input"
                  rows={3}
                  maxLength={500}
                  value={deletionReason}
                  onChange={(e) => setDeletionReason(e.target.value)}
                  placeholder="Share why you want to delete your account..."
                  className="w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-red-400 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isSubmittingDeletion}
                  onClick={() => setIsDeleteModalOpen(false)}
                  className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingDeletion}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500 disabled:opacity-60"
                >
                  {isSubmittingDeletion ? "Submitting..." : "Submit Deletion Request"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  )
}
