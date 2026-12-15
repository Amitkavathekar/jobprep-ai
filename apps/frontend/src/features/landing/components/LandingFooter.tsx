"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Shield, X } from "lucide-react";

export interface LandingFooterProps {
  isAuthenticated: boolean;
  onScrollToSection: (sectionId: string) => void;
}

type LegalDoc = "privacy" | "terms" | null;

export function LandingFooter({
  isAuthenticated,
  onScrollToSection,
}: LandingFooterProps) {
  const [openLegal, setOpenLegal] = useState<LegalDoc>(null);

  return (
    <footer className="relative z-10 border-t border-white/[0.08] bg-[#050513]/90 px-4 pb-5 pt-8 text-xs text-slate-400 backdrop-blur-md sm:px-6 lg:px-10">
      <div className="mx-auto mb-6 grid max-w-6xl grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1.15fr] 2xl:max-w-7xl">
        <div>
          <div className="mb-3 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600 to-cyan-500 text-xs font-extrabold text-white shadow-[0_0_16px_rgba(124,58,237,0.3)]">
              JP
            </div>
            <div className="text-[15px] font-extrabold text-white">
              JobPrep <span className="text-cyan-400">AI</span>
            </div>
          </div>
          <p className="max-w-[320px] leading-relaxed text-slate-400">
            One application bringing together resume &amp; JD matching, AI
            resume improvement, interview Q&amp;As, and one-to-one AI mock
            interviews.
          </p>
        </div>

        <div>
          <h4 className="mb-3 text-[13px] font-semibold tracking-wide text-white">
            Quick Links
          </h4>
          <ul className="flex flex-col gap-2">
            {[
              { label: "Home", id: "hero" },
              { label: "Features", id: "features" },
              { label: "How It Works", id: "how-it-works" },
              { label: "About Us", id: "about" },
              { label: "Pricing", id: "pricing" },
            ].map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onScrollToSection(item.id)}
                  className="cursor-pointer transition-colors hover:text-cyan-300"
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="mb-3 text-[13px] font-semibold tracking-wide text-white">
            Support &amp; Legal
          </h4>
          <ul className="flex flex-col gap-2">
            <li>
              <Link
                href="https://mail.google.com/mail/?view=cm&fs=1&to=amitkavathekar123@gmail.com"
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-cyan-300"
              >
                Contact Support
              </Link>
            </li>
            <li>
              <button
                type="button"
                onClick={() => setOpenLegal("privacy")}
                className="cursor-pointer transition-colors hover:text-cyan-300"
              >
                Privacy Policy
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => setOpenLegal("terms")}
                className="cursor-pointer transition-colors hover:text-cyan-300"
              >
                Terms of Service
              </button>
            </li>
          </ul>
        </div>

        <div className="flex flex-col items-start gap-3">
          <h4 className="text-[13px] font-semibold tracking-wide text-white">
            Connect
          </h4>
          <a
            href="https://www.linkedin.com/in/amitkavathekar/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Connect on LinkedIn"
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 transition-all hover:border-cyan-500/40 hover:bg-white/[0.08] hover:text-white"
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
              className="size-3.5 text-cyan-400"
            >
              <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
            </svg>
            <span>LinkedIn</span>
          </a>

        </div>
      </div>

      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 border-t border-white/[0.06] pt-4 text-[11px] text-slate-500 sm:flex-row 2xl:max-w-7xl">
        <div>© {new Date().getFullYear()} JobPrep AI. All rights reserved.</div>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setOpenLegal("privacy")}
            className="cursor-pointer transition-colors hover:text-slate-200"
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => setOpenLegal("terms")}
            className="cursor-pointer transition-colors hover:text-slate-200"
          >
            Terms of Service
          </button>
          <Link
            href={isAuthenticated ? "/support" : "/login"}
            className="transition-colors hover:text-slate-200"
          >
            Contact
          </Link>
        </div>
      </div>

      {openLegal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-title"
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setOpenLegal(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#0c0c24] p-6 text-slate-200 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Shield className="size-4 text-cyan-400" />
                <h3
                  id="legal-modal-title"
                  className="text-base font-bold text-white"
                >
                  {openLegal === "privacy"
                    ? "Privacy Policy"
                    : "Terms of Service"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOpenLegal(null)}
                aria-label="Close dialog"
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>

            {openLegal === "privacy" ? (
              <p className="text-xs leading-relaxed text-slate-300">
                JobPrep AI uses your uploaded resumes, job descriptions, and
                mock interview responses only to generate ATS checks, resume
                suggestions, interview Q&amp;As, and reports for your account.
                Payments are handled securely via Razorpay.
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-slate-300">
                JobPrep AI provides AI-assisted resume optimization, ATS
                diagnostics, and interview preparation tools. Plan access
                follows your active subscription tier. Contact Support in-app
                for account or billing help.
              </p>
            )}
          </div>
        </div>
      )}
    </footer>
  );
}
