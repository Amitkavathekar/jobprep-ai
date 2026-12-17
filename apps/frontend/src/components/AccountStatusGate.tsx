"use client"

import { useEffect } from "react"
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

export function AccountStatusGate({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (!isAuthenticated()) {
      logoutUser("/login")
      return
    }
    syncAuthSessionFromStorage()

    const sync = async (forceRefresh = false) => {
      const isPendingDeletion = readStoredUserField("deletionStatus", "None") === "Pending"
      await fetchCurrentUserApi(
        forceRefresh || isPendingDeletion ? { force: true } : undefined
      ).catch(() => {})
    }
    void sync()

    const handleFocus = () => {
      if (readStoredUserField("deletionStatus", "None") === "Pending") {
        void sync(true)
      }
    }

    window.addEventListener("focus", handleFocus)
    return () => {
      window.removeEventListener("focus", handleFocus)
    }
  }, [])

  return <>{children}</>
}
