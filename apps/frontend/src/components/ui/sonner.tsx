"use client"

import { usePathname } from "next/navigation"
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { cn } from "@/lib/utils"

const ADMIN_PATH_PREFIXES = [
  "/admin",
  "/admin-dashboard",
  "/plans",
  "/membership",
  "/coupons",
  "/users",
  "/support-tickets",
  "/ai-models",
  "/notifications",
  "/activity-log",
  "/payments",
  "/roles-permissions",
]

function Toaster({
  className,
  position = "top-right",
  ...props
}: ToasterProps) {
  const pathname = usePathname()
  const isAdminModule =
    ADMIN_PATH_PREFIXES.some(
      (prefix) => pathname === prefix || pathname?.startsWith(`${prefix}/`)
    ) ||
    (pathname === "/dashboard" &&
      typeof document !== "undefined" &&
      document.cookie.includes("user_role=admin"))

  return (
    <Sonner
      theme="dark"
      position={position}
      duration={3000}
      closeButton
      data-module={isAdminModule ? "admin" : "user"}
      className={cn(
        "toaster group",
        isAdminModule ? "toaster-admin" : "toaster-user",
        className
      )}
      icons={{
        success: <CircleCheckIcon className="size-4 shrink-0" />,
        info: <InfoIcon className="size-4 shrink-0" />,
        warning: <TriangleAlertIcon className="size-4 shrink-0" />,
        error: <OctagonXIcon className="size-4 shrink-0" />,
        loading: <Loader2Icon className="size-4 shrink-0 animate-spin" />,
      }}
      toastOptions={{
        duration: 3000,
        classNames: {
          toast:
            "group toast font-sans backdrop-blur-xl rounded-xl border shadow-2xl",
          title: "text-[13px] font-semibold leading-snug",
          description: "text-xs leading-relaxed opacity-90",
          actionButton:
            "rounded-lg px-2.5 py-1 text-xs font-semibold text-white transition-all",
          cancelButton:
            "rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-white/10",
          closeButton:
            "border-white/15 bg-[#0d0d2b]/90 text-slate-300 hover:bg-white/15 hover:text-white",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
