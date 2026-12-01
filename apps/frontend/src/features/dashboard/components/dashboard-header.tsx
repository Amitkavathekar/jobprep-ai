import { useState } from "react"
import { ArrowUpRight, ScanSearch, UserRound } from "lucide-react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import UserNotificationBell from "@/components/UserNotificationBell"
import { AtsScannerModal } from "./ats-scanner-modal"
import type { DashboardUser } from "../types"

interface DashboardHeaderProps {
  user: DashboardUser | null
}

export function DashboardHeader({ user }: DashboardHeaderProps) {
  const [showAtsModal, setShowAtsModal] = useState(false)
  const firstName = user?.fullName?.trim().split(/\s+/)[0] || ""
  const hour = new Date().getHours()
  const greeting =
    hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"

  return (
    <header className="mt-2 mb-2 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center gap-3 min-w-0">
        {user?.avatarUrl && (
          <img
            src={user.avatarUrl}
            alt={user.fullName || "User Profile Photo"}
            className="size-11 shrink-0 rounded-full object-cover border-2 border-violet-500/40 shadow-md shadow-violet-500/20"
          />
        )}
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-[26px]">
            {greeting}
            {firstName && (
              <>
                ,{" "}
                <span className="bg-linear-to-r from-violet-400 to-cyan-300 bg-clip-text text-transparent">
                  {firstName}
                </span>
              </>
            )}
            <span aria-hidden="true" className="ml-2">
              👋
            </span>
          </h1>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <UserNotificationBell />
        <Button
          type="button"
          className="border-violet-500/30 bg-violet-500/10 text-violet-300 hover:bg-violet-500/20 cursor-pointer"
          onClick={() => {
            if (typeof window !== "undefined") {
              window.dispatchEvent(new Event("open-complete-profile-modal"));
            }
          }}
          variant="outline"
        >
          <UserRound aria-hidden="true" />
          Edit Complete Profile
        </Button>
        <Button
          className="border-0 bg-linear-to-r from-violet-500 to-cyan-500 text-white shadow-lg shadow-cyan-500/15 hover:brightness-110"
          onClick={() => setShowAtsModal(true)}
        >
          <ScanSearch aria-hidden="true" />
          Check ATS Score
        </Button>
        <Button
          className="border-0 bg-linear-to-r from-violet-600 to-cyan-600 text-white hover:brightness-110"
          nativeButton={false}
          render={<Link href="/user/resume" />}
        >
          + New Analysis
          <ArrowUpRight data-icon="inline-end" />
        </Button>
      </div>
      <AtsScannerModal
        key={user?.professionalTitle || "Senior Frontend Engineer"}
        initialJobRole={user?.professionalTitle || "Senior Frontend Engineer"}
        onOpenChange={setShowAtsModal}
        open={showAtsModal}
      />
    </header>
  )
}
