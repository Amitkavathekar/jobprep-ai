"use client"

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  Mail,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import type { AccountDeletionRequestItem } from "@/types"
import { clearAuthSession } from "@/lib/auth"
import {
  deleteMyAccountApi,
  fetchCurrentUserApi,
  getAccountDeletionStatusApi,
  getCachedUser,
  sendAccountDeletionOtpApi,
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
  const [hasPassword, setHasPassword] = useState<boolean>(
    () => Boolean(getCachedUser()?.hasPassword ?? true)
  )

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [verificationMethod, setVerificationMethod] = useState<"password" | "otp">("password")
  const [passwordInput, setPasswordInput] = useState("")
  const [otpInput, setOtpInput] = useState("")
  const [otpSent, setOtpSent] = useState(false)
  const [sendingOtp, setSendingOtp] = useState(false)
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
      if (typeof profile?.hasPassword === "boolean") {
        setHasPassword(profile.hasPassword)
        if (!profile.hasPassword) {
          setVerificationMethod("otp")
        }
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

  const hasPendingDeletion =
    accountStatus === "DELETION_PENDING" || latestRequest?.status === "Pending"

  useEffect(() => {
    if (!hasPendingDeletion) return
    const handleFocus = () => {
      loadAccountAndDeletionState()
    }
    window.addEventListener("focus", handleFocus)
    return () => {
      window.removeEventListener("focus", handleFocus)
    }
  }, [hasPendingDeletion, loadAccountAndDeletionState])

  const handleSendDeletionOtp = async () => {
    try {
      setSendingOtp(true)
      setActionError("")
      const res = await sendAccountDeletionOtpApi()
      setOtpSent(true)
      toast.success(res?.message || "Verification OTP sent to your email.")
    } catch (error: unknown) {
      const msg =
        (error as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to send verification OTP."
      setActionError(msg)
      toast.error(msg)
    } finally {
      setSendingOtp(false)
    }
  }

  const handleSubmitDeletionRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    if (verificationMethod === "password" && !passwordInput) {
      const msg = "Please enter your current password to confirm."
      setActionError(msg)
      toast.warning(msg)
      return
    }
    if (verificationMethod === "otp" && otpInput.trim().length < 6) {
      const msg = "Please enter the 6-digit email OTP code."
      setActionError(msg)
      toast.warning(msg)
      return
    }

    try {
      setIsSubmittingDeletion(true)
      setActionError("")
      const res = await deleteMyAccountApi({
        verificationMethod,
        password: verificationMethod === "password" ? passwordInput : undefined,
        otp: verificationMethod === "otp" ? otpInput.trim() : undefined,
        reason: deletionReason.trim(),
      })

      toast.success(
        res?.message ||
          "Your account is scheduled for permanent deletion in 30 days. Signing out..."
      )
      setIsDeleteModalOpen(false)
      clearAuthSession()
      try {
        localStorage.clear()
        sessionStorage.clear()
      } catch {}
      window.location.assign("/login")
    } catch (error: unknown) {
      const apiMessage =
        (error as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "We couldn't verify and schedule account deletion right now."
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
      </div>

      {/* Delete My Account (Immediate DELETION_PENDING + 30-day recovery window) */}
      <div className="mt-4 flex flex-col gap-4 border-y border-red-500/20 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-red-200">Delete My Account</h3>
          <p className="mt-1 text-sm text-red-200/75">
            Permanently delete your account with a 30-day recovery window before permanent removal.
          </p>
        </div>

        <button
          type="button"
          disabled={isSubmittingDeletion || hasPendingDeletion || accountStatus === "Deleted" || accountStatus === "DELETED"}
          onClick={() => {
            setActionError("")
            setPasswordInput("")
            setOtpInput("")
            setOtpSent(false)
            setVerificationMethod(hasPassword ? "password" : "otp")
            setIsDeleteModalOpen(true)
          }}
          className="inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-lg border border-red-500/50 bg-red-500/15 px-4 py-2 text-sm font-semibold text-red-300 transition hover:bg-red-500/25 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-60 sm:self-center"
        >
          <Trash2 aria-hidden="true" className="size-4" />
          {hasPendingDeletion ? "Deletion Scheduled" : "Delete My Account"}
        </button>
      </div>

      {actionError && !isDeleteModalOpen && (
        <p role="alert" className="mt-4 text-sm text-red-300">
          {actionError}
        </p>
      )}

      {/* Deletion Request Status & History (MongoDB-backed) */}
      {!isLoadingStatus && deletionRequests.length > 0 && (
        <div className="mt-5 rounded-xl border border-white/10 bg-black/25 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Account Deletion Status &amp; History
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
              Retention Expiry:{" "}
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
                    <span className="text-slate-400">Note:</span> {reqItem.adminNote}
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

      {/* Delete My Account Confirmation Modal with Password / Email OTP Verification */}
      {isDeleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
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
                    Delete My Account
                  </h3>
                  <p className="text-xs text-slate-400">
                    30-day recovery window · Immediate sign-out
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
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200">
                <p className="font-semibold text-red-300">Warning — Please read carefully:</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-red-200/90">
                  <li>Your account will immediately enter <strong>DELETION_PENDING</strong> and all active sessions will be logged out.</li>
                  <li>You have <strong>30 days</strong> to restore your account via &quot;Recover My Account&quot; on the sign-in page.</li>
                  <li>After 30 days, personal resumes and analyses are permanently deleted (financial/audit records retained where required by law).</li>
                </ul>
              </div>

              {/* Verification Method Toggle */}
              <div>
                <span className="mb-1.5 block text-xs font-medium text-slate-300">
                  Verify Your Identity
                </span>
                <div className="flex gap-1.5 rounded-lg bg-white/[0.04] p-1">
                  {hasPassword && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionError("")
                        setVerificationMethod("password")
                      }}
                      className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition ${
                        verificationMethod === "password"
                          ? "bg-red-500/25 text-red-200 border border-red-500/40"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      <KeyRound className="size-3.5" />
                      Password
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setActionError("")
                      setVerificationMethod("otp")
                    }}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition ${
                      verificationMethod === "otp"
                        ? "bg-red-500/25 text-red-200 border border-red-500/40"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    <Mail className="size-3.5" />
                    Email OTP
                  </button>
                </div>
              </div>

              {verificationMethod === "password" ? (
                <div>
                  <label
                    htmlFor="deletion-password-input"
                    className="mb-1.5 block text-xs font-medium text-slate-300"
                  >
                    Current Password
                  </label>
                  <input
                    id="deletion-password-input"
                    type="password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter your password"
                    required
                    className="w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-red-400 focus:outline-none"
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="deletion-otp-input"
                      className="text-xs font-medium text-slate-300"
                    >
                      6-Digit Email Verification Code
                    </label>
                    <button
                      type="button"
                      disabled={sendingOtp}
                      onClick={handleSendDeletionOtp}
                      className="rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-60"
                    >
                      {sendingOtp ? "Sending..." : otpSent ? "Resend OTP" : "Send OTP"}
                    </button>
                  </div>
                  <input
                    id="deletion-otp-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ""))}
                    placeholder="Enter 6-digit OTP code"
                    required
                    className="w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm tracking-widest text-white placeholder:text-slate-500 focus:border-red-400 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="deletion-reason-input"
                  className="mb-1.5 block text-xs font-medium text-slate-300"
                >
                  Reason for deletion (optional)
                </label>
                <textarea
                  id="deletion-reason-input"
                  rows={2}
                  maxLength={500}
                  value={deletionReason}
                  onChange={(e) => setDeletionReason(e.target.value)}
                  placeholder="Share why you want to delete your account..."
                  className="w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-red-400 focus:outline-none"
                />
              </div>

              {actionError && (
                <p role="alert" className="text-xs text-red-300">
                  {actionError}
                </p>
              )}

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
                  {isSubmittingDeletion ? "Scheduling..." : "Confirm Delete Account"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  )
}
