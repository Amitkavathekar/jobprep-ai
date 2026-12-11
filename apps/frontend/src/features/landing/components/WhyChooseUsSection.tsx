import { CheckCircle2 } from "lucide-react";
import { WHY_CHOOSE_US_PILLARS } from "../data/landingContent";

export function WhyChooseUsSection() {
  return (
    <section
      id="about"
      className="flex min-h-[calc(100svh-64px)] scroll-mt-16 flex-col justify-center border-b border-white/10 bg-gradient-to-b from-[#07071a] to-[#0b0b22] px-4 py-10 sm:px-6 md:min-h-[calc(100svh-72px)] md:scroll-mt-[72px] md:snap-start md:py-12 lg:px-10"
    >
      <div className="mx-auto w-full max-w-7xl 2xl:max-w-screen-2xl">
        <div className="mx-auto mb-8 max-w-2xl text-center md:mb-12">
          <div className="mb-2 text-xs font-bold uppercase tracking-[0.08em] text-cyan-400">
            Why Choose Us
          </div>
          <h2 className="mb-3 text-2xl font-extrabold text-white sm:text-3xl md:text-4xl">
            Built to save time and boost confidence
          </h2>
          <p className="text-sm text-slate-300 sm:text-base">
            One platform for resume optimization, ATS readiness, and interview
            practice.
          </p>
        </div>

        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5 md:grid-cols-2 lg:gap-6">
          {WHY_CHOOSE_US_PILLARS.map((pillar) => (
            <div
              key={pillar.id}
              className="flex items-start gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-violet-500/40 hover:bg-white/[0.07] sm:p-7"
            >
              <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-300">
                <CheckCircle2 className="size-5" />
              </span>
              <div>
                <h3 className="mb-2 text-lg font-bold text-white">
                  {pillar.title}
                </h3>
                <p className="text-sm leading-relaxed text-slate-300">
                  {pillar.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
