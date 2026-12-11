import { AlertCircle } from "lucide-react";
import { PROBLEMS_WE_SOLVE } from "../data/landingContent";

export function ProblemsSection() {
  return (
    <section
      id="problems"
      className="flex min-h-[calc(100svh-64px)] scroll-mt-16 flex-col justify-center border-b border-white/10 bg-[#07071a] px-4 py-10 sm:px-6 md:min-h-[calc(100svh-72px)] md:scroll-mt-[72px] md:snap-start md:py-12 lg:px-10"
    >
      <div className="mx-auto w-full max-w-7xl 2xl:max-w-screen-2xl">
        <div className="mx-auto mb-8 max-w-2xl text-center md:mb-12">
          <div className="mb-2 text-xs font-bold uppercase tracking-[0.08em] text-cyan-400">
            Problems We Solve
          </div>
          <h2 className="mb-3 text-2xl font-extrabold text-white sm:text-3xl md:text-4xl">
            Why JobPrep AI was built
          </h2>
          <p className="text-sm text-slate-300 sm:text-base">
            Job seekers lose opportunities due to generic resumes, ATS filters,
            and scattered prep tools.
          </p>
        </div>

        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5 sm:grid-cols-2 lg:gap-6">
          {PROBLEMS_WE_SOLVE.map((problem, idx) => (
            <div
              key={problem.id}
              className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.04] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-violet-500/40 hover:bg-white/[0.07] sm:p-7"
            >
              <div className="mb-4 flex items-center justify-between gap-2">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-400">
                  <AlertCircle className="size-4" />
                </span>
                <span className="font-mono text-xs font-semibold text-slate-500">
                  0{idx + 1}
                </span>
              </div>
              <h3 className="mb-2 text-lg font-bold text-white sm:text-xl">
                {problem.title}
              </h3>
              <p className="text-sm leading-relaxed text-slate-300">
                {problem.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
