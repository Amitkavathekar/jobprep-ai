"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface FinalCtaSectionProps {
  isAuthenticated: boolean;
  onScrollToSection: (sectionId: string) => void;
}

export function FinalCtaSection({
  isAuthenticated,
  onScrollToSection,
}: FinalCtaSectionProps) {
  return (
    <section
      id="cta"
      className="flex flex-1 items-center justify-center bg-[#07071a] px-4 py-12 sm:px-6 lg:px-10"
    >
      <div className="mx-auto w-full max-w-4xl rounded-3xl border border-violet-500/35 bg-gradient-to-br from-violet-600/20 via-[#0e0e2d] to-cyan-500/15 p-8 text-center shadow-[0_20px_50px_rgba(124,58,237,0.2)] sm:p-12">
        <h2 className="mb-3 text-2xl font-extrabold text-white sm:text-3xl md:text-4xl">
          Ready to get started with JobPrep AI?
        </h2>
        <p className="mx-auto mb-7 max-w-xl text-sm text-slate-300 sm:text-base">
          Match your resume, improve it for ATS, and practice AI mock interviews
          in one app.
        </p>

        <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button
            nativeButton={false}
            render={<Link href={isAuthenticated ? "/dashboard" : "/login"} />}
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
            onClick={() => onScrollToSection("pricing")}
            className="min-h-[46px] w-full cursor-pointer rounded-xl border-white/15 bg-white/5 px-6 py-3 text-sm font-semibold text-white transition-all hover:bg-white/10 sm:w-auto"
          >
            View Plans
          </Button>
        </div>
      </div>
    </section>
  );
}
