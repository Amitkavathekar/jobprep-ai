"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LANDING_NAV_LINKS } from "../data/landingContent";

export interface LandingNavbarProps {
  isAuthenticated: boolean;
  onSignOut: () => void;
  onScrollToSection: (sectionId: string) => void;
}

export function LandingNavbar({
  isAuthenticated,
  onSignOut,
  onScrollToSection,
}: LandingNavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavClick = (sectionId: string) => {
    setMobileMenuOpen(false);
    onScrollToSection(sectionId);
  };

  return (
    <header className="sticky top-0 z-[100] w-full border-b border-white/10 bg-[#07071a]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 sm:px-6 md:h-[72px] lg:px-10 2xl:max-w-screen-2xl">
        <button
          type="button"
          onClick={() => handleNavClick("hero")}
          className="group flex min-w-0 cursor-pointer items-center gap-2.5 text-left focus:outline-none sm:gap-3"
          aria-label="JobPrep AI Home"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-cyan-500 text-base font-extrabold text-white shadow-[0_0_20px_rgba(124,58,237,0.4)] transition-transform duration-200 group-hover:scale-105 sm:h-10 sm:w-10">
            JP
          </div>
          <div className="min-w-0">
            <div className="truncate text-base leading-tight font-extrabold tracking-tight text-white sm:text-lg">
              JobPrep <span className="text-cyan-400">AI</span>
            </div>
            <div className="truncate text-[10px] font-medium text-slate-400">
              AI Career Preparation Platform
            </div>
          </div>
        </button>

        <nav
          aria-label="Primary Navigation"
          className="hidden items-center gap-7 lg:flex"
        >
          {LANDING_NAV_LINKS.map((link) => (
            <button
              key={link.sectionId}
              type="button"
              onClick={() => handleNavClick(link.sectionId)}
              className="cursor-pointer text-[13px] font-medium text-slate-300 transition-colors hover:text-white"
            >
              {link.label}
            </button>
          ))}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          {isAuthenticated ? (
            <>
              <Button
                nativeButton={false}
                render={<Link href="/dashboard" />}
                variant="ghost"
                size="sm"
                className="h-auto cursor-pointer rounded-lg px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-white/10"
              >
                Dashboard
              </Button>
              <Button
                type="button"
                onClick={onSignOut}
                size="sm"
                className="h-auto cursor-pointer rounded-lg border border-red-500/30 bg-red-500/15 px-4 py-2 text-[13px] font-semibold text-red-400 transition-all hover:bg-red-500/25"
              >
                Sign out
              </Button>
            </>
          ) : (
            <>
              <Button
                nativeButton={false}
                render={<Link href="/login" />}
                variant="ghost"
                size="sm"
                className="h-auto cursor-pointer rounded-lg px-4 py-2 text-[13px] font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
              >
                Login
              </Button>
              <Button
                nativeButton={false}
                render={<Link href="/register" />}
                size="sm"
                className="h-auto cursor-pointer rounded-lg bg-gradient-to-r from-violet-600 to-cyan-500 px-5 py-2 text-[13px] font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.35)] transition-all hover:scale-105 hover:from-violet-500 hover:to-cyan-400"
              >
                Sign Up
              </Button>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-200 transition-colors hover:bg-white/10 hover:text-white focus:outline-none lg:hidden"
          aria-controls="landing-mobile-menu"
          aria-expanded={mobileMenuOpen}
          aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
        >
          {mobileMenuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {mobileMenuOpen && (
        <div
          id="landing-mobile-menu"
          className="border-t border-white/10 bg-[#07071a]/95 px-4 py-4 backdrop-blur-xl sm:px-6 lg:hidden"
        >
          <nav aria-label="Mobile Navigation" className="flex flex-col gap-1">
            {LANDING_NAV_LINKS.map((link) => (
              <button
                key={link.sectionId}
                type="button"
                onClick={() => handleNavClick(link.sectionId)}
                className="flex min-h-[44px] w-full cursor-pointer items-center rounded-lg px-3 text-left text-sm font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
              >
                {link.label}
              </button>
            ))}
          </nav>

          <div className="mt-4 flex flex-col gap-2.5 border-t border-white/10 pt-4 sm:flex-row">
            {isAuthenticated ? (
              <>
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href="/dashboard"
                      onClick={() => setMobileMenuOpen(false)}
                    />
                  }
                  variant="outline"
                  className="min-h-[44px] w-full cursor-pointer rounded-lg border-white/15 bg-white/5 text-sm font-medium text-white hover:bg-white/10 sm:flex-1"
                >
                  Dashboard
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onSignOut();
                  }}
                  className="min-h-[44px] w-full cursor-pointer rounded-lg border border-red-500/30 bg-red-500/15 text-sm font-semibold text-red-400 hover:bg-red-500/25 sm:flex-1"
                >
                  Sign out
                </Button>
              </>
            ) : (
              <>
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href="/login"
                      onClick={() => setMobileMenuOpen(false)}
                    />
                  }
                  variant="outline"
                  className="min-h-[44px] w-full cursor-pointer rounded-lg border-white/15 bg-white/5 text-sm font-medium text-white hover:bg-white/10 sm:flex-1"
                >
                  Login
                </Button>
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href="/register"
                      onClick={() => setMobileMenuOpen(false)}
                    />
                  }
                  className="min-h-[44px] w-full cursor-pointer rounded-lg bg-gradient-to-r from-violet-600 to-cyan-500 text-sm font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.35)] hover:from-violet-500 hover:to-cyan-400 sm:flex-1"
                >
                  Sign Up
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
