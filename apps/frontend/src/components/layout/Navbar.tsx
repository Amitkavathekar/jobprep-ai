"use client"

import { useState } from "react"
import Link from "next/link"
import { Menu, X } from "lucide-react"
import { Button } from "@/components/ui/button"

interface NavLink {
  label: string
  href: string
}

const navLinks: NavLink[] = [
  { label: "Trusted", href: "#trusted" },
  { label: "About", href: "#about" },
  { label: "Modules", href: "#modules" },
  { label: "Workflow", href: "#workflow" },
  { label: "Membership Plans", href: "#pricing" },
]

export default function Navbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  return (
    <header className="sticky top-0 z-50 w-full border-b border-white/10 bg-[#07071a]/85 backdrop-blur-xl transition-all">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-10 2xl:max-w-screen-2xl">
        <Link href="/" className="group flex min-w-0 cursor-pointer items-center gap-2.5 sm:gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-[#7c3aed] to-[#06b6d4] text-base font-extrabold text-white shadow-[0_0_20px_rgba(124,58,237,0.4)] transition-all group-hover:shadow-[0_0_25px_rgba(6,182,212,0.5)] sm:h-9.5 sm:w-9.5">
            JP
          </div>
          <div className="min-w-0">
            <div className="truncate text-base leading-[1.1] font-extrabold tracking-tight text-white sm:text-[18px]">
              JobPrep <span className="text-[#06b6d4]">AI</span>
            </div>
            <div className="truncate text-[10px] font-medium text-slate-400/60">
              Enterprise Career Platform
            </div>
          </div>
        </Link>

        <nav className="hidden items-center gap-7 lg:flex">
          {navLinks.map((e) => (
            <a
              key={e.href}
              href={e.href}
              className="cursor-pointer text-[13px] font-medium text-slate-300/75 transition-colors hover:text-white"
            >
              {e.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <Button
            nativeButton={false}
            render={<Link href="/login" />}
            variant="outline"
            size="lg"
            className="rounded-lg border-white/12 bg-white/6 px-4.5 text-[13px] font-medium text-[#cbd5e1] transition-all hover:bg-white/10 hover:text-white"
          >
            Login
          </Button>
          <Button
            nativeButton={false}
            render={<Link href="/register" />}
            variant="default"
            size="lg"
            className="rounded-lg bg-linear-to-br from-[#7c3aed] to-[#06b6d4] px-5 text-[13px] font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.35)] transition-all hover:opacity-95 hover:shadow-[0_0_25px_rgba(124,58,237,0.5)]"
          >
            Sign up
          </Button>
        </div>

        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus:outline-none lg:hidden"
          aria-controls="mobile-navigation"
          aria-expanded={mobileMenuOpen}
          aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
        >
          {mobileMenuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {mobileMenuOpen && (
        <div
          id="mobile-navigation"
          className="border-t border-white/10 bg-[#07071a]/95 px-4 py-4 backdrop-blur-xl sm:px-6 lg:hidden"
        >
          <nav className="flex flex-col gap-1">
            {navLinks.map((e) => (
              <a
                key={e.href}
                href={e.href}
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
              >
                {e.label}
              </a>
            ))}
          </nav>

          <div className="mt-4 flex flex-col gap-2.5 border-t border-white/10 pt-4 sm:flex-row">
            <Button
              nativeButton={false}
              render={<Link href="/login" onClick={() => setMobileMenuOpen(false)} />}
              variant="outline"
              size="lg"
              className="min-h-[44px] w-full rounded-lg border-white/12 bg-white/6 text-sm font-medium text-[#cbd5e1] transition-all hover:bg-white/10 hover:text-white sm:flex-1"
            >
              Login
            </Button>
            <Button
              nativeButton={false}
              render={<Link href="/register" onClick={() => setMobileMenuOpen(false)} />}
              variant="default"
              size="lg"
              className="min-h-[44px] w-full rounded-lg bg-linear-to-br from-[#7c3aed] to-[#06b6d4] text-sm font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.35)] transition-all hover:opacity-95 sm:flex-1"
            >
              Sign up
            </Button>
          </div>
        </div>
      )}
    </header>
  )
}
