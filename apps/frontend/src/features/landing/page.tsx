import { ProblemsSection } from "./components/ProblemsSection";
import { FeaturesSection } from "./components/FeaturesSection";
import { HowItWorksSection } from "./components/HowItWorksSection";
import { WhyChooseUsSection } from "./components/WhyChooseUsSection";
import { TestimonialsSection } from "./components/TestimonialsSection";
import {
  FinalCtaSectionClient,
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

        <TestimonialsSection />

        <div className="flex min-h-[calc(100svh-64px)] scroll-mt-16 flex-col justify-between md:min-h-[calc(100svh-72px)] md:scroll-mt-[72px] md:snap-start">
          <FinalCtaSectionClient />
          <LandingFooterClient />
        </div>
      </main>
    </div>
  );
}
