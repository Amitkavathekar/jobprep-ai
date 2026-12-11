"use client";

import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PricingCard, type PricingPlan } from "@/components/landing/PricingCard";

export interface PricingSectionProps {
  plans: PricingPlan[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  isAuthenticated: boolean;
}

export function PricingSection({
  plans,
  loading,
  error,
  onRetry,
  isAuthenticated,
}: PricingSectionProps) {
  return (
    <section
      id="pricing"
      className="flex min-h-[calc(100svh-64px)] scroll-mt-16 flex-col justify-center border-b border-white/10 bg-[#07071a] px-4 py-6 sm:px-6 md:min-h-[calc(100svh-72px)] md:scroll-mt-[72px] md:snap-start md:py-7 lg:px-10"
    >
      <div className="mx-auto w-full max-w-7xl 2xl:max-w-screen-2xl">
        <div className="mx-auto mb-5 max-w-xl text-center md:mb-6">
          <div className="mb-1 text-xs font-bold uppercase tracking-[0.08em] text-cyan-400">
            Pricing Plans
          </div>
          <h2 className="mb-1.5 text-2xl font-extrabold text-white sm:text-3xl">
            Choose your plan
          </h2>
          <p className="text-xs text-slate-300 sm:text-sm">
            Simple membership plans to unlock full AI job preparation tools.
          </p>
        </div>

        {loading ? (
          <div className="flex flex-wrap items-stretch justify-center gap-4">
            {[0, 1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="h-[340px] w-full animate-pulse rounded-3xl border border-white/10 bg-white/[0.04] p-5 sm:w-[calc(50%-8px)] lg:w-[270px] xl:w-[285px]"
              />
            ))}
          </div>
        ) : plans.length > 0 ? (
          <div className="flex flex-wrap items-stretch justify-center gap-4">
            {plans.map((plan, idx) => (
              <PricingCard
                key={`${plan.name}-${idx}`}
                compact
                className="w-full sm:w-[calc(50%-8px)] lg:w-[270px] xl:w-[285px]"
                plan={{
                  ...plan,
                  href: isAuthenticated ? "/billing" : "/login",
                }}
              />
            ))}
          </div>
        ) : (
          <div className="mx-auto flex max-w-md flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-8 text-center">
            <p className="mb-4 text-sm font-semibold text-white">
              {error
                ? "Unable to load membership plans right now."
                : "No active plans available."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={onRetry}
                className="min-h-[40px] cursor-pointer rounded-xl border-white/15 bg-white/5 px-4 text-xs font-semibold text-white hover:bg-white/10"
              >
                <RefreshCw className="mr-1.5 size-3.5" />
                Retry
              </Button>
              <Button
                nativeButton={false}
                render={
                  <Link href={isAuthenticated ? "/dashboard" : "/login"} />
                }
                className="min-h-[40px] cursor-pointer rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-5 text-xs font-bold text-white"
              >
                {isAuthenticated ? "Open Dashboard" : "Get Started"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
