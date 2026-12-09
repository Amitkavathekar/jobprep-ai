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
  required?: boolean
  value: string
  placeholder: string
  autoComplete: string
  visible: boolean
  error?: string
  onToggleVisibility: () => void
  onChange: (value: string) => void
  onBlur: () => void
  inputClassName: string
  labelClassName: string
  disabled?: boolean
}

function PasswordField({
  id,
  label,
  required,
  value,
  placeholder,
  autoComplete,
  visible,
  error,
  onToggleVisibility,
  onChange,
  onBlur,
  inputClassName,
  labelClassName,
  disabled,
}: PasswordFieldProps) {
  return (
    <div className="group rounded-xl border border-transparent p-2 -mx-2 transition hover:border-yellow-400/25 hover:bg-yellow-500/[0.03]">
      <label
        className={`${labelClassName} transition group-hover:text-yellow-300`}
        htmlFor={id}
      >
        {label}
        {required && <span className="ml-1 text-rose-400">*</span>}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required={required}
          aria-required={required}
          aria-invalid={Boolean(error)}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          placeholder={placeholder}
          disabled={disabled}
          className={`${inputClassName} pr-10 transition hover:border-yellow-400/50 focus:border-yellow-400 focus:ring-yellow-400/20 ${
            error ? "border-rose-400/70 focus:border-rose-400 focus:ring-rose-400/20" : ""
          }`}
        />
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={onToggleVisibility}
                aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-yellow-300 focus:outline-none"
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
      {error && (
        <p role="alert" className="mt-1.5 text-xs text-rose-400">
          {error}
        </p>
      )}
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
  const [touched, setTouched] = useState<{
    current?: boolean
    new?: boolean
    confirm?: boolean
  }>({})
  const [submitAttempted, setSubmitAttempted] = useState(false)

  const requiresCurrent = hasPassword !== false

  const getFieldErrors = () => {
    const errors: { current?: string; new?: string; confirm?: string } = {}

    if (requiresCurrent && !currentPassword.trim()) {
      errors.current = "Current password is required."
    }

    if (!newPassword) {
      errors.new = "New password is required."
    } else if (newPassword.length < 8) {
      errors.new = "New password must be at least 8 characters long."
    } else if (requiresCurrent && currentPassword && newPassword === currentPassword) {
      errors.new = "New password must be different from your current password."
    }

    if (!confirmPassword) {
      errors.confirm = "Please confirm your new password."
    } else if (newPassword !== confirmPassword) {
      errors.confirm = "New password and confirmation do not match."
    }

    return errors
  }

  const fieldErrors = getFieldErrors()
  const visibleError = (field: "current" | "new" | "confirm") =>
    submitAttempted || touched[field] ? fieldErrors[field] : undefined

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitAttempted(true)
    setErrorMessage("")
    setSuccessMessage("")

    const errors = getFieldErrors()
    const firstError = errors.current || errors.new || errors.confirm
    if (firstError) {
      setErrorMessage(firstError)
      toast.warning(firstError)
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
      setTouched({})
      setSubmitAttempted(false)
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
    <section
      className={`${panelClassName} transition hover:border-yellow-400/35`}
    >
      <h2 className="mb-5 text-base font-semibold text-white transition hover:text-yellow-300">
        Login Password &amp; Security
      </h2>

      <form noValidate onSubmit={handleSubmit} className="max-w-lg space-y-3">
        <div>
          <PasswordField
            id="current-password"
            label="Current Password"
            required={requiresCurrent}
            value={currentPassword}
            placeholder="Enter current password"
            autoComplete="current-password"
            visible={showCurrent}
            error={visibleError("current")}
            onToggleVisibility={() => setShowCurrent((prev) => !prev)}
            onChange={(value) => {
              setCurrentPassword(value)
              setErrorMessage("")
              setSuccessMessage("")
            }}
            onBlur={() => setTouched((prev) => ({ ...prev, current: true }))}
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
          required
          value={newPassword}
          placeholder="Enter new password"
          autoComplete="new-password"
          visible={showNew}
          error={visibleError("new")}
          onToggleVisibility={() => setShowNew((prev) => !prev)}
          onChange={(value) => {
            setNewPassword(value)
            setErrorMessage("")
            setSuccessMessage("")
          }}
          onBlur={() => setTouched((prev) => ({ ...prev, new: true }))}
          inputClassName={inputClassName}
          labelClassName={labelClassName}
          disabled={isSubmitting}
        />

        <PasswordField
          id="confirm-new-password"
          label="Confirm New Password"
          required
          value={confirmPassword}
          placeholder="Confirm new password"
          autoComplete="new-password"
          visible={showConfirm}
          error={visibleError("confirm")}
          onToggleVisibility={() => setShowConfirm((prev) => !prev)}
          onChange={(value) => {
            setConfirmPassword(value)
            setErrorMessage("")
            setSuccessMessage("")
          }}
          onBlur={() => setTouched((prev) => ({ ...prev, confirm: true }))}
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
            className="inline-flex items-center justify-center rounded-lg bg-linear-to-r from-violet-600 to-cyan-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-950/25 transition hover:border-yellow-400/50 hover:text-yellow-200 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Updating..." : "Update Password"}
          </button>
        </div>
      </form>
    </section>
  )
}
