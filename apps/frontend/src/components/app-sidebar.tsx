"use client"

import {
  AlertTriangle,
  BarChart3,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  LayoutDashboard,
  PencilLine,
  Mic,
  LogOut,
  ReceiptText,
  ShieldCheck,
  UserRound,
} from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { toast } from "sonner"
import { clearAuthSession, getValidStoredToken, syncRoleCookie } from "@/lib/auth"
import { fetchLatestAiAnalysisApi } from "@/services/aiAnalysisService"
import { fetchCurrentUserApi, getCachedUser } from "@/services/userService"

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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { ConfirmModal } from "@/components/common"

type SidebarUser = {
  id?: string
  fullName?: string
  email?: string
  avatarUrl?: string
  role?: string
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
  "/ai-analysis",
  "/resume-editor",
  "/ats-analysis",
  "/interview-prep",
  "/mock-interview",
  "/user/ai-analysis",
  "/user/resume-editor",
  "/user/ats-analysis",
  "/user/interview-prep",
  "/user/mock-interview",
])

function getStoredUserIdForSidebar(): string {
  if (typeof window === "undefined") return ""
  try {
    const raw = localStorage.getItem("user")
    if (raw) {
      const u = JSON.parse(raw)
      return String(u?.id || u?._id || "")
    }
  } catch {}
  return ""
}

function getIsAnalysisUnlocked(): boolean {
  if (typeof window === "undefined") return false
  try {
    const userId = getStoredUserIdForSidebar()
    if (userId) {
      return (
        localStorage.getItem(`jobprep_analysis_unlocked_${userId}`) === "true" ||
        Boolean(localStorage.getItem(`jobprep_latest_analysis_${userId}`))
      )
    }
    return localStorage.getItem("jobprep_analysis_unlocked") === "true"
  } catch {
    return false
  }
}

function getIsEditorUnlocked(): boolean {
  if (typeof window === "undefined") return false
  try {
    if (!getIsAnalysisUnlocked()) return false
    const userId = getStoredUserIdForSidebar()
    if (userId) {
      return localStorage.getItem(`jobprep_editor_unlocked_${userId}`) === "true"
    }
    return localStorage.getItem("jobprep_editor_unlocked") === "true"
  } catch {
    return false
  }
}

function getIsAtsUnlocked(): boolean {
  if (typeof window === "undefined") return false
  try {
    if (!getIsEditorUnlocked()) return false
    const userId = getStoredUserIdForSidebar()
    if (userId) {
      return localStorage.getItem(`jobprep_ats_unlocked_${userId}`) === "true"
    }
    return localStorage.getItem("jobprep_ats_unlocked") === "true"
  } catch {
    return false
  }
}

function getRouteLockState(
  href: string,
  flags: {
    isAnalysisUnlocked: boolean
    isEditorUnlocked: boolean
    isAtsUnlocked: boolean
    hasJobDescription: boolean
  }
): { locked: boolean; fallbackRoute: string } {
  if (href === "/ai-analysis" || href === "/user/ai-analysis") {
    return flags.isAnalysisUnlocked
      ? { locked: false, fallbackRoute: "/ai-analysis" }
      : { locked: true, fallbackRoute: "/resume" }
  }
  if (href === "/resume-editor" || href === "/user/resume-editor") {
    return flags.isAnalysisUnlocked && flags.isEditorUnlocked
      ? { locked: false, fallbackRoute: "/resume-editor" }
      : { locked: true, fallbackRoute: flags.isAnalysisUnlocked ? "/ai-analysis" : "/resume" }
  }
  if (href === "/ats-analysis" || href === "/user/ats-analysis") {
    return flags.isAnalysisUnlocked && flags.isEditorUnlocked && flags.isAtsUnlocked
      ? { locked: false, fallbackRoute: "/ats-analysis" }
      : {
          locked: true,
          fallbackRoute: flags.isAnalysisUnlocked
            ? flags.isEditorUnlocked
              ? "/resume-editor"
              : "/ai-analysis"
            : "/resume",
        }
  }
  if (
    href === "/interview-prep" ||
    href === "/mock-interview" ||
    href === "/user/interview-prep" ||
    href === "/user/mock-interview"
  ) {
    return flags.isAnalysisUnlocked || flags.hasJobDescription
      ? { locked: false, fallbackRoute: href }
      : { locked: true, fallbackRoute: "/resume" }
  }
  return { locked: false, fallbackRoute: href }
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
  if (
    pathname === "/resume" ||
    pathname.startsWith("/resume/") ||
    pathname === "/user/resume" ||
    pathname.startsWith("/user/resume/")
  ) {
    return 1
  }
  if (pathname === "/ai-analysis" || pathname === "/user/ai-analysis") return 2
  if (pathname === "/resume-editor" || pathname === "/user/resume-editor") return 3
  if (pathname === "/ats-analysis" || pathname === "/user/ats-analysis") return 4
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
  const cached = getCachedUser() as Record<string, unknown> | null
  let parsed: Record<string, unknown> | null = null
  if (value) {
    try {
      const rawParsed: unknown = JSON.parse(value)
      if (typeof rawParsed === "object" && rawParsed !== null) {
        parsed = rawParsed as Record<string, unknown>
      }
    } catch (error) {
      console.error("Unable to parse the signed-in user for the sidebar.", error)
    }
  }
  const user = { ...(parsed || {}), ...(cached || {}) }
  if (Object.keys(user).length === 0) return null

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
    role: typeof user.role === "string" ? user.role : undefined,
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
        href: "/dashboard",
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
        href: "/resume",
        icon: FileText,
        stepNumber: 1,
      },
      {
        title: "AI Analysis",
        href: "/ai-analysis",
        icon: BarChart3,
        stepNumber: 2,
      },
      {
        title: "Resume Editor",
        href: "/resume-editor",
        icon: PencilLine,
        stepNumber: 3,
      },
      {
        title: "ATS Analysis",
        href: "/ats-analysis",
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
        href: "/interview-prep",
        icon: BriefcaseBusiness,
      },
      {
        title: "Mock Interview",
        href: "/mock-interview",
        icon: Mic,
      },
    ],
  },
  {
    label: "History",
    items: [
      {
        title: "Reports & History",
        href: "/reports",
        icon: BriefcaseBusiness,
      },
    ],
  },
  {
    label: "Billing",
    items: [
      {
        title: "Billing & Invoices",
        href: "/billing",
        icon: ReceiptText,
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
  const isEditorUnlocked = useSyncExternalStore(
    subscribeToUnlockedState,
    getIsEditorUnlocked,
    () => false
  )
  const isAtsUnlocked = useSyncExternalStore(
    subscribeToUnlockedState,
    getIsAtsUnlocked,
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
  const [isSignOutConfirmOpen, setIsSignOutConfirmOpen] = useState(false)
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false)
  const [profileTick, setProfileTick] = useState(0)
  useEffect(() => {
    const onProfileUpdated = () => setProfileTick((t) => t + 1)
    window.addEventListener("user-profile-updated", onProfileUpdated)
    return () => window.removeEventListener("user-profile-updated", onProfileUpdated)
  }, [])
  const user = useMemo(() => {
    void profileTick
    return parseSidebarUser(storedUser)
  }, [storedUser, profileTick])
  const unlockCheckDone = Boolean(user?.id && checkedUserId === user.id)
  const routeStep = getRouteStep(pathname)
  const maxUnlockedStep = isAtsUnlocked ? 4 : isEditorUnlocked ? 3 : isUnlocked ? 2 : 1
  const currentStep = !isUnlocked ? 1 : (routeStep ?? Math.min(storedActiveStep, maxUnlockedStep))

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
    if (pathname === "/dashboard" && user?.role === "admin") {
      syncRoleCookie("admin")
      window.location.replace("/dashboard")
    }
  }, [pathname, user?.role])

  useEffect(() => {
    // Fetch live user information directly from MongoDB database
    fetchCurrentUserApi().catch(() => {})
  }, [])

  useEffect(() => {
    const currentUserId = user?.id
    if (!currentUserId) return
    const token = typeof window !== "undefined" ? getValidStoredToken() : null
    if (!token) return

    let cancelled = false

    fetchLatestAiAnalysisApi()
      .then((result) => {
        if (cancelled || !result) return
        if (result.data) {
          localStorage.setItem(`jobprep_analysis_unlocked_${currentUserId}`, "true")
          localStorage.setItem(`jobprep_latest_analysis_${currentUserId}`, JSON.stringify(result.data))
          window.dispatchEvent(new Event("jobprep_unlocked"))
        } else {
          localStorage.removeItem(`jobprep_analysis_unlocked_${currentUserId}`)
          localStorage.removeItem(`jobprep_latest_analysis_${currentUserId}`)
          localStorage.removeItem(`jobprep_editor_unlocked_${currentUserId}`)
          localStorage.removeItem(`jobprep_ats_unlocked_${currentUserId}`)
          localStorage.removeItem("jobprep_analysis_unlocked")
          localStorage.removeItem("jobprep_latest_analysis")
          localStorage.removeItem("jobprep_editor_unlocked")
          localStorage.removeItem("jobprep_ats_unlocked")
          window.dispatchEvent(new Event("jobprep_unlocked"))
        }
      })
      .catch(() => {
        // Keep existing localStorage unlock state intact on transient network/server errors
      })
      .finally(() => {
        if (!cancelled) setCheckedUserId(currentUserId)
      })

    return () => {
      cancelled = true
    }
  }, [user?.id])

  useEffect(() => {
    if (!unlockCheckDone || !GATED_HREFS.has(pathname)) return
    const lockState = getRouteLockState(pathname, {
      isAnalysisUnlocked: isUnlocked,
      isEditorUnlocked,
      isAtsUnlocked,
      hasJobDescription,
    })
    if (lockState.locked) {
      router.replace(lockState.fallbackRoute)
    }
  }, [
    unlockCheckDone,
    isUnlocked,
    isEditorUnlocked,
    isAtsUnlocked,
    hasJobDescription,
    pathname,
    router,
  ])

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
      clearAuthSession()
    } catch (e) {
      console.error("Sign out error:", e)
    }
    toast.info("Signed out successfully.")
    router.push("/login")
  }

  return (
    <>
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border px-4 py-3.5 group-data-[collapsible=icon]:px-2 group-data-[collapsible=icon]:py-3">
        <Tooltip disabled={state !== "collapsed" || isMobile}>
          <TooltipTrigger
            render={
              <Link
                href="/dashboard"
                onClick={() => {
                  if (isMobile) setOpenMobile(false)
                }}
                className="flex items-center gap-2.5 rounded-lg focus:outline-none group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-1"
              >
                <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-[#7c3aed] to-[#06b6d4] text-sm font-extrabold text-white shadow-[0_0_20px_rgba(124,58,237,0.35)]">
                  JP
                </div>
                <div className="min-w-0 flex flex-col group-data-[collapsible=icon]:hidden">
                  <span className="truncate text-base leading-[1.1] font-extrabold tracking-tight text-white">
                    JobPrep <span className="text-cyan-400">AI</span>
                    <span className="2t-3 ml-5 inline-flex w-fit items-center rounded-full border border-cyan-400/25 bg-cyan-400/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-cyan-300">
                    1.1.2
                  </span>
                  </span>
                  
                </div>
                <span className="hidden items-center rounded-full border border-cyan-400/25 bg-cyan-400/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold leading-none text-cyan-300 group-data-[collapsible=icon]:inline-flex">
                  v1
                </span>
              </Link>
            }
          />
          <TooltipContent side="right" sideOffset={8} align="center">
            JobPrep AI v1
          </TooltipContent>
        </Tooltip>
      </SidebarHeader>

      <SidebarContent className="px-2 py-2">
        {navigation.map((section) => {
          const totalSteps = section.isStepper ? section.items.length : 0
          const completedTrackPercent =
            totalSteps > 1
              ? Math.min(100, Math.max(0, ((currentStep - 1) / (totalSteps - 1)) * 100))
              : 0

          return (
            <SidebarGroup className="py-1" key={section.label}>
              <SidebarGroupLabel className="px-2 text-[10px] font-bold uppercase tracking-[0.18em] text-sidebar-foreground/45 flex items-center justify-between">
                <span>{section.label}</span>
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
                    const itemLockState = isGated
                      ? getRouteLockState(item.href, {
                          isAnalysisUnlocked: isUnlocked,
                          isEditorUnlocked,
                          isAtsUnlocked,
                          hasJobDescription,
                        })
                      : { locked: false, fallbackRoute: item.href }
                    const isItemDisabled = itemLockState.locked

                    const isActive =
                      pathname === item.href ||
                      pathname === `/user${item.href}` ||
                      (item.href === "/resume" &&
                        (pathname.startsWith("/resume/") || pathname.startsWith("/user/resume/")))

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
                            tooltip={item.title}
                            className="min-h-[44px] lg:min-h-0 lg:h-9 rounded-lg text-[13px] font-medium opacity-45 cursor-not-allowed hover:bg-transparent hover:text-sidebar-foreground flex items-center pr-9"
                            onClick={(e) => {
                              e.preventDefault()
                              if (isMobile) setOpenMobile(false)
                              router.push(itemLockState.fallbackRoute)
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
                          render={
                            <Link
                              href={item.href}
                              onClick={() => {
                                if (item.href === "/ats-analysis") {
                                  try {
                                    localStorage.removeItem("jobprep_needs_ats_scan")
                                  } catch {}
                                }
                                if (isMobile) setOpenMobile(false)
                              }}
                            />
                          }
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

      <SidebarFooter className="border-t border-sidebar-border p-2.5 group-data-[collapsible=icon]:px-2">
        <div className="flex items-center gap-2 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:items-center">
          <DropdownMenu open={isUserMenuOpen} onOpenChange={setIsUserMenuOpen}>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  aria-label="Open account menu"
                  title={
                    state === "collapsed" && !isMobile
                      ? user?.fullName || "Your account"
                      : undefined
                  }
                  className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl border border-violet-500/45 bg-white/[0.04] px-2.5 py-2 text-left transition hover:border-violet-400/75 hover:bg-white/[0.08] focus:outline-none group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:flex-none group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
                >
                  <div className="flex min-w-0 items-center gap-2.5 group-data-[collapsible=icon]:gap-0">
                    {user?.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={user.avatarUrl}
                        alt={user.fullName || "User Avatar"}
                        className="size-7 shrink-0 rounded-full border border-violet-500/40 object-cover shadow-sm shadow-violet-500/30"
                      />
                    ) : (
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-violet-500 to-cyan-400 text-[11px] font-bold text-white">
                        {initials}
                      </span>
                    )}
                    <span className="truncate text-[13px] font-semibold text-white group-data-[collapsible=icon]:hidden">
                      {user?.fullName || "Your account"}
                    </span>
                  </div>
                  {isUserMenuOpen ? (
                    <ChevronUp className="size-4 shrink-0 text-sidebar-foreground/75 group-data-[collapsible=icon]:hidden" />
                  ) : (
                    <ChevronDown className="size-4 shrink-0 text-sidebar-foreground/75 group-data-[collapsible=icon]:hidden" />
                  )}
                </button>
              }
            />
            <DropdownMenuContent
              side="top"
              align="start"
              sideOffset={8}
              className="dark w-[236px] min-w-(--anchor-width) rounded-xl border border-white/12 bg-[#13122b] p-1.5 text-white shadow-2xl shadow-black/60"
            >
              <div className="px-2.5 py-2">
                <p className="truncate text-sm font-semibold text-white">
                  {user?.fullName || "Your account"}
                </p>
                {user?.email && (
                  <p className="truncate text-xs text-slate-400">
                    {user.email}
                  </p>
                )}
              </div>
              <DropdownMenuSeparator className="my-1 bg-white/10" />
              <DropdownMenuItem
                onClick={() => {
                  if (isMobile) setOpenMobile(false)
                  router.push("/profile")
                }}
                className="cursor-pointer gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-200 focus:bg-violet-500/20 focus:text-white"
              >
                <UserRound className="size-4 text-slate-400" />
                <span>General Profile</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  if (isMobile) setOpenMobile(false)
                  router.push("/profile/security")
                }}
                className="cursor-pointer gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-200 focus:bg-yellow-500/15 focus:text-yellow-300"
              >
                <ShieldCheck className="size-4 text-yellow-400/80" />
                <span>Security &amp; Password</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  if (isMobile) setOpenMobile(false)
                  router.push("/profile/danger-zone")
                }}
                className="cursor-pointer gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-red-300 focus:bg-red-500/15 focus:text-red-200"
              >
                <AlertTriangle className="size-4 text-red-400" />
                <span>Danger Zone</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator className="my-1 bg-white/10" />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => setIsSignOutConfirmOpen(true)}
                className="cursor-pointer gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-red-300 focus:bg-red-500/15 focus:text-red-200"
              >
                <LogOut className="size-4" />
                <span>Sign Out</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Tooltip>
            <TooltipTrigger
              render={
                <SidebarTrigger
                  aria-label="Toggle navigation sidebar"
                  className="size-8 shrink-0 rounded-lg text-sidebar-foreground hover:bg-white/10 hover:text-white"
                />
              }
            />
            <TooltipContent side="right" sideOffset={8} align="center">
              {state === "collapsed" ? "Expand sidebar" : "Collapse sidebar"}
            </TooltipContent>
          </Tooltip>
        </div>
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
