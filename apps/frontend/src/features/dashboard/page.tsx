"use client"

import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { fetchCurrentUserApi, getCachedUser } from "@/services/userService"

import { DashboardMetrics } from "./components/dashboard-metrics"
import { DashboardHeader } from "./components/dashboard-header"
import { RecentActivity } from "./components/recent-activity"
import { ResumeTable } from "./components/resume-table"
import type { DashboardUser } from "./types"

function subscribeToUserChanges(onChange: () => void) {
  window.addEventListener("storage", onChange)
  window.addEventListener("user-profile-updated", onChange)
  return () => {
    window.removeEventListener("storage", onChange)
    window.removeEventListener("user-profile-updated", onChange)
  }
}

function getStoredUser() {
  try {
    return window.localStorage.getItem("user")
  } catch (error) {
    console.error("Unable to read the signed-in user for the dashboard.", error)
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function optionalString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined
}

function getDashboardUser(value: unknown): DashboardUser | null {
  if (!isRecord(value)) return null

  return {
    fullName: optionalString(value.fullName || value.full_name),
    email: optionalString(value.email),
    role: optionalString(value.role),
    professionalTitle: optionalString(value.professionalTitle || value.professional_title),
    avatarUrl: optionalString(value.avatarUrl || value.avatar_url),
    createdAt: optionalString(value.createdAt),
  }
}

export default function DashboardPage() {
  const [profileTick, setProfileTick] = useState(0)

  useEffect(() => {
    const onProfileUpdated = () => setProfileTick((t) => t + 1)
    window.addEventListener("user-profile-updated", onProfileUpdated)
    fetchCurrentUserApi().catch(() => {})
    return () => window.removeEventListener("user-profile-updated", onProfileUpdated)
  }, [])

  const storedUser = useSyncExternalStore(
    subscribeToUserChanges,
    getStoredUser,
    () => null
  )
  const user = useMemo(() => {
    void profileTick
    const cached = getCachedUser()
    let parsed: Record<string, unknown> = {}
    if (storedUser) {
      try {
        const rawParsed = JSON.parse(storedUser)
        if (isRecord(rawParsed)) parsed = rawParsed
      } catch (error) {
        console.error("Unable to parse the signed-in user for the dashboard.", error)
      }
    }
    const merged = { ...parsed, ...(isRecord(cached) ? cached : {}) }
    return Object.keys(merged).length > 0 ? getDashboardUser(merged) : null
  }, [storedUser, profileTick])

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 pt-2 text-white sm:gap-6 sm:pt-4 2xl:max-w-screen-2xl">
      <DashboardHeader user={user} />
      <DashboardMetrics />
      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-[minmax(0,7fr)_minmax(280px,3fr)]">
        <ResumeTable />
        <RecentActivity />
      </div>
    </main>
  )
}
