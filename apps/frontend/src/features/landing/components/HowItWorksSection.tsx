import { FileUp, Send, Sparkles } from "lucide-react";
import { WORKFLOW_STEPS } from "../data/landingContent";

const STEP_ICONS = [FileUp, Sparkles, Send] as const;

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="flex min-h-[calc(100svh-64px)] scroll-mt-16 flex-col justify-center border-b border-white/10 bg-[#07071a] px-4 py-10 sm:px-6 md:min-h-[calc(100svh-72px)] md:scroll-mt-[72px] md:snap-start md:py-12 lg:px-10"
    >
      <div className="mx-auto w-full max-w-7xl 2xl:max-w-screen-2xl">
        <div className="mx-auto mb-8 max-w-2xl text-center md:mb-12">
          <div className="mb-2 text-xs font-bold uppercase tracking-[0.08em] text-cyan-400">
            How It Works
          </div>
          <h2 className="mb-3 text-2xl font-extrabold text-white sm:text-3xl md:text-4xl">
            Get job-ready in 3 simple steps
          </h2>
          <p className="text-sm text-slate-300 sm:text-base">
            Upload your JD and resume, use JobPrep AI to improve and practice,
            and apply with confidence.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3 lg:gap-7">
          {WORKFLOW_STEPS.map((item, idx) => {
            const Icon = STEP_ICONS[idx] || Sparkles;
            return (
              <div
                key={item.step}
                className="flex flex-col justify-between rounded-3xl border border-white/10 bg-white/[0.04] p-7 transition-all duration-300 hover:-translate-y-1 hover:border-cyan-500/40 hover:bg-white/[0.07] sm:p-8"
              >
                <div>
                  <div className="mb-6 flex items-center justify-between gap-2">
                    <span className="inline-flex rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 font-mono text-xs font-bold text-cyan-300">
                      Step {item.step}
                    </span>
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-violet-500/25 bg-violet-500/10 text-violet-300">
                      <Icon className="size-5" />
                    </span>
                  </div>
                  <h3 className="mb-3 text-xl font-bold text-white">
                    {item.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-300">
                    {item.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
