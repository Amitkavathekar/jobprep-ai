import Link from "next/link";
import {
  ArrowRight,
  BookOpenCheck,
  FilePenLine,
  GitCompareArrows,
  Mic,
} from "lucide-react";
import { CORE_FEATURES, type CoreFeatureItem } from "../data/landingContent";

export interface FeaturesSectionProps {
  isAuthenticated: boolean;
}

const FEATURE_ICONS = {
  "jd-matching": GitCompareArrows,
  "ai-resume-improvement": FilePenLine,
  "interview-qa": BookOpenCheck,
  "mock-interview": Mic,
} as const;

const ACCENT_STYLES: Record<
  CoreFeatureItem["accent"],
  { iconBox: string; hoverBorder: string }
> = {
  violet: {
    iconBox: "border-violet-500/30 bg-violet-500/15 text-violet-300",
    hoverBorder: "hover:border-violet-500/50",
  },
  cyan: {
    iconBox: "border-cyan-500/30 bg-cyan-500/15 text-cyan-300",
    hoverBorder: "hover:border-cyan-500/50",
  },
  emerald: {
    iconBox: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
    hoverBorder: "hover:border-emerald-500/50",
  },
  amber: {
    iconBox: "border-amber-500/30 bg-amber-500/15 text-amber-300",
    hoverBorder: "hover:border-amber-500/50",
  },
};

export function FeaturesSection({ isAuthenticated }: FeaturesSectionProps) {
  return (
    <section
      id="features"
      className="flex min-h-[calc(100svh-64px)] scroll-mt-16 flex-col justify-center border-b border-white/10 bg-gradient-to-b from-[#07071a] to-[#0d0d2b] px-4 py-6 sm:px-6 md:min-h-[calc(100svh-72px)] md:scroll-mt-[72px] md:snap-start md:py-8 lg:px-10"
    >
      <div className="mx-auto w-full max-w-7xl 2xl:max-w-screen-2xl">
        <div className="mx-auto mb-5 max-w-2xl text-center md:mb-7">
          <div className="mb-1 text-xs font-bold uppercase tracking-[0.08em] text-cyan-400">
            Core Features
          </div>
          <h2 className="mb-1.5 text-2xl font-extrabold text-white sm:text-3xl">
            Everything you need in one application
          </h2>
          <p className="text-xs text-slate-300 sm:text-sm">
            Four focused AI tools to match, improve, and practice for your next
            role.
          </p>
        </div>

        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-4 md:grid-cols-2 lg:gap-5">
          {CORE_FEATURES.map((feature, idx) => {
            const Icon =
              FEATURE_ICONS[feature.id as keyof typeof FEATURE_ICONS] ||
              GitCompareArrows;
            const style = ACCENT_STYLES[feature.accent];
            const destination = isAuthenticated ? feature.href : "/login";

            return (
              <div
                key={feature.id}
                className={`group flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition-all duration-300 hover:-translate-y-1 hover:bg-white/[0.07] ${style.hoverBorder}`}
              >
                <div>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border ${style.iconBox}`}
                    >
                      <Icon className="size-4" />
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-500">
                      0{idx + 1}
                    </span>
                  </div>
                  <h3 className="mb-1.5 text-base font-bold text-white sm:text-lg">
                    {feature.title}
                  </h3>
                  <p className="mb-3 text-xs leading-relaxed text-slate-300 sm:text-sm">
                    {feature.description}
                  </p>
                </div>

                <Link
                  href={destination}
                  className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-cyan-300 transition-colors group-hover:text-white"
                >
                  {isAuthenticated ? "Open Tool" : "Try Now"}
                  <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" />
                </Link>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
