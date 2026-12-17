import { ProblemsSection } from "./components/ProblemsSection";
import { FeaturesSection } from "./components/FeaturesSection";
import { HowItWorksSection } from "./components/HowItWorksSection";
import { WhyChooseUsSection } from "./components/WhyChooseUsSection";
import { TestimonialsSection } from "./components/TestimonialsSection";
import {
  HeroSectionClient,
  LandingEffectsClient,
  LandingFooterClient,
  LandingNavbarClient,
  PricingSectionClient,
} from "./components/LandingClientShell";

export default function LandingPage() {
  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[#07071a] font-sans text-slate-200 selection:bg-cyan-500/30">
      <LandingEffectsClient />
      <LandingNavbarClient />

      <main>
        <HeroSectionClient />

        <ProblemsSection />

        <FeaturesSection />

        <HowItWorksSection />

        <WhyChooseUsSection />

        <PricingSectionClient />

        <div
          id="testimonials"
          className="relative flex min-h-[calc(100svh-64px)] scroll-mt-16 flex-col justify-between overflow-hidden bg-[#07071a] md:min-h-[calc(100svh-72px)] md:scroll-mt-[72px] md:snap-start"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[420px] opacity-60"
            style={{
              background:
                "radial-gradient(ellipse 65% 55% at 50% 15%, rgba(124, 58, 237, 0.16) 0%, rgba(6, 182, 212, 0.08) 45%, transparent 75%)",
            }}
          />
          <TestimonialsSection />
          <LandingFooterClient />
        </div>
      </main>
    </div>
  );
}
