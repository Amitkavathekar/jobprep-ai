"use client"

import { Eye, EyeOff } from "lucide-react"
import { useState, type FormEvent } from "react"
import { toast } from "sonner"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { changeUserPasswordApi } from "@/services/userService"

interface SecurityPasswordSectionProps {
  hasPassword?: boolean
  inputClassName: string
  labelClassName: string
  panelClassName: string
}

interface PasswordFieldProps {
  id: string
  label: string
  value: string
  placeholder: string
  autoComplete: string
  visible: boolean
  onToggleVisibility: () => void
  onChange: (value: string) => void
  inputClassName: string
  labelClassName: string
  disabled?: boolean
}

function PasswordField({
  id,
  label,
  value,
  placeholder,
  autoComplete,
  visible,
  onToggleVisibility,
  onChange,
  inputClassName,
  labelClassName,
  disabled,
}: PasswordFieldProps) {
  return (
    <div>
      <label className={labelClassName} htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          className={`${inputClassName} pr-10`}
        />
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={onToggleVisibility}
                aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-slate-200 focus:outline-none"
              >
                {visible ? (
                  <EyeOff aria-hidden="true" className="size-4" />
                ) : (
                  <Eye aria-hidden="true" className="size-4" />
                )}
              </button>
            }
          />
          <TooltipContent side="top" sideOffset={6}>
            {visible ? "Hide password" : "Show password"}
          </TooltipContent>
        </Tooltip>
      </div>
    </div>
  )
}

export function SecurityPasswordSection({
  hasPassword,
  inputClassName,
  labelClassName,
  panelClassName,
}: SecurityPasswordSectionProps) {
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showCurrent, setShowCurrent] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [successMessage, setSuccessMessage] = useState("")

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage("")
    setSuccessMessage("")

    if (hasPassword !== false && !currentPassword) {
      setErrorMessage("Please enter your current password.")
      toast.warning("Please enter your current password.")
      return
    }

    if (newPassword.length < 8) {
      setErrorMessage("New password must be at least 8 characters long.")
      toast.warning("New password must be at least 8 characters long.")
      return
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage("New password and confirmation do not match.")
      toast.warning("New password and confirmation do not match.")
      return
    }

    try {
      setIsSubmitting(true)
      const response = await changeUserPasswordApi({
        currentPassword: currentPassword || undefined,
        newPassword,
        confirmPassword,
      })

      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      const successMsg = response?.message || "Password updated successfully."
      setSuccessMessage(successMsg)
      toast.success(successMsg)
    } catch (error: unknown) {
      const apiMessage =
        (error as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Unable to update your password. Please try again."
      setErrorMessage(apiMessage)
      toast.error(apiMessage)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className={panelClassName}>
      <h2 className="mb-5 text-base font-semibold text-white">
        Login Password &amp; Security
      </h2>

      <form onSubmit={handleSubmit} className="max-w-lg space-y-4">
        <div>
          <PasswordField
            id="current-password"
            label="Current Password"
            value={currentPassword}
            placeholder="Enter current password"
            autoComplete="current-password"
            visible={showCurrent}
            onToggleVisibility={() => setShowCurrent((prev) => !prev)}
            onChange={(value) => {
              setCurrentPassword(value)
              setErrorMessage("")
              setSuccessMessage("")
            }}
            inputClassName={inputClassName}
            labelClassName={labelClassName}
            disabled={isSubmitting}
          />
          {hasPassword === false && (
            <p className="mt-1.5 text-xs text-slate-400">
              Optional if you signed in using Google or LinkedIn and have not set a password yet.
            </p>
          )}
        </div>

        <PasswordField
          id="new-password"
          label="New Password"
          value={newPassword}
          placeholder="Enter new password"
          autoComplete="new-password"
          visible={showNew}
          onToggleVisibility={() => setShowNew((prev) => !prev)}
          onChange={(value) => {
            setNewPassword(value)
            setErrorMessage("")
            setSuccessMessage("")
          }}
          inputClassName={inputClassName}
          labelClassName={labelClassName}
          disabled={isSubmitting}
        />

        <PasswordField
          id="confirm-new-password"
          label="Confirm New Password"
          value={confirmPassword}
          placeholder="Confirm new password"
          autoComplete="new-password"
          visible={showConfirm}
          onToggleVisibility={() => setShowConfirm((prev) => !prev)}
          onChange={(value) => {
            setConfirmPassword(value)
            setErrorMessage("")
            setSuccessMessage("")
          }}
          inputClassName={inputClassName}
          labelClassName={labelClassName}
          disabled={isSubmitting}
        />

        {errorMessage && (
          <p role="alert" className="text-sm text-rose-300">
            {errorMessage}
          </p>
        )}

        {successMessage && (
          <p role="status" className="text-sm text-emerald-300">
            {successMessage}
          </p>
        )}

        <div className="pt-1">
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center justify-center rounded-lg bg-linear-to-r from-violet-600 to-cyan-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-950/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Updating..." : "Update Password"}
          </button>
        </div>
      </form>
    </section>
  )
}
