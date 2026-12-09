"use client"

import { useState, useSyncExternalStore } from "react"
import dynamic from "next/dynamic"
import { ArrowUpRight, ScanSearch, UserRound } from "lucide-react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import UserNotificationBell from "@/components/UserNotificationBell"
import type { DashboardUser } from "../types"

const AtsScannerModal = dynamic(
  () => import("./ats-scanner-modal").then((m) => m.AtsScannerModal),
  { ssr: false }
)

interface DashboardHeaderProps {
  user: DashboardUser | null
}

function subscribeNoop() {
  return () => {}
}

function getClientGreeting() {
  const hour = new Date().getHours()
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"
}

function getServerGreeting() {
  return "Welcome"
}

export function DashboardHeader({ user }: DashboardHeaderProps) {
  const [showAtsModal, setShowAtsModal] = useState(false)
  const firstName = user?.fullName?.trim().split(/\s+/)[0] || ""
  const greeting = useSyncExternalStore(
    subscribeNoop,
    getClientGreeting,
    getServerGreeting
  )

  return (
    <header className="mt-1 mb-2 flex flex-col gap-4 sm:mt-2 lg:flex-row lg:items-center lg:justify-between lg:gap-5">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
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
            
          </span>
        </h1>
      </div>
      <div className="flex flex-col gap-2 min-[481px]:flex-row min-[481px]:flex-wrap min-[481px]:items-center">
        <div className="flex items-center gap-2 max-[480px]:justify-between">
          <UserNotificationBell />
          <Button
            type="button"
            className="min-h-[44px] flex-1 border-violet-500/30 bg-violet-500/10 text-violet-300 hover:bg-violet-500/20 cursor-pointer sm:min-h-[36px] sm:flex-none"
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
        </div>
        <Button
          className="min-h-[44px] w-full border-0 bg-linear-to-r from-violet-500 to-cyan-500 text-white shadow-lg shadow-cyan-500/15 hover:brightness-110 min-[481px]:w-auto sm:min-h-[36px]"
          onClick={() => setShowAtsModal(true)}
        >
          <ScanSearch aria-hidden="true" />
          Check ATS Score
        </Button>
        <Button
          className="min-h-[44px] w-full border-0 bg-linear-to-r from-violet-600 to-cyan-600 text-white hover:brightness-110 min-[481px]:w-auto sm:min-h-[36px]"
          nativeButton={false}
          render={<Link href="/resume" />}
        >
          + New Analysis
          <ArrowUpRight data-icon="inline-end" />
        </Button>
      </div>
      {showAtsModal && (
        <AtsScannerModal
          key={user?.professionalTitle || "Senior Frontend Engineer"}
          initialJobRole={user?.professionalTitle || "Senior Frontend Engineer"}
          onOpenChange={setShowAtsModal}
          open={showAtsModal}
        />
      )}
    </header>
  )
}
