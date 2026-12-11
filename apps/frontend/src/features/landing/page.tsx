"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { PricingPlan } from "@/components/landing/PricingCard";
import api from "@/lib/axios";
import { LandingNavbar } from "./components/LandingNavbar";
import { HeroSection } from "./components/HeroSection";
import { ProblemsSection } from "./components/ProblemsSection";
import { FeaturesSection } from "./components/FeaturesSection";
import { HowItWorksSection } from "./components/HowItWorksSection";
import { WhyChooseUsSection } from "./components/WhyChooseUsSection";
import { PricingSection } from "./components/PricingSection";
import { TestimonialsSection } from "./components/TestimonialsSection";
import { FinalCtaSection } from "./components/FinalCtaSection";
import { LandingFooter } from "./components/LandingFooter";
import {
  mapBackendPlanToPricingPlan,
  type RawBackendPlan,
} from "./data/landingContent";

function subscribeAuthStorage(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("auth-state-changed", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("auth-state-changed", onStoreChange);
  };
}

function getAuthSnapshot() {
  try {
    return Boolean(window.localStorage.getItem("token"));
  } catch {
    return false;
  }
}

function extractVisiblePlans(raw: unknown): PricingPlan[] {
  if (!Array.isArray(raw)) return [];
  return (raw as RawBackendPlan[])
    .filter((p) => p.status !== "Archived" && p.status !== "Draft")
    .map(mapBackendPlanToPricingPlan);
}

async function fetchVisiblePlans(): Promise<{
  plans: PricingPlan[];
  failed: boolean;
}> {
  try {
    const res = await api.get("/admin/plans");
    if (res.data?.success && Array.isArray(res.data.data)) {
      return { plans: extractVisiblePlans(res.data.data), failed: false };
    }
  } catch {
    // Fallback to public subscriptions endpoint if /admin/plans is unavailable
  }

  try {
    const fallbackRes = await api.get("/subscriptions/plans");
    if (fallbackRes.data?.success && Array.isArray(fallbackRes.data.data)) {
      return {
        plans: extractVisiblePlans(fallbackRes.data.data),
        failed: false,
      };
    }
  } catch {
    return { plans: [], failed: true };
  }

  return { plans: [], failed: false };
}

export default function LandingPage() {
  const router = useRouter();
  const isAuthenticated = useSyncExternalStore(
    subscribeAuthStorage,
    getAuthSnapshot,
    () => false
  );
  const [plans, setPlans] = useState<PricingPlan[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState(false);

  const handleRetryPlans = useCallback(async () => {
    setPlansLoading(true);
    setPlansError(false);
    const result = await fetchVisiblePlans();
    setPlans(result.plans);
    setPlansError(result.failed);
    setPlansLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchVisiblePlans().then((result) => {
      if (!active) return;
      setPlans(result.plans);
      setPlansError(result.failed);
      setPlansLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    const classes = ["md:snap-y", "md:snap-proximity", "scroll-smooth"];
    html.classList.add(...classes);
    return () => {
      html.classList.remove(...classes);
    };
  }, []);

  useEffect(() => {
    const token =
      typeof window !== "undefined" ? localStorage.getItem("token") : null;
    const userStr =
      typeof window !== "undefined" ? localStorage.getItem("user") : null;
    let role: string | null = null;
    if (userStr) {
      try {
        const parsed = JSON.parse(userStr);
        role = parsed?.role ?? null;
      } catch {
        role = null;
      }
    }
    if (token && role) {
      document.cookie = `user_role=${encodeURIComponent(
        role === "admin" ? "admin" : "user"
      )}; path=/; SameSite=Lax`;
    }
  }, []);

  const handleSignOut = () => {
    try {
      localStorage.clear();
      sessionStorage.clear();
      document.cookie =
        "token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
      document.cookie =
        "user_role=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
      window.dispatchEvent(new Event("auth-state-changed"));
    } catch (err) {
      console.error("Sign out error:", err);
    }
    toast.info("Signed out successfully.");
    router.push("/login");
  };

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[#07071a] font-sans text-slate-200 selection:bg-cyan-500/30">
      <LandingNavbar
        isAuthenticated={isAuthenticated}
        onSignOut={handleSignOut}
        onScrollToSection={scrollToSection}
      />

      <main>
        <HeroSection
          isAuthenticated={isAuthenticated}
          onScrollToSection={scrollToSection}
        />

        <ProblemsSection />

        <FeaturesSection isAuthenticated={isAuthenticated} />

        <HowItWorksSection />

        <WhyChooseUsSection />

        <PricingSection
          plans={plans}
          loading={plansLoading}
          error={plansError}
          onRetry={handleRetryPlans}
          isAuthenticated={isAuthenticated}
        />

        <TestimonialsSection />

        <div className="flex min-h-[calc(100svh-64px)] scroll-mt-16 flex-col justify-between md:min-h-[calc(100svh-72px)] md:scroll-mt-[72px] md:snap-start">
          <FinalCtaSection
            isAuthenticated={isAuthenticated}
            onScrollToSection={scrollToSection}
          />
          <LandingFooter
            isAuthenticated={isAuthenticated}
            onScrollToSection={scrollToSection}
          />
        </div>
      </main>
    </div>
  );
}
