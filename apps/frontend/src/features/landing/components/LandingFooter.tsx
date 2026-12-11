"use client";

import { useState } from "react";
import Link from "next/link";
import { Globe, LifeBuoy, Shield, X } from "lucide-react";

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
    <footer className="border-t border-white/10 bg-[#04040f] px-4 pb-6 pt-12 text-xs text-slate-400 sm:px-6 lg:px-10">
      <div className="mx-auto mb-8 grid max-w-7xl grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4 2xl:max-w-screen-2xl">
        <div>
          <div className="mb-3 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600 to-cyan-500 text-xs font-extrabold text-white">
              JP
            </div>
            <div className="text-[15px] font-extrabold text-white">
              JobPrep <span className="text-cyan-400">AI</span>
            </div>
          </div>
          <p className="mb-3 max-w-[290px] leading-relaxed text-slate-400">
            One application bringing together resume &amp; JD matching, AI
            resume improvement, interview Q&amp;As, and one-to-one AI mock
            interviews.
          </p>
        </div>

        <div>
          <h4 className="mb-3 text-[13px] font-bold text-white">Quick Links</h4>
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
                  className="cursor-pointer transition-colors hover:text-white"
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="mb-3 text-[13px] font-bold text-white">
            Support &amp; Legal
          </h4>
          <ul className="flex flex-col gap-2">
            <li>
              <Link
                href={isAuthenticated ? "/support" : "/login"}
                className="transition-colors hover:text-white"
              >
                Contact Support
              </Link>
            </li>
            <li>
              <button
                type="button"
                onClick={() => setOpenLegal("privacy")}
                className="cursor-pointer transition-colors hover:text-white"
              >
                Privacy Policy
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => setOpenLegal("terms")}
                className="cursor-pointer transition-colors hover:text-white"
              >
                Terms of Service
              </button>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="mb-3 text-[13px] font-bold text-white">Social</h4>
          <div className="flex items-center gap-2.5">
            <a
              href="https://github.com/Amitkavathekar/jobprep-ai"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="JobPrep AI GitHub Repository"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-200 transition-colors hover:border-cyan-500/40 hover:bg-white/10 hover:text-white"
            >
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="size-4"
              >
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                />
              </svg>
            </a>
            <Link
              href={isAuthenticated ? "/support" : "/login"}
              aria-label="JobPrep AI Support Portal"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-200 transition-colors hover:border-cyan-500/40 hover:bg-white/10 hover:text-white"
            >
              <LifeBuoy className="size-4" />
            </Link>
            <button
              type="button"
              onClick={() => onScrollToSection("hero")}
              aria-label="Back to Top"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-200 transition-colors hover:border-cyan-500/40 hover:bg-white/10 hover:text-white"
            >
              <Globe className="size-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 border-t border-white/5 pt-4 text-[11px] text-slate-500 sm:flex-row 2xl:max-w-screen-2xl">
        <div>© {new Date().getFullYear()} JobPrep AI. All rights reserved.</div>
        <div className="flex gap-4">
          <button
            type="button"
            onClick={() => setOpenLegal("privacy")}
            className="cursor-pointer transition-colors hover:text-white"
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => setOpenLegal("terms")}
            className="cursor-pointer transition-colors hover:text-white"
          >
            Terms of Service
          </button>
          <Link
            href={isAuthenticated ? "/support" : "/login"}
            className="transition-colors hover:text-white"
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
