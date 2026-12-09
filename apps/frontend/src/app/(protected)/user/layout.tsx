import { AppSidebar } from "@/components/app-sidebar"
import {
  SidebarProvider,
  SidebarTrigger,
  SidebarInset,
} from "@/components/ui/sidebar"
import MembershipModalProvider from "@/components/MembershipModalProvider"
import CompleteProfileModalProvider from "@/components/CompleteProfileModalProvider"
import FloatingSupportWidget from "@/components/FloatingSupportWidget"
import UserNotificationsWidget from "@/components/UserNotificationsWidget"
import { AccountStatusGate } from "@/components/AccountStatusGate"

export default function UserLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <SidebarProvider
      className="bg-[#0b0a20] [--sidebar:rgba(255,255,255,0.03)] [--sidebar-accent:#39216d] [--sidebar-accent-foreground:#ffffff] [--sidebar-border:rgba(255,255,255,0.08)] [--sidebar-foreground:#a5a0bf] [--sidebar-primary:#7c3aed] [--sidebar-primary-foreground:#ffffff]"
      style={
        {
          "--sidebar": "rgba(255, 255, 255, 0.03)",
          "--sidebar-border": "rgba(255, 255, 255, 0.08)",
        } as React.CSSProperties
      }
    >
      <AppSidebar />
      <SidebarInset className="min-h-svh min-w-0 overflow-x-hidden bg-[#0b0a20] text-white">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-white/10 bg-[#0b0a20]/90 px-4 backdrop-blur-md lg:hidden">
          <div className="flex items-center gap-2.5">
            <SidebarTrigger
              aria-label="Open navigation menu"
              className="min-h-[44px] min-w-[44px] text-slate-300 hover:bg-white/10 hover:text-white"
            />
            <span className="text-sm font-extrabold tracking-tight text-white">
              JobPrep <span className="text-cyan-400">AI</span>
            </span>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 pb-8 pt-3 sm:px-6 md:px-7 lg:px-8">
          <AccountStatusGate>{children}</AccountStatusGate>
        </div>
      </SidebarInset>
      <MembershipModalProvider />
      <CompleteProfileModalProvider />
      <UserNotificationsWidget />
      <FloatingSupportWidget />
    </SidebarProvider>
  )
}

