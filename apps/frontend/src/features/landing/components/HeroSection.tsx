"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface HeroSectionProps {
  isAuthenticated: boolean;
  onScrollToSection: (sectionId: string) => void;
}

export function HeroSection({
  isAuthenticated,
  onScrollToSection,
}: HeroSectionProps) {
  const primaryHref = isAuthenticated ? "/dashboard" : "/login";

  return (
    <section
      id="hero"
      className="relative flex min-h-[calc(100svh-64px)] scroll-mt-16 flex-col items-center justify-center overflow-hidden border-b border-white/10 px-4 py-12 text-center sm:px-6 md:min-h-[calc(100svh-72px)] md:scroll-mt-[72px] md:snap-start md:py-16 lg:px-10"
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

      <div className="relative z-10 mx-auto w-full max-w-4xl 2xl:max-w-5xl">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-600/15 px-4 py-1.5 font-mono text-xs font-semibold text-violet-300">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan-500 shadow-[0_0_10px_#06b6d4]" />
          All-in-One AI Career Platform
        </div>

        <h1 className="mb-5 text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl md:text-5xl lg:text-6xl">
          A smart AI career platform <br className="hidden md:block" />
          designed for{" "}
          <span className="bg-gradient-to-r from-violet-400 to-cyan-400 bg-clip-text text-transparent">
            job readiness
          </span>
        </h1>

        <p className="mx-auto mb-8 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base md:text-lg">
          Tailor your resume, close keyword gaps, and practice realistic
          interviews so you apply with confidence.
        </p>

        <div className="mb-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button
            nativeButton={false}
            render={<Link href={primaryHref} />}
            size="lg"
            className="min-h-[46px] w-full cursor-pointer rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-8 py-3 text-sm font-bold text-white shadow-[0_0_25px_rgba(124,58,237,0.4)] transition-all hover:scale-[1.02] hover:from-violet-500 hover:to-cyan-400 sm:w-auto"
          >
            {isAuthenticated ? "Open Dashboard" : "Get Started"}
            <ArrowRight className="ml-1.5 size-4" />
          </Button>

          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => onScrollToSection("how-it-works")}
            className="min-h-[46px] w-full cursor-pointer rounded-xl border-white/15 bg-white/5 px-6 py-3 text-sm font-semibold text-slate-200 transition-all hover:bg-white/10 hover:text-white sm:w-auto"
          >
            How It Works
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-medium text-slate-400 sm:gap-6 sm:text-[13px] md:gap-8">
          <span className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            ATS-Friendly Resumes
          </span>
          <span className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-cyan-500" />
            JD &amp; Resume Matching
          </span>
          <span className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-violet-500" />
            1-on-1 AI Mock Interview
          </span>
        </div>
      </div>
    </section>
  );
}
