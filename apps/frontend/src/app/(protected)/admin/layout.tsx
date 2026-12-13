"use client";

import React, { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { toast } from "sonner";
import AdminSidebar from "@/components/admin-sidebar";
import AdminNotificationBell from "@/features/admin/components/AdminNotificationBell";
import AdminNotificationsWidget from "@/features/admin/components/AdminNotificationsWidget";
import { ConfirmModal } from "@/components/common";
import { usePathname, useRouter } from "next/navigation";
import { AdminScreen } from "@/types";
import { clearAuthSession, isAuthenticated, logoutUser, syncAuthSessionFromStorage } from "@/lib/auth";
import { fetchDeletionRequestsApi } from "@/services/adminUserService";

export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [isOpen, setIsOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [pendingDeletionCount, setPendingDeletionCount] = useState(0);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!isAuthenticated()) {
      logoutUser("/login");
      return;
    }
    syncAuthSessionFromStorage();

    let active = true;
    let lastSyncedAt = 0;
    const syncDeletionCount = async (force = false) => {
      const data = await fetchDeletionRequestsApi({ force });
      lastSyncedAt = Date.now();
      if (active) {
        setPendingDeletionCount(data.pendingCount || 0);
      }
    };
    void syncDeletionCount();

    const handleUpdated = () => {
      void syncDeletionCount(true);
    };
    const handleFocus = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (Date.now() - lastSyncedAt >= 15_000) {
        void syncDeletionCount();
      }
    };
    window.addEventListener("admin-deletion-requests-updated", handleUpdated);
    window.addEventListener("focus", handleFocus);
    return () => {
      active = false;
      window.removeEventListener("admin-deletion-requests-updated", handleUpdated);
      window.removeEventListener("focus", handleFocus);
    };
  }, []);

  const getActiveScreen = (): AdminScreen => {
    if (pathname.includes("/membership") || pathname.includes("/plans")) return "admin-membership";
    if (pathname.includes("/coupons")) return "admin-coupons";
    if (pathname.includes("/users")) return "admin-users";
    if (pathname.includes("/support")) return "admin-support";
    if (pathname.includes("/ai-models")) return "admin-ai-models";
    if (pathname.includes("/notifications")) return "admin-notifications";
    if (pathname.includes("/activity-log")) return "admin-activity-log";
    return "admin-dashboard";
  };

  const handleNavigate = (screen: AdminScreen) => {
    const routeMap: Record<string, string> = {
      "admin-dashboard": "/dashboard",
      "admin-membership": "/plans",
      "admin-coupons": "/coupons",
      "admin-users": "/users",
      "admin-support": "/support-tickets",
      "admin-ai-models": "/ai-models",
      "admin-notifications": "/notifications",
      "admin-activity-log": "/activity-log",
    };
    const route = routeMap[screen] || "/dashboard";
    setMobileMenuOpen(false);
    router.push(route);
  };

  const handleLogout = () => {
    setIsLogoutConfirmOpen(false);
    setMobileMenuOpen(false);
    try {
      localStorage.clear();
      clearAuthSession();
    } catch (e) {
      console.error("Sign out error:", e);
    }
    toast.info("Signed out of Admin Portal.");
    router.push("/login");
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#0a0a1a]">
      {/* Desktop Sidebar (lg and above) */}
      <div className="hidden lg:flex">
        <AdminSidebar
          active={getActiveScreen()}
          onNavigate={handleNavigate}
          onLogout={() => setIsLogoutConfirmOpen(true)}
          isOpen={isOpen}
          onToggle={() => setIsOpen(!isOpen)}
          pendingDeletionCount={pendingDeletionCount}
        />
      </div>

      {/* Mobile / Tablet Slide-over Drawer (below lg) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Admin navigation menu"
        >
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex h-full">
            <AdminSidebar
              active={getActiveScreen()}
              onNavigate={handleNavigate}
              onLogout={() => setIsLogoutConfirmOpen(true)}
              isOpen={true}
              onToggle={() => setMobileMenuOpen(false)}
              isMobileDrawer
              pendingDeletionCount={pendingDeletionCount}
            />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Mobile / Tablet Header with Hamburger & Notification Bell */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/10 bg-[#0a0a1c]/90 px-4 backdrop-blur-xl lg:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? "Close admin menu" : "Open admin menu"}
              aria-expanded={mobileMenuOpen}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
            >
              {mobileMenuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
            <div className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-full bg-linear-to-br from-pink-500 to-violet-500 text-[11px] font-extrabold text-white">
                SA
              </span>
              <span className="text-sm font-extrabold text-white">Admin Portal</span>
            </div>
          </div>

          <AdminNotificationBell />
        </header>

        <main className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
          {children}
        </main>
      </div>

      <AdminNotificationsWidget />

      <ConfirmModal
        isOpen={isLogoutConfirmOpen}
        title="Sign Out Admin?"
        message="Are you sure you want to sign out of the Admin Portal?"
        confirmText="Sign Out"
        cancelText="Cancel"
        onCancel={() => setIsLogoutConfirmOpen(false)}
        onConfirm={handleLogout}
      />
    </div>
  );
}
