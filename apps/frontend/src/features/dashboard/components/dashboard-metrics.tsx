"use client"

import { useEffect, useState } from "react"
import api from "@/lib/axios"
import { SquareSpin } from "@/components/ui/loader"
import { fetchLatestAiAnalysisApi } from "@/services/aiAnalysisService"
import { fetchUserResumesApi } from "@/services/resumeService"
import {
  fetchMySubscriptionApi,
  UserSubscriptionInfo,
} from "@/services/subscriptionService"

export function DashboardMetrics() {
  const [atsScore, setAtsScore] = useState<number | null>(null)
  const [targetRole, setTargetRole] = useState<string>("")
  const [resumesCount, setResumesCount] = useState<number>(0)
  const [interviewsCount, setInterviewsCount] = useState<number>(0)
  const [subInfo, setSubInfo] = useState<UserSubscriptionInfo | null>(null)
  const [loading, setLoading] = useState<boolean>(true)

  useEffect(() => {
    fetchMySubscriptionApi().then((data) => {
      if (data) setSubInfo(data)
    })

    const handleSyncSub = () => {
      fetchMySubscriptionApi().then((data) => {
        if (data) setSubInfo(data)
      })
    }

    window.addEventListener("subscription-updated", handleSyncSub)
    window.addEventListener("subscription-usage-updated", handleSyncSub)
    return () => {
      window.removeEventListener("subscription-updated", handleSyncSub)
      window.removeEventListener("subscription-usage-updated", handleSyncSub)
    }
  }, [])

  useEffect(() => {
    const getStoredUserId = () => {
      if (typeof window === "undefined") return ""
      try {
        const rawUser = localStorage.getItem("user")
        if (!rawUser) return ""
        const u = JSON.parse(rawUser)
        return u?.id || u?._id || ""
      } catch {
        return ""
      }
    }

    const syncUserScopedLatestAnalysis = (userId: string) => {
      if (!userId || typeof window === "undefined") return
      const userStored = localStorage.getItem(`jobprep_latest_analysis_${userId}`)
      if (userStored) {
        try {
          const parsed = JSON.parse(userStored)
          if (typeof parsed?.score === "number") {
            setAtsScore(parsed.score)
            setTargetRole(parsed.matchLevel || "Latest scan")
          }
        } catch {}
      }
    }

    const fetchLatestAnalysis = async () => {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") : null
      if (!token) return
      try {
        const [aiResult, atsHistoryRes] = await Promise.all([
          fetchLatestAiAnalysisApi().catch(() => null),
          api.get("/ats/history").catch(() => null),
        ])
        const aiData = aiResult?.data
        const latestAtsScan = Array.isArray(atsHistoryRes?.data?.data?.scans)
          ? atsHistoryRes.data.data.scans[0]
          : null

        const aiTime = aiData?.createdAt ? new Date(aiData.createdAt).getTime() : 0
        const atsTime = latestAtsScan?.createdAt ? new Date(latestAtsScan.createdAt).getTime() : 0

        if (latestAtsScan && typeof latestAtsScan.score === "number" && atsTime >= aiTime) {
          setAtsScore(latestAtsScan.score)
          setTargetRole(latestAtsScan.targetJobRole || "Latest ATS scan")
        } else if (aiData && typeof aiData.score === "number" && aiData.score > 0) {
          setAtsScore(aiData.score)
          setTargetRole(aiData.matchLevel || "Latest scan")
        }
      } catch {}
    }

    // 3. Fetch user mock interview count directly from MongoDB database
    const fetchInterviewsCount = async () => {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") : null
      const userId = getStoredUserId()
      if (!token && !userId) return

      try {
        // A. Check dedicated mock interview endpoint
        try {
          const mockUrl = userId
            ? `/mock-interview?userId=${encodeURIComponent(userId)}&countOnly=1`
            : "/mock-interview?countOnly=1"
          const mockRes = await api.get(mockUrl)
          if (mockRes.data?.success) {
            const count =
              typeof mockRes.data.count === "number"
                ? mockRes.data.count
                : Array.isArray(mockRes.data.data)
                ? mockRes.data.data.length
                : 0
            setInterviewsCount(count)
            return
          }
        } catch {}

        // B. Check reports statistics endpoint
        try {
          const statsRes = await api.get("/reports/stats")
          if (statsRes.data?.success && typeof statsRes.data.data?.totalInterviews === "number") {
            const count = statsRes.data.data.totalInterviews
            setInterviewsCount(count)
            return
          }
        } catch {}

        // C. Fallback to reports interviews list
        try {
          const repRes = await api.get("/reports/interviews?limit=1")
          if (repRes.data?.success) {
            const count =
              typeof repRes.data.data?.pagination?.total === "number"
                ? repRes.data.data.pagination.total
                : Array.isArray(repRes.data.data?.items)
                ? repRes.data.data.items.length
                : 0
            setInterviewsCount(count)
          }
        } catch {}
      } catch (e) {
        console.error("Failed to fetch interview count:", e)
      }
    }

    // 4. Fetch user resumes count directly from database
    const fetchResumesCount = async () => {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") : null
      if (!token) return
      try {
        const list = await fetchUserResumesApi()
        setResumesCount(list.length)
      } catch {}
    }

    const syncAllMetrics = async () => {
      const userId = getStoredUserId()
      syncUserScopedLatestAnalysis(userId)
      try {
        await Promise.all([
          fetchLatestAnalysis(),
          fetchInterviewsCount(),
          fetchResumesCount(),
        ])
      } finally {
        setLoading(false)
      }
    }

    syncAllMetrics()

    window.addEventListener("jobprep_resumes_updated", fetchResumesCount)
    window.addEventListener("ats-scans-updated", fetchLatestAnalysis)
    window.addEventListener("jobprep_interviews_updated", fetchInterviewsCount)
    window.addEventListener("subscription-usage-updated", fetchInterviewsCount)
    window.addEventListener("user-profile-updated", syncAllMetrics)
    return () => {
      window.removeEventListener("jobprep_resumes_updated", fetchResumesCount)
      window.removeEventListener("ats-scans-updated", fetchLatestAnalysis)
      window.removeEventListener("jobprep_interviews_updated", fetchInterviewsCount)
      window.removeEventListener("subscription-usage-updated", fetchInterviewsCount)
      window.removeEventListener("user-profile-updated", syncAllMetrics)
    }
  }, [])

  const isFreePlan = Boolean(subInfo && !subInfo.hasActiveSubscription && !subInfo.isExpired);
  const isUnlimitedMock = Boolean(subInfo?.usage?.mockInterviews?.isUnlimited);
  const isDisabledMock = Boolean(subInfo?.usage?.mockInterviews?.isDisabled);
  const remainingMock = subInfo?.usage?.mockInterviews
    ? isFreePlan
      ? "Unlimited"
      : isDisabledMock
      ? "Disabled"
      : isUnlimitedMock
      ? "Unlimited"
      : `${subInfo.usage.mockInterviews.remaining} left`
    : "...";

  const metrics = [
    {
      label: "last Ats score",
      value: atsScore !== null ? String(atsScore) : "0",
      unit: "%",
      description: atsScore !== null ? targetRole || "Match Score" : "No scan yet",
      color: "text-cyan-400",
    },
    {
      label: "Mock Interviews",
      value: String(interviewsCount),
      description: `Remaining: ${remainingMock}`,
      color: "text-emerald-400",
    },
    {
      label: "Total Resumes",
      value: String(resumesCount),
      description: resumesCount === 1 ? "Saved resume" : "Saved resumes",
      color: "text-violet-400",
    },
  ];

  return (
    <section
      aria-label="Dashboard metrics"
      className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
    >
      {metrics.map(({ label, value, unit, description, color, onClick }: any) => (
        <article
          className={`flex min-h-36 flex-col items-center justify-center rounded-2xl border border-white/10 bg-linear-to-br from-violet-300/10 to-slate-900/70 px-5 py-5 text-center shadow-lg shadow-black/10 transition hover:border-white/15 hover:from-violet-300/15 ${
            onClick ? "cursor-pointer hover:border-violet-500/40" : ""
          }`}
          key={label}
          onClick={onClick}
        >
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400/70">
            {label}
          </div>
          <div className={`mt-3 flex min-h-9 items-center justify-center text-3xl font-extrabold tracking-tight ${color}`}>
            {loading ? (
              <SquareSpin size="sm" />
            ) : (
              <>
                {value}
                <span className="ml-0.5 text-base font-medium text-slate-400/70">
                  {unit}
                </span>
              </>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400/70">
            {description}
          </p>
        </article>
      ))}
    </section>
  )
}
