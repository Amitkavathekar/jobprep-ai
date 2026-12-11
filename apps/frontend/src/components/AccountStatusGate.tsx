"use client"

import { Power, ShieldAlert } from "lucide-react"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { isAuthenticated, logoutUser, syncAuthSessionFromStorage } from "@/lib/auth"
import { fetchCurrentUserApi, getCachedUser } from "@/services/userService"

function readStoredUserField(field: "status" | "deletionStatus", fallback: string): string {
  const cached = getCachedUser() as Record<string, unknown> | null
  if (cached && typeof cached[field] === "string") return cached[field] as string
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem("user")
      if (raw) {
        const parsed = JSON.parse(raw)
        if (typeof parsed?.[field] === "string") return parsed[field]
      }
    } catch {}
  }
  return fallback
}

function readStoredStatus(): string {
  return readStoredUserField("status", "Active")
}

export function AccountStatusGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || ""
  const router = useRouter()
  const [accountStatus, setAccountStatus] = useState<string>(() => readStoredStatus())

  useEffect(() => {
    if (!isAuthenticated()) {
      logoutUser("/login")
      return
    }
    syncAuthSessionFromStorage()

    let active = true
    const sync = async (forceRefresh = false) => {
      const isPendingDeletion = readStoredUserField("deletionStatus", "None") === "Pending"
      const profile = await fetchCurrentUserApi(
        forceRefresh || isPendingDeletion ? { force: true } : undefined
      )
      if (active && profile?.status) {
        setAccountStatus(profile.status)
      }
    }
    sync()

    const handleFocus = () => {
      if (readStoredUserField("deletionStatus", "None") === "Pending") {
        sync(true)
      }
    }

    const handleProfileUpdated = () => {
      if (active) {
        setAccountStatus(readStoredStatus())
      }
    }
    window.addEventListener("focus", handleFocus)
    window.addEventListener("user-profile-updated", handleProfileUpdated)
    return () => {
      active = false
      window.removeEventListener("focus", handleFocus)
      window.removeEventListener("user-profile-updated", handleProfileUpdated)
    }
  }, [pathname])

  const isDangerZoneRoute =
    pathname.startsWith("/profile/danger-zone") ||
    pathname.startsWith("/user/profile/danger-zone")

  if (accountStatus === "Deactivated" && !isDangerZoneRoute) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-xl items-center justify-center px-4 py-12">
        <section className="w-full rounded-2xl border border-amber-500/35 bg-[#12102a]/90 p-6 text-center shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-8">
          <div className="mx-auto flex size-14 items-center justify-center rounded-full border border-amber-500/30 bg-amber-500/15 text-amber-300">
            <ShieldAlert aria-hidden="true" className="size-7" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-white">Account Deactivated</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Your account is currently deactivated. Protected features including Dashboard, Resume
            Builder &amp; Editor, ATS Analysis, Interview Prep, Mock Interviews, Reports, and
            Billing are disabled until you reactivate your account.
          </p>

          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => router.push("/profile/danger-zone")}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500"
            >
              <Power aria-hidden="true" className="size-4" />
              Go to Danger Zone to Reactivate
            </button>
            <button
              type="button"
              onClick={() => logoutUser("/login")}
              className="inline-flex items-center justify-center rounded-lg border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              Sign Out
            </button>
          </div>
        </section>
      </div>
    )
  }

  return <>{children}</>
}
