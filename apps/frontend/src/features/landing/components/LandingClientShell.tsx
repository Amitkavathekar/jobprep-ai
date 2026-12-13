"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { toast } from "sonner";
import type { PricingPlan } from "@/components/landing/PricingCard";
import api from "@/lib/axios";
import {
  clearAuthSession,
  isAuthenticated as checkIsAuthenticated,
  syncAuthSessionFromStorage,
} from "@/lib/auth";
import { LandingNavbar } from "./LandingNavbar";
import { HeroSection } from "./HeroSection";
import { PricingSection } from "./PricingSection";
import { FinalCtaSection } from "./FinalCtaSection";
import { LandingFooter } from "./LandingFooter";
import {
  mapBackendPlanToPricingPlan,
  type RawBackendPlan,
} from "../data/landingContent";

function subscribeAuthStorage(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("auth-state-changed", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("auth-state-changed", onStoreChange);
  };
}

function getAuthSnapshot() {
  return checkIsAuthenticated();
}

export function useLandingAuth(): boolean {
  return useSyncExternalStore(
    subscribeAuthStorage,
    getAuthSnapshot,
    () => false
  );
}

function scrollToSection(sectionId: string) {
  const el = document.getElementById(sectionId);
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "start" });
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
    const res = await api.get("/subscriptions/plans");
    if (res.data?.success && Array.isArray(res.data.data)) {
      return {
        plans: extractVisiblePlans(res.data.data),
        failed: false,
      };
    }
  } catch {
    return { plans: [], failed: true };
  }

  return { plans: [], failed: false };
}

export function LandingEffectsClient() {
  useEffect(() => {
    const html = document.documentElement;
    const classes = ["md:snap-y", "md:snap-proximity", "scroll-smooth"];
    html.classList.add(...classes);
    syncAuthSessionFromStorage();
    return () => {
      html.classList.remove(...classes);
    };
  }, []);

  return null;
}

export function LandingNavbarClient() {
  const router = useRouter();
  const isAuthenticated = useLandingAuth();

  const handleSignOut = useCallback(() => {
    try {
      localStorage.clear();
      clearAuthSession();
    } catch (err) {
      console.error("Sign out error:", err);
    }
    toast.info("Signed out successfully.");
    router.push("/login");
  }, [router]);

  return (
    <LandingNavbar
      isAuthenticated={isAuthenticated}
      onSignOut={handleSignOut}
      onScrollToSection={scrollToSection}
    />
  );
}

export function HeroSectionClient() {
  const isAuthenticated = useLandingAuth();
  return (
    <HeroSection
      isAuthenticated={isAuthenticated}
      onScrollToSection={scrollToSection}
    />
  );
}

export function FeatureCardLink({
  href,
  isAuthenticatedOverride,
}: {
  href: string;
  isAuthenticatedOverride?: boolean;
}) {
  const storeAuth = useLandingAuth();
  const isAuthenticated = isAuthenticatedOverride ?? storeAuth;
  const destination = isAuthenticated ? href : "/login";

  return (
    <Link
      href={destination}
      className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-cyan-300 transition-colors group-hover:text-white"
    >
      {isAuthenticated ? "Open Tool" : "Try Now"}
      <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" />
    </Link>
  );
}

export function PricingSectionClient() {
  const isAuthenticated = useLandingAuth();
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

  return (
    <PricingSection
      plans={plans}
      loading={plansLoading}
      error={plansError}
      onRetry={handleRetryPlans}
      isAuthenticated={isAuthenticated}
    />
  );
}

export function FinalCtaSectionClient() {
  const isAuthenticated = useLandingAuth();
  return (
    <FinalCtaSection
      isAuthenticated={isAuthenticated}
      onScrollToSection={scrollToSection}
    />
  );
}

export function LandingFooterClient() {
  const isAuthenticated = useLandingAuth();
  return (
    <LandingFooter
      isAuthenticated={isAuthenticated}
      onScrollToSection={scrollToSection}
    />
  );
}
