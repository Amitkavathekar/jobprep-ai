"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Menu, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PricingCard, type PricingPlan } from "@/components/landing/PricingCard";
import api from "@/lib/axios";

export default function LandingPage() {
  const router = useRouter();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [plans, setPlans] = useState<PricingPlan[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    // Fetch live plans from MongoDB
    api.get("/admin/plans")
      .then((res) => {
        if (res.data?.success && Array.isArray(res.data.data) && res.data.data.length > 0) {
          const visiblePlans = res.data.data.filter((p: any) => p.status !== "Archived");
          const mapped: PricingPlan[] = visiblePlans.map((p: any) => ({
            name: p.name,
            description: p.description,
            badge: p.duration,
            tag: p.badge,
            priceINR: p.priceINR,
            period: `/${p.duration?.toLowerCase() || "month"}`,
            moEquivalent: `₹${Math.round(p.priceINR / (p.months || 1))}/mo`,
            mockLimit: p.mockLimit || "10 AI Interviews",
            atsLimit: p.atsLimit || "25 Resume Scans",
            popular: Boolean(p.popular),
            isElite: p.name?.toLowerCase().includes("elite"),
            color: p.popular
              ? "text-violet-500"
              : p.name?.toLowerCase().includes("elite")
              ? "text-amber-500"
              : "text-cyan-500",
            bgBorder: p.popular
              ? "border-violet-600 bg-gradient-to-b from-violet-600/20 to-slate-900 shadow-[0_20px_40px_rgba(124,58,237,0.3)]"
              : p.name?.toLowerCase().includes("elite")
              ? "border-amber-500/50 bg-gradient-to-b from-amber-500/10 to-slate-900"
              : "border-white/10",
            features: p.features || [],
            cta: `Get ${p.name} Plan`,
          }));
          setPlans(mapped);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
    const userStr = typeof window !== "undefined" ? localStorage.getItem("user") : null;
    let role: string | null = null;
    if (userStr) {
      try {
        const u = JSON.parse(userStr);
        role = u?.role;
      } catch (e) {}
    }
    setIsAuthenticated(!!token);
    setUserRole(role);
    if (token && role) {
      document.cookie = `user_role=${encodeURIComponent(role === "admin" ? "admin" : "user")}; path=/; SameSite=Lax`;
    }
  }, []);

  const handleSignOut = () => {
    try {
      localStorage.clear();
      sessionStorage.clear();
      document.cookie = "token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
      document.cookie = "user_role=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
    } catch (e) {
      console.error("Sign out error:", e);
    }
    setIsAuthenticated(false);
    setUserRole(null);
    toast.info("Signed out successfully.");
    router.push("/login");
  };

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[#07071a] font-sans text-slate-200 selection:bg-cyan-500/30">
      <header className="sticky top-0 z-[100] w-full border-b border-white/10 bg-[#07071a]/85 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-3 sm:px-6 md:py-4 lg:px-10 2xl:max-w-screen-2xl">
          <div
            className="group flex min-w-0 cursor-pointer items-center gap-2.5 sm:gap-3"
            onClick={() => scrollToSection("hero")}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-cyan-500 text-base font-extrabold text-white shadow-[0_0_20px_rgba(124,58,237,0.4)] transition-transform group-hover:scale-105 sm:h-10 sm:w-10">
              JP
            </div>
            <div className="min-w-0">
              <div className="truncate text-base font-extrabold tracking-tight text-white leading-tight sm:text-lg">
                JobPrep <span className="text-cyan-500">AI</span>
              </div>
              <div className="truncate text-[10px] font-medium text-slate-400">
                Enterprise Career Platform
              </div>
            </div>
          </div>

          <nav className="hidden items-center gap-7 lg:flex">
            {[
              { label: "Trusted", id: "trusted" },
              { label: "About", id: "about" },
              { label: "Modules", id: "modules" },
              { label: "Workflow", id: "workflow" },
              { label: "Membership Plans", id: "pricing" },
            ].map((link) => (
              <button
                key={link.id}
                onClick={() => scrollToSection(link.id)}
                className="text-[13px] font-medium text-slate-300 transition-colors hover:text-white cursor-pointer"
              >
                {link.label}
              </button>
            ))}
          </nav>

          <div className="hidden items-center gap-3 lg:flex">
            {isAuthenticated ? (
              <>
                <Button
                  onClick={() =>
                    router.push("/dashboard")
                  }
                  variant="ghost"
                  size="sm"
                  className="rounded-lg px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-white/10 h-auto cursor-pointer"
                >
                  Dashboard
                </Button>
                <Button
                  onClick={handleSignOut}
                  size="sm"
                  className="rounded-lg border border-red-500/30 bg-red-500/15 px-4 py-2 text-[13px] font-semibold text-red-400 hover:bg-red-500/25 transition-all cursor-pointer h-auto"
                >
                  Sign out
                </Button>
              </>
            ) : (
              <>
                <Button
                  onClick={() => router.push("/login")}
                  variant="ghost"
                  size="sm"
                  className="rounded-lg px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-white/10 h-auto cursor-pointer"
                >
                  Login
                </Button>
                <Button
                  onClick={() => router.push("/register")}
                  size="sm"
                  className="rounded-lg bg-gradient-to-r from-violet-600 to-cyan-500 px-5 py-2 text-[13px] font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.35)] transition-all hover:scale-105 hover:from-violet-500 hover:to-cyan-400 h-auto cursor-pointer"
                >
                  Sign up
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
            <nav className="flex flex-col gap-1">
              {[
                { label: "Trusted", id: "trusted" },
                { label: "About", id: "about" },
                { label: "Modules", id: "modules" },
                { label: "Workflow", id: "workflow" },
                { label: "Membership Plans", id: "pricing" },
              ].map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => scrollToSection(link.id)}
                  className="flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-sm font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  {link.label}
                </button>
              ))}
            </nav>

            <div className="mt-4 flex flex-col gap-2.5 border-t border-white/10 pt-4 sm:flex-row">
              {isAuthenticated ? (
                <>
                  <Button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      router.push("/dashboard");
                    }}
                    variant="outline"
                    className="min-h-[44px] w-full rounded-lg border-white/15 bg-white/5 text-sm font-medium text-white hover:bg-white/10 sm:flex-1 cursor-pointer"
                  >
                    Dashboard
                  </Button>
                  <Button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      handleSignOut();
                    }}
                    className="min-h-[44px] w-full rounded-lg border border-red-500/30 bg-red-500/15 text-sm font-semibold text-red-400 hover:bg-red-500/25 sm:flex-1 cursor-pointer"
                  >
                    Sign out
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      router.push("/login");
                    }}
                    variant="outline"
                    className="min-h-[44px] w-full rounded-lg border-white/15 bg-white/5 text-sm font-medium text-white hover:bg-white/10 sm:flex-1 cursor-pointer"
                  >
                    Login
                  </Button>
                  <Button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      router.push("/register");
                    }}
                    className="min-h-[44px] w-full rounded-lg bg-gradient-to-r from-violet-600 to-cyan-500 text-sm font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.35)] hover:from-violet-500 hover:to-cyan-400 sm:flex-1 cursor-pointer"
                  >
                    Sign up
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <section
        id="hero"
        className="relative flex min-h-[calc(100vh-70px)] flex-col items-center justify-center border-b border-white/10 px-4 py-14 text-center sm:px-6 sm:py-16 md:py-20 lg:px-10"
        style={{
          background:
            "radial-gradient(ellipse 80% 50% at 50% -20%, rgba(124, 58, 237, 0.3) 0%, transparent 70%), linear-gradient(180deg, #07071a 0%, #0d0d2e 100%)",
        }}
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255, 255, 255, 0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.03) 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />

        <div className="relative z-10 mx-auto max-w-4xl 2xl:max-w-5xl">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-600/15 px-4 py-1.5 text-xs font-semibold text-violet-400 font-mono">
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-500 shadow-[0_0_10px_#06b6d4]" />
            Trusted by 50,000+ candidates
          </div>

          <h1 className="mb-5 text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl md:text-5xl lg:text-6xl">
            A secure AI career platform <br className="hidden md:block" />
            designed for{" "}
            <span className="bg-gradient-to-r from-violet-400 to-cyan-400 bg-clip-text text-transparent">
              enterprise workflows
            </span>
          </h1>

          <p className="mx-auto mb-10 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base md:text-lg">
            Real-time analytics, ATS scanner, AI resume editor, and voice mock
            interview—built to streamline your entire job application lifecycle.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-medium text-slate-400 sm:gap-6 sm:text-[13px] md:gap-8">
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> Secure
            </span>
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-cyan-500" /> Real-Time ATS Analytics
            </span>
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-violet-600" /> Cloud-Based & Instant AI
            </span>
          </div>
        </div>
      </section>

      <section
        id="trusted"
        className="border-b border-white/10 bg-gradient-to-b from-[#0d0d2e] to-[#07071a] px-4 py-14 sm:px-6 sm:py-16 lg:px-10 lg:py-20"
      >
        <div className="mx-auto grid max-w-7xl items-center gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-12 2xl:max-w-screen-2xl">
          <div>
            <h2 className="mb-5 text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl md:text-4xl lg:text-5xl">
              The Future of <br />
              <span className="text-cyan-500">Career & Resume AI</span> <br />
              For Modern Job Seekers
            </h2>
            <p className="mb-7 text-sm leading-relaxed text-slate-300 sm:text-base">
              Upload resumes, match job descriptions, analyze ATS compatibility,
              rewrite sections with AI, practice mock interviews, and view
              analytics from one intelligent career platform.
            </p>

            <div className="mb-5 text-[13px] font-semibold text-violet-400">
              Built for candidates, career switchers, SMEs, and enterprise recruiters.
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                "Job Description Match",
                "ATS Keyword Diagnostic",
                "Live AI Resume Rewriter",
                "Voice Mock Interview",
                "Exportable PDF Reports",
              ].map((feat, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-[13px] text-slate-200"
                >
                  <span className="font-bold text-cyan-500">✓</span>
                  <span>{feat}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl bg-white p-4 text-slate-800 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.5),0_0_40px_rgba(6,182,212,0.2)] transition-transform duration-500 hover:-translate-y-2 sm:p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cyan-500 text-sm font-bold text-white shadow-sm">
                  JP
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">JobPrep AI Dashboard</div>
                  <div className="text-[11px] text-slate-500">Welcome Back 👋</div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="hidden rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 sm:block">
                  📅 Sep 05, 2026
                </span>
                <Button
                  onClick={() =>
                    router.push("/dashboard")
                  }
                  size="sm"
                  className="min-h-[36px] rounded-md bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-violet-700 h-auto cursor-pointer"
                >
                  Open App
                </Button>
              </div>
            </div>

            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-[11px] font-semibold text-slate-500">Total Resumes</div>
                <div className="text-xl font-extrabold text-slate-900">1,248</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-[11px] font-semibold text-slate-500">ATS Match Score</div>
                <div className="text-xl font-extrabold text-violet-600">98.6%</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-[11px] font-semibold text-slate-500">Mock Interview</div>
                <div className="text-xl font-extrabold text-emerald-500">92% Pass</div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.4fr_1fr]">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="mb-3 flex items-center justify-between text-xs font-bold text-slate-900">
                  <span>Skill Match Growth</span>
                  <span className="font-medium text-slate-500">30 Days</span>
                </div>
                <div className="flex h-[75px] items-end gap-2 pb-1">
                  {[45, 55, 62, 70, 68, 85, 92, 98].map((h, i) => (
                    <div
                      key={i}
                      style={{ height: `${h}%` }}
                      className="flex-1 rounded-t-md bg-gradient-to-b from-cyan-500 to-blue-500"
                    />
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center">
                <div className="mb-2 text-xs font-bold text-slate-900">Readiness</div>
                <div className="relative mx-auto mb-1.5 h-[70px] w-[70px]">
                  <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90">
                    <path
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      fill="none"
                      stroke="#e2e8f0"
                      strokeWidth="3.8"
                    />
                    <path
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      fill="none"
                      stroke="#06b6d4"
                      strokeWidth="3.8"
                      strokeDasharray="92, 100"
                    />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center text-xs font-extrabold text-slate-900">
                    98%
                  </div>
                </div>
                <div className="text-[10px] font-bold text-emerald-500">Ready for Interview</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="about" className="border-b border-white/10 bg-[#07071a] px-4 py-14 sm:px-6 sm:py-16 lg:px-10 lg:py-20">
        <div className="mx-auto grid max-w-7xl items-stretch gap-8 lg:grid-cols-[1fr_1.3fr] 2xl:max-w-screen-2xl">
          <div className="flex flex-col justify-center rounded-3xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm sm:p-8 md:p-10">
            <div className="mb-3 text-[13px] font-bold uppercase tracking-[0.08em] text-cyan-500">
              About JobPrep AI
            </div>
            <h3 className="mb-4 text-2xl font-extrabold leading-tight text-white sm:text-3xl">
              Built for candidates & College students that move fast
            </h3>
            <p className="mb-6 text-sm leading-relaxed text-slate-300 sm:text-[15px]">
              JobPrep AI is an enterprise-grade Career & Resume Management System
              that streamlines job matching, document optimization, ATS keyword
              tracking, mock interviews, reporting, and organizational readiness.
            </p>
            <div className="flex flex-wrap gap-3">
              {["Paperless Workflows", "Real-Time Analytics"].map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white"
                >
                  {item}
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
            {[
              {
                badge: "● Match",
                title: "Job & Resume Matching",
                desc: "Upload candidate CVs and target job specs to get instant alignment percentage.",
              },
              {
                badge: "● Diagnostic",
                title: "ATS Keyword Diagnostics",
                desc: "Check parser compatibility, formatting score, and keyword density.",
              },
              {
                badge: "● Editor",
                title: "Live AI Resume Editor",
                desc: "Rewrite bullet points, format sections, and update scores dynamically.",
              },
              {
                badge: "● Reports",
                title: "Reports & Exports",
                desc: "Comprehensive candidate analysis and historical score tracking.",
              },
            ].map((card, i) => (
              <div
                key={i}
                className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm transition-colors hover:bg-white/10 sm:p-6"
              >
                <span className="mb-3 inline-block rounded-md bg-cyan-500/10 px-2.5 py-1 text-[11px] font-bold text-cyan-500">
                  {card.badge}
                </span>
                <h4 className="mb-2 text-base font-bold text-white sm:text-lg">{card.title}</h4>
                <p className="text-[13px] leading-relaxed text-slate-400">{card.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        id="modules"
        className="border-b border-white/10 bg-gradient-to-b from-[#07071a] to-[#0d0d2b] px-4 py-14 sm:px-6 sm:py-16 lg:px-10 lg:py-20"
      >
        <div className="mx-auto max-w-7xl text-center 2xl:max-w-screen-2xl">
          <div className="mb-2 text-[13px] font-bold uppercase tracking-[0.08em] text-cyan-500">
            Core Modules
          </div>
          <h2 className="mb-4 text-2xl font-extrabold text-white sm:text-3xl md:text-4xl">
            Everything you need to run your career—end to end
          </h2>
          <p className="mx-auto mb-10 max-w-2xl text-sm text-slate-300 sm:mb-12 sm:text-base">
            Premium AI workflows for candidate profiles, resume editing, ATS checks,
            interview prep, mock interviews, and analytics.
          </p>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 md:gap-6 lg:grid-cols-3">
            {[
              {
                icon: "⊞",
                title: "Dashboard & KPIs",
                desc: "Role-aware insights, progress tracking & overall readiness KPIs.",
                color: "text-violet-500",
              },
              {
                icon: "✦",
                title: "AI Resume Builder",
                desc: "Understand your resume quality and improve bullet points quickly.",
                color: "text-cyan-500",
              },
              {
                icon: "▣",
                title: "ATS Matching",
                desc: "Score job roles against resumes for maximum recruiter compatibility.",
                color: "text-emerald-500",
              },
              {
                icon: "◉",
                title: "Mock Interview Lab",
                desc: "Run realistic interview simulations with crisp AI-generated feedback.",
                color: "text-orange-400",
              },
              {
                icon: "◎",
                title: "Candidate Reports",
                desc: "Export deeper performance reports and readiness summaries.",
                color: "text-pink-400",
              },
              {
                icon: "⚑",
                title: "Career Analytics",
                desc: "Track improvement, readiness and application momentum over time.",
                color: "text-yellow-400",
              },
            ].map((module, idx) => (
              <div
                key={idx}
                className="rounded-3xl border border-white/10 bg-white/5 p-5 text-left transition-transform duration-300 hover:-translate-y-1.5 hover:bg-white/8 sm:p-6"
              >
                <div className={`mb-4 text-2xl font-extrabold sm:text-3xl ${module.color}`}>{module.icon}</div>
                <h3 className="mb-2 text-lg font-bold text-white sm:text-xl">{module.title}</h3>
                <p className="text-xs leading-relaxed text-slate-400 sm:text-[14px]">{module.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="workflow" className="border-b border-white/10 bg-[#07071a] px-4 py-14 sm:px-6 sm:py-16 lg:px-10 lg:py-20">
        <div className="mx-auto max-w-7xl 2xl:max-w-screen-2xl">
          <div className="mb-10 text-center sm:mb-12">
            <div className="mb-2 text-[13px] font-bold uppercase tracking-[0.08em] text-cyan-500">
              Workflow
            </div>
            <h2 className="text-2xl font-extrabold text-white sm:text-3xl md:text-4xl">
              How JobPrep AI helps you get hired faster
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3 md:gap-6">
            {[
              {
                step: "01",
                title: "Create Your Profile",
                desc: "Upload your resume, skills, and career goals in minutes.",
              },
              {
                step: "02",
                title: "Analyze & Optimize",
                desc: "Get ATS score, keyword gaps, and AI-powered resume improvements.",
              },
              {
                step: "03",
                title: "Practice & Apply",
                desc: "Prepare through mock interviews and track your job readiness.",
              },
            ].map((step, idx) => (
              <div
                key={idx}
                className="rounded-3xl border border-white/10 bg-white/5 p-5 text-left sm:p-7"
              >
                <div className="mb-6 inline-flex rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-bold text-cyan-400">
                  {step.step}
                </div>
                <h3 className="mb-3 text-lg font-extrabold text-white sm:text-xl">{step.title}</h3>
                <p className="text-xs leading-relaxed text-slate-400 sm:text-[14px]">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Membership Plans Section using reusable PricingCard */}
      <section id="pricing" className="px-4 py-14 sm:px-6 sm:py-16 lg:px-10 lg:py-20">
        <div className="mx-auto max-w-7xl 2xl:max-w-screen-2xl">
          <div className="mb-10 text-center sm:mb-12">
            <div className="mb-2 text-[13px] font-bold uppercase tracking-[0.08em] text-cyan-500">
              Membership Plans
            </div>
            <h2 className="text-2xl font-extrabold text-white sm:text-3xl md:text-4xl">
              Flexible pricing built for every step of your career
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {plans.map((plan, idx) => (
              <PricingCard key={idx} plan={plan} />
            ))}
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 rounded-xl border border-white/10 bg-white/5 px-4 py-4 text-xs text-slate-400 sm:mt-12 sm:px-6 sm:text-[13px]">
            <span>🔒 256-bit SSL Encrypted Payment</span>
            <span>⚡ Instant Membership Activation</span>
            <span>💳 UPI, Credit/Debit Cards, NetBanking</span>
            <span>💬 24/7 Priority Support</span>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-[#04040f] px-4 pb-6 pt-10 text-xs text-slate-400 sm:px-6 lg:px-10">
        <div className="mx-auto mb-8 grid max-w-7xl grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4 2xl:max-w-screen-2xl">
          <div className="col-span-1 md:col-span-1">
            <div className="mb-3 flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-violet-600 to-cyan-500 text-xs font-extrabold text-white">
                JP
              </div>
              <div className="text-[15px] font-extrabold text-white">
                JobPrep <span className="text-cyan-500">AI</span>
              </div>
            </div>
            <p className="mb-3 max-w-[280px] leading-relaxed">
              One platform for job seekers, resume analysis, ATS scoring, AI
              interview practice, and career analytics.
            </p>
            <div className="text-[11px] opacity-70">
              Built for modern professionals & HR teams.
            </div>
          </div>

          <div>
            <h4 className="mb-3 text-[13px] font-bold text-white">Quick Links</h4>
            <ul className="flex flex-col gap-2">
              {[
                "Dashboard",
                "Job & Resume",
                "AI Analysis",
                "ATS Diagnostic",
                "Mock Interview",
                "Reports",
              ].map((item, idx) => (
                <li key={idx}>
                  <Link
                    href={`/${item.toLowerCase().replace(/ & /g, "-").replace(/ /g, "-")}`}
                    className="transition-colors hover:text-white"
                  >
                    {item}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="mb-3 text-[13px] font-bold text-white">Resources</h4>
            <ul className="flex flex-col gap-2">
              {[
                "Privacy Policy",
                "Terms of Service",
                "Contact Support",
                "Documentation",
                "API Access",
              ].map((item, idx) => (
                <li key={idx}>
                  <Link href="#" className="transition-colors hover:text-white">
                    {item}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="mb-3 text-[13px] font-bold text-white">Connect & Social</h4>
            <div className="mb-4 flex gap-3">
              {["🌐", "🐙", "💼", "💬"].map((icon, i) => (
                <a
                  key={i}
                  href="#"
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-white/5 text-sm text-white transition-colors hover:bg-white/10"
                >
                  {icon}
                </a>
              ))}
            </div>
            <div className="text-[11px] opacity-70">
              Status: <span className="font-semibold text-emerald-500">● All Systems Operational</span>
            </div>
          </div>
        </div>

        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 border-t border-white/5 pt-4 text-[11px] opacity-70 sm:flex-row 2xl:max-w-screen-2xl">
          <div>© {new Date().getFullYear()} JobPrep AI. All rights reserved.</div>
          <div className="flex gap-4">
            <Link href="#" className="hover:text-white">Privacy</Link>
            <Link href="#" className="hover:text-white">Terms</Link>
            <Link href="#" className="hover:text-white">Cookies</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
