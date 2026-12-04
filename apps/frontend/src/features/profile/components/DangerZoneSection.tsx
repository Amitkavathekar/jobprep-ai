"use client"

import { AlertTriangle } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import ConfirmModal from "@/components/common/confirm-modal"
import { logoutUser } from "@/lib/auth"
import { deleteUserAccountApi } from "@/services/userService"
import { clearJobPrepWorkflowStorage } from "@/utils/user"

interface DangerZoneSectionProps {
  userId?: string
  panelClassName: string
}

export function DangerZoneSection({
  userId,
  panelClassName,
}: DangerZoneSectionProps) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState("")

  const handleConfirmDelete = async () => {
    try {
      setIsDeleting(true)
      setDeleteError("")
      await deleteUserAccountApi()
      clearJobPrepWorkflowStorage(userId)
      toast.success("Your account has been deleted.")
      logoutUser("/login")
    } catch (error: unknown) {
      const apiMessage =
        (error as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "We couldn't delete your account right now. Please try again."
      setDeleteError(apiMessage)
      toast.error(apiMessage)
      setIsConfirmOpen(false)
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <section className={`${panelClassName} border-red-500/40 bg-red-500/[0.05]`}>
      <div className="flex items-center gap-2.5">
        <AlertTriangle
          aria-hidden="true"
          className="size-5 shrink-0 text-red-400"
        />
        <h2 className="text-base font-semibold text-red-400">Danger Zone</h2>
      </div>

      <div className="mt-4 flex flex-col gap-4 border-y border-red-500/20 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-red-200">Delete Account</h3>
          <p className="mt-1 text-sm text-red-200/75">
            Permanently delete your account and all associated data.
          </p>
        </div>

        <button
          type="button"
          disabled={isDeleting}
          onClick={() => {
            setDeleteError("")
            setIsConfirmOpen(true)
          }}
          className="shrink-0 self-start rounded-lg border border-red-500/50 bg-red-500/15 px-4 py-2 text-sm font-semibold text-red-300 transition hover:bg-red-500/25 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-60 sm:self-center"
        >
          Delete Account
        </button>
      </div>

      {deleteError && (
        <p role="alert" className="mt-4 text-sm text-red-300">
          {deleteError}
        </p>
      )}

      <ConfirmModal
        isOpen={isConfirmOpen}
        title="Delete Account"
        message="Are you sure you want to permanently delete your account? This action cannot be undone."
        infoMessage="All of your resumes, ATS analyses, interview prep history, reports, and account data will be permanently removed."
        confirmText="Delete Account"
        cancelText="Cancel"
        isLoading={isDeleting}
        onCancel={() => {
          if (!isDeleting) {
            setIsConfirmOpen(false)
          }
        }}
        onConfirm={handleConfirmDelete}
      />
    </section>
  )
}
