"use client"

import {
  BarChart3,
  BriefcaseBusiness,
  Check,
  FileText,
  LayoutDashboard,
  PencilLine,
  Mic,
  LogOut,
  Sparkles,
  UserRound,
} from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { toast } from "sonner"
import api from "@/lib/axios"
import { fetchCurrentUserApi } from "@/services/userService"
import {
  fetchMySubscriptionApi,
  openUpgradeModal,
  UserSubscriptionInfo,
} from "@/services/subscriptionService"

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { Button } from "./ui/button"
import { ConfirmModal } from "@/components/common"

type SidebarUser = {
  id?: string
  fullName?: string
  email?: string
  avatarUrl?: string
}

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
    console.error("Unable to read the signed-in user for the sidebar.", error)
    return null
  }
}

const GATED_HREFS = new Set([
  "/user/ai-analysis",
  "/user/resume-editor",
  "/user/ats-analysis",
  "/user/interview-prep",
  "/user/mock-interview",
])

function getIsAnalysisUnlocked(): boolean {
  if (typeof window === "undefined") return false
  try {
    const raw = localStorage.getItem("user")
    let userId = ""
    if (raw) {
      const u = JSON.parse(raw)
      userId = u?.id || u?._id || ""
    }
    if (userId) {
      return (
        localStorage.getItem(`jobprep_analysis_unlocked_${userId}`) === "true" ||
        Boolean(localStorage.getItem(`jobprep_latest_analysis_${userId}`))
      )
    }
    return false
  } catch {
    return false
  }
}

function getHasJobDescription(): boolean {
  if (typeof window === "undefined") return false
  try {
    const raw = localStorage.getItem("user")
    let userId = ""
    if (raw) {
      const u = JSON.parse(raw)
      userId = u?.id || u?._id || ""
    }
    const jd =
      (userId ? localStorage.getItem(`jobprep_jd_${userId}`) : null) ||
      localStorage.getItem("jobprep_jd") ||
      ""
    return jd.trim().length >= 10
  } catch {
    return false
  }
}

function subscribeToUnlockedState(onChange: () => void) {
  if (typeof window === "undefined") return () => {}
  window.addEventListener("storage", onChange)
  window.addEventListener("jobprep_unlocked", onChange)
  window.addEventListener("user-profile-updated", onChange)
  window.addEventListener("jobprep_step_changed", onChange)
  window.addEventListener("jobprep_jd_changed", onChange)
  return () => {
    window.removeEventListener("storage", onChange)
    window.removeEventListener("jobprep_unlocked", onChange)
    window.removeEventListener("user-profile-updated", onChange)
    window.removeEventListener("jobprep_step_changed", onChange)
    window.removeEventListener("jobprep_jd_changed", onChange)
  }
}

function getRouteStep(pathname: string): number | null {
  if (pathname === "/user/resume" || pathname.startsWith("/user/resume/")) return 1
  if (pathname === "/user/ai-analysis") return 2
  if (pathname === "/user/resume-editor") return 3
  if (pathname === "/user/ats-analysis") return 4
  return null
}

function getStoredActiveStep(): number {
  if (typeof window === "undefined") return 2
  try {
    const raw = localStorage.getItem("user")
    let userId = ""
    if (raw) {
      const u = JSON.parse(raw)
      userId = u?.id || u?._id || ""
    }
    const key = userId ? `jobprep_active_step_${userId}` : "jobprep_active_step"
    const val = Number(localStorage.getItem(key))
    return val >= 1 && val <= 4 ? val : 2
  } catch {
    return 2
  }
}

function PadlockIcon({ className = "size-3" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M5 7V5a3 3 0 0 1 6 0v2"
        stroke="#181826"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <rect
        x="3.2"
        y="7"
        width="9.6"
        height="7"
        rx="1.6"
        fill="#b0894c"
        stroke="#6f5327"
        strokeWidth="0.9"
      />
      <rect x="4.5" y="8.2" width="7" height="1.2" rx="0.6" fill="#cfa766" opacity="0.55" />
    </svg>
  )
}

function parseSidebarUser(value: string | null): SidebarUser | null {
  if (!value) return null
  try {
    const parsed: unknown = JSON.parse(value)
    if (typeof parsed !== "object" || parsed === null) return null

    const user = parsed as Record<string, unknown>
    return {
      id: typeof user.id === "string" ? user.id : typeof user._id === "string" ? user._id : undefined,
      fullName:
        typeof user.fullName === "string"
          ? user.fullName.trim()
          : typeof user.full_name === "string"
          ? (user.full_name as string).trim()
          : undefined,
      email: typeof user.email === "string" ? user.email.trim() : undefined,
      avatarUrl:
        typeof user.avatarUrl === "string"
          ? user.avatarUrl
          : typeof user.avatar_url === "string"
          ? (user.avatar_url as string)
          : undefined,
    }
  } catch (error) {
    console.error("Unable to parse the signed-in user for the sidebar.", error)
    return null
  }
}

type NavItem = {
  title: string
  href: string
  icon: typeof LayoutDashboard
  stepNumber?: number
}

type NavSection = {
  label: string
  isStepper?: boolean
  items: NavItem[]
}

const navigation: NavSection[] = [
  {
    label: "Overview",
    items: [
      {
        title: "Dashboard",
        href: "/user/dashboard",
        icon: LayoutDashboard,
      },
    ],
  },
  {
    label: "Resume AI",
    isStepper: true,
    items: [
      {
        title: "Job & Resume",
        href: "/user/resume",
        icon: FileText,
        stepNumber: 1,
      },
      {
        title: "AI Analysis",
        href: "/user/ai-analysis",
        icon: BarChart3,
        stepNumber: 2,
      },
      {
        title: "Resume Editor",
        href: "/user/resume-editor",
        icon: PencilLine,
        stepNumber: 3,
      },
      {
        title: "ATS Analysis",
        href: "/user/ats-analysis",
        icon: BarChart3,
        stepNumber: 4,
      },
    ],
  },
  {
    label: "Interview",
    items: [
      {
        title: "Interview Prep",
        href: "/user/interview-prep",
        icon: BriefcaseBusiness,
      },
      {
        title: "Mock Interview",
        href: "/user/mock-interview",
        icon: Mic,
      },
    ],
  },
  {
    label: "History",
    items: [
      {
        title: "Reports & History",
        href: "/user/reports",
        icon: BriefcaseBusiness,
      },
    ],
  },
  {
    label: "Settings",
    items: [
      {
        title: "Profile Settings",
        href: "/user/profile",
        icon: UserRound,
      },
    ],
  },
]

export function AppSidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const { state, isMobile, setOpenMobile } = useSidebar()
  const storedUser = useSyncExternalStore(
    subscribeToUserChanges,
    getStoredUser,
    () => null
  )
  const isUnlocked = useSyncExternalStore(
    subscribeToUnlockedState,
    getIsAnalysisUnlocked,
    () => false
  )
  const hasJobDescription = useSyncExternalStore(
    subscribeToUnlockedState,
    getHasJobDescription,
    () => false
  )
  const storedActiveStep = useSyncExternalStore(
    subscribeToUnlockedState,
    getStoredActiveStep,
    () => 2
  )
  const [checkedUserId, setCheckedUserId] = useState<string | null>(null)
  const [subInfo, setSubInfo] = useState<UserSubscriptionInfo | null>(null)
  const [isSignOutConfirmOpen, setIsSignOutConfirmOpen] = useState(false)
  const user = useMemo(() => parseSidebarUser(storedUser), [storedUser])
  const unlockCheckDone = Boolean(user?.id && checkedUserId === user.id)
  const routeStep = getRouteStep(pathname)
  const currentStep = !isUnlocked ? 1 : (routeStep ?? storedActiveStep)

  useEffect(() => {
    if (routeStep === null) return
    try {
      const key = user?.id ? `jobprep_active_step_${user.id}` : "jobprep_active_step"
      if (localStorage.getItem(key) !== String(routeStep)) {
        localStorage.setItem(key, String(routeStep))
        window.dispatchEvent(new Event("jobprep_step_changed"))
      }
    } catch (e) {
      console.warn("Unable to persist active step:", e)
    }
  }, [routeStep, user?.id])

  useEffect(() => {
    // Fetch live user information directly from MongoDB database
    fetchCurrentUserApi().catch(() => {})

    const syncSub = () => {
      fetchMySubscriptionApi().then((data) => {
        if (data) setSubInfo(data)
      })
    }
    syncSub()
    window.addEventListener("subscription-updated", syncSub)
    window.addEventListener("subscription-usage-updated", syncSub)
    return () => {
      window.removeEventListener("subscription-updated", syncSub)
      window.removeEventListener("subscription-usage-updated", syncSub)
    }
  }, [])

  useEffect(() => {
    const currentUserId = user?.id
    if (!currentUserId) return
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null
    if (!token) return

    let cancelled = false

    api.get("/ai-analysis/latest")
      .then((res) => {
        if (res?.data?.success && res.data.data) {
          localStorage.setItem(`jobprep_analysis_unlocked_${currentUserId}`, "true")
          localStorage.setItem(`jobprep_latest_analysis_${currentUserId}`, JSON.stringify(res.data.data))
          window.dispatchEvent(new Event("jobprep_unlocked"))
        } else {
          localStorage.removeItem(`jobprep_analysis_unlocked_${currentUserId}`)
          localStorage.removeItem(`jobprep_latest_analysis_${currentUserId}`)
          localStorage.removeItem("jobprep_analysis_unlocked")
          localStorage.removeItem("jobprep_latest_analysis")
          window.dispatchEvent(new Event("jobprep_unlocked"))
        }
      })
      .catch((err) => {
        if (err?.response?.status === 404) {
          localStorage.removeItem(`jobprep_analysis_unlocked_${currentUserId}`)
          localStorage.removeItem(`jobprep_latest_analysis_${currentUserId}`)
          localStorage.removeItem("jobprep_analysis_unlocked")
          localStorage.removeItem("jobprep_latest_analysis")
          window.dispatchEvent(new Event("jobprep_unlocked"))
        }
      })
      .finally(() => {
        if (!cancelled) setCheckedUserId(currentUserId)
      })

    return () => {
      cancelled = true
    }
  }, [user?.id])

  useEffect(() => {
    if (unlockCheckDone && !isUnlocked && GATED_HREFS.has(pathname)) {
      if (
        (pathname === "/user/interview-prep" || pathname === "/user/mock-interview") &&
        hasJobDescription
      )
        return
      router.replace("/user/resume")
    }
  }, [unlockCheckDone, isUnlocked, hasJobDescription, pathname, router])

  const initials =
    user?.fullName
      ?.split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "JP"

  const handleSignOut = () => {
    setIsSignOutConfirmOpen(false)
    try {
      localStorage.clear()
      sessionStorage.clear()
      document.cookie = "token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;"
    } catch (e) {
      console.error("Sign out error:", e)
    }
    toast.info("Signed out successfully.")
    router.push("/login")
  }

  return (
    <>
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-4 border-b border-sidebar-border p-4 group-data-[collapsible=icon]:px-2 group-data-[collapsible=icon]:py-3.5">
        <div className="flex items-center gap-2 group-data-[collapsible=icon]:justify-between group-data-[collapsible=icon]:gap-1">
          <Tooltip disabled={state !== "collapsed" || isMobile}>
            <TooltipTrigger render={<div className="shrink-0" />}>
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.fullName || "User Avatar"}
                  className="size-8 shrink-0 rounded-full object-cover border border-violet-500/40 shadow-sm shadow-violet-500/30"
                />
              ) : (
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-violet-500 to-cyan-400 text-xs font-bold text-white">
                  {initials}
                </span>
              )}
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={8} align="center">
              <div className="flex flex-col">
                <span className="font-semibold">{user?.fullName || "Your account"}</span>
                {user?.email && (
                  <span className="text-[11px] opacity-80">{user.email}</span>
                )}
              </div>
            </TooltipContent>
          </Tooltip>
          <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
            <p className="truncate text-sm font-semibold text-white">
              {user?.fullName || "Your account"}
            </p>
            {user?.email && (
              <p className="truncate text-[11px] text-sidebar-foreground/60">
                {user.email}
              </p>
            )}
            <button
              type="button"
              onClick={() => openUpgradeModal()}
              className={`mt-1.5 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold tracking-wide transition cursor-pointer ${
                subInfo?.hasActiveSubscription && !subInfo?.isExpired
                  ? "border-violet-400/35 bg-violet-500/15 text-violet-200 hover:border-violet-400/60 hover:bg-violet-500/25"
                  : "border-amber-400/35 bg-linear-to-r from-amber-500/15 via-violet-500/15 to-cyan-500/15 text-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.12)] hover:border-amber-300/60 hover:brightness-110"
              }`}
            >
              <Sparkles className="size-2.5 shrink-0" />
              <span className="truncate">
                {subInfo?.hasActiveSubscription && !subInfo?.isExpired
                  ? /plan$/i.test(subInfo?.plan?.name || "")
                    ? subInfo?.plan?.name
                    : `${subInfo?.plan?.name || "Active"} Plan`
                  : "Free Plan"}
              </span>
            </button>
          </div>
          <Tooltip>
            <TooltipTrigger
              render={
                <SidebarTrigger
                  aria-label="Toggle navigation sidebar"
                  className="size-7 shrink-0 text-sidebar-foreground hover:bg-white/10 hover:text-white"
                />
              }
            />
            <TooltipContent side="right" sideOffset={8} align="center">
              {state === "collapsed" ? "Expand sidebar" : "Collapse sidebar"}
            </TooltipContent>
          </Tooltip>
        </div>
      </SidebarHeader>

      <SidebarContent className="px-2 py-2">
        {navigation.map((section) => {
          const totalSteps = section.isStepper ? section.items.length : 0
          const progressPercent =
            totalSteps > 0 ? Math.round((currentStep / totalSteps) * 100) : 0
          const completedTrackPercent =
            totalSteps > 1
              ? Math.min(100, Math.max(0, ((currentStep - 1) / (totalSteps - 1)) * 100))
              : 0

          return (
            <SidebarGroup className="py-1" key={section.label}>
              <SidebarGroupLabel className="px-2 text-[10px] font-bold uppercase tracking-[0.18em] text-sidebar-foreground/45 flex items-center justify-between">
                <span>{section.label}</span>
                {section.isStepper && (
                  <span className="w-6 text-center text-[10px] font-bold tracking-normal text-violet-400 group-data-[collapsible=icon]:hidden">
                    {progressPercent}%
                  </span>
                )}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className="relative gap-1 group-data-[collapsible=icon]:items-center">
                  {section.isStepper && section.items.length > 1 && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-[18px] bottom-[18px] right-[19px] z-0 w-[2px] bg-white/20 group-data-[collapsible=icon]:hidden"
                    >
                      {completedTrackPercent > 0 && (
                        <div
                          className="w-full bg-linear-to-b from-violet-500 via-indigo-400 to-cyan-400 shadow-[0_0_8px_rgba(56,189,248,0.45)] transition-all duration-300"
                          style={{ height: `${completedTrackPercent}%` }}
                        />
                      )}
                    </div>
                  )}
                  {section.items.map((item) => {
                    const isGated = GATED_HREFS.has(item.href)
                    const isItemDisabled =
                      isGated &&
                      !isUnlocked &&
                      !(
                        (item.href === "/user/interview-prep" ||
                          item.href === "/user/mock-interview") &&
                        hasJobDescription
                      )

                    const isActive =
                      pathname === item.href ||
                      (item.href === "/user/resume" &&
                        pathname.startsWith("/user/resume/"))

                    const showRightColumn = section.isStepper || isItemDisabled
                    const stepNum = item.stepNumber ?? 1
                    const isCompletedStep = !isItemDisabled && stepNum < currentStep
                    const isCurrentStep = !isItemDisabled && stepNum === currentStep

                    const lockedBadge = (
                      <span className="flex size-[18px] items-center justify-center rounded-full border-[1.5px] border-violet-500/85 bg-slate-400/45 shadow-[0_0_6px_rgba(124,58,237,0.2)]">
                        <PadlockIcon className="size-2.5!" />
                      </span>
                    )

                    const rightIndicator = section.isStepper ? (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute right-2 top-0 bottom-0 z-10 flex w-6 items-center justify-center group-data-[collapsible=icon]:hidden"
                      >
                        {isItemDisabled ? (
                          lockedBadge
                        ) : isCompletedStep ? (
                          <span className="flex size-[18px] items-center justify-center rounded-full bg-linear-to-br from-violet-500 via-indigo-500 to-cyan-400 text-white shadow-[0_0_10px_rgba(99,102,241,0.55)]">
                            <Check className="size-2.5! stroke-[3]" />
                          </span>
                        ) : isCurrentStep ? (
                          <span className="flex size-[22px] items-center justify-center rounded-full bg-cyan-500/20 ring-1 ring-cyan-400/35 shadow-[0_0_10px_rgba(34,211,238,0.45)]">
                            <span className="flex size-[17px] items-center justify-center rounded-full border-[1.5px] border-violet-400 bg-linear-to-br from-violet-500 via-indigo-500 to-cyan-400 text-[10px] font-extrabold text-white shadow-inner">
                              {stepNum}
                            </span>
                          </span>
                        ) : (
                          <span className="flex size-[18px] items-center justify-center rounded-full border-[1.5px] border-violet-500 bg-white text-[10px] font-extrabold text-violet-600 shadow-[0_0_6px_rgba(124,58,237,0.25)]">
                            {stepNum}
                          </span>
                        )}
                      </div>
                    ) : isItemDisabled ? (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute right-2 top-0 bottom-0 z-10 flex w-6 items-center justify-center group-data-[collapsible=icon]:hidden"
                      >
                        {lockedBadge}
                      </div>
                    ) : null

                    if (isItemDisabled) {
                      return (
                        <SidebarMenuItem key={item.title}>
                          <SidebarMenuButton
                            isActive={false}
                            tooltip={`${item.title} (Locked - Complete Step 2: Validate Data & Proceed to AI Analysis to unlock)`}
                            className="min-h-[44px] lg:min-h-0 lg:h-9 rounded-lg text-[13px] font-medium opacity-45 cursor-not-allowed hover:bg-transparent hover:text-sidebar-foreground flex items-center pr-9"
                            onClick={(e) => {
                              e.preventDefault()
                              if (isMobile) setOpenMobile(false)
                              router.push("/user/resume")
                            }}
                          >
                            <div className="flex items-center gap-2 min-w-0 group-data-[collapsible=icon]:gap-0">
                              <item.icon className="shrink-0 size-4" />
                              <span className="truncate group-data-[collapsible=icon]:hidden">{item.title}</span>
                            </div>
                          </SidebarMenuButton>
                          {rightIndicator}
                        </SidebarMenuItem>
                      )
                    }

                    return (
                      <SidebarMenuItem key={item.title}>
                        <SidebarMenuButton
                          render={<Link href={item.href} onClick={() => { if (isMobile) setOpenMobile(false) }} />}
                          isActive={isActive}
                          tooltip={item.title}
                          className={`min-h-[44px] lg:min-h-0 lg:h-9 rounded-lg text-[13px] font-medium data-[active=true]:bg-linear-to-r data-[active=true]:from-violet-600/35 data-[active=true]:to-cyan-500/20 data-[active=true]:text-white hover:bg-white/5 hover:text-white flex items-center ${
                            showRightColumn ? "pr-9" : ""
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0 group-data-[collapsible=icon]:gap-0">
                            <item.icon className="shrink-0 size-4" />
                            <span className="truncate group-data-[collapsible=icon]:hidden">{item.title}</span>
                          </div>
                        </SidebarMenuButton>
                        {rightIndicator}
                      </SidebarMenuItem>
                    )
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )
        })}
      </SidebarContent>

      <SidebarFooter className="text-xs text-sidebar-foreground/60 p-2">
        <Tooltip disabled={state !== "collapsed" || isMobile}>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsSignOutConfirmOpen(true)}
                aria-label="Sign Out"
                className="w-full justify-start gap-2 border-white/10 bg-white/5 text-sidebar-foreground hover:bg-red-500/10 hover:text-red-300 transition-colors group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:w-10 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
              >
                <LogOut className="size-4 shrink-0" />
                <span className="group-data-[collapsible=icon]:hidden">Sign Out</span>
              </Button>
            }
          />
          <TooltipContent side="right" sideOffset={8} align="center">
            Sign Out
          </TooltipContent>
        </Tooltip>
      </SidebarFooter>
    </Sidebar>
    <ConfirmModal
      isOpen={isSignOutConfirmOpen}
      title="Sign Out?"
      message="Are you sure you want to sign out of your JobPrep AI account?"
      confirmText="Sign Out"
      cancelText="Cancel"
      onCancel={() => setIsSignOutConfirmOpen(false)}
      onConfirm={handleSignOut}
    />
    </>
  )
}
