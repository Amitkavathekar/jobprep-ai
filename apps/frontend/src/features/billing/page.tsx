"use client";

import { useEffect, useState } from "react";
import { CalendarClock, CreditCard, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingSpinner, StatusBadge } from "@/components/common";
import { BillingInvoices } from "@/features/dashboard/components/billing-invoices";
import {
  fetchMySubscriptionApi,
  openUpgradeModal,
  type FeatureUsageItem,
  type UserSubscriptionInfo,
} from "@/services/subscriptionService";

function formatPlanDate(dateStr?: string) {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-IN", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

function formatUsageText(item?: FeatureUsageItem) {
  if (!item) return null;
  if (item.isDisabled) return "Not included";
  if (item.isUnlimited) return `${item.used} used · Unlimited`;
  return `${item.used} / ${item.limit} used`;
}

export default function BillingPage() {
  const [subInfo, setSubInfo] = useState<UserSubscriptionInfo | null>(null);
  const [loadingSub, setLoadingSub] = useState(true);

  useEffect(() => {
    let active = true;

    const loadSubscription = () => {
      fetchMySubscriptionApi()
        .then((data) => {
          if (active) {
            setSubInfo(data);
          }
        })
        .finally(() => {
          if (active) {
            setLoadingSub(false);
          }
        });
    };

    loadSubscription();
    window.addEventListener("subscription-updated", loadSubscription);
    window.addEventListener("subscription-usage-updated", loadSubscription);
    return () => {
      active = false;
      window.removeEventListener("subscription-updated", loadSubscription);
      window.removeEventListener("subscription-usage-updated", loadSubscription);
    };
  }, []);

  const hasActivePaidPlan = Boolean(subInfo?.hasActiveSubscription && !subInfo?.isExpired);
  const isExpired = Boolean(subInfo?.isExpired);
  const planName = hasActivePaidPlan
    ? subInfo?.plan?.name || "Active Plan"
    : isExpired
      ? `${subInfo?.plan?.name || "Membership"} (Expired)`
      : "Free Plan";

  const statusLabel = hasActivePaidPlan
    ? "Active"
    : isExpired
      ? "Expired"
      : "Free";

  const usageRows: Array<{ label: string; item?: FeatureUsageItem }> = [
    { label: "Mock Interviews", item: subInfo?.usage?.mockInterviews },
    { label: "ATS Scans", item: subInfo?.usage?.atsScans },
    { label: "AI Analyses", item: subInfo?.usage?.aiAnalyses },
    { label: "Resume Optimizations", item: subInfo?.usage?.resumeOptimizations },
    { label: "Interview Prep", item: subInfo?.usage?.questionBank },
  ].filter((row) => Boolean(row.item));

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 pb-10 pt-2 text-white sm:pt-4 xl:max-w-7xl 2xl:max-w-screen-2xl">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Billing &amp; <span className="text-violet-300">Invoices</span>
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            View your current membership plan, usage limits, and downloadable payment invoices.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => openUpgradeModal()}
          className="min-h-[42px] w-full border-0 bg-linear-to-r from-violet-600 to-cyan-500 px-4 text-sm font-semibold text-white shadow-lg shadow-violet-500/20 hover:brightness-110 sm:w-auto"
        >
          <Sparkles className="size-4" />
          {hasActivePaidPlan ? "View Membership Plans" : isExpired ? "Renew Plan" : "Upgrade Plan"}
        </Button>
      </header>

      <section
        aria-labelledby="current-plan-heading"
        className="rounded-2xl border border-white/10 bg-linear-to-br from-violet-300/10 via-slate-900/60 to-cyan-300/5 p-5 sm:p-6"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CreditCard aria-hidden="true" className="size-5 text-violet-300" />
            <h2 id="current-plan-heading" className="text-lg font-bold tracking-tight text-white">
              Current Membership
            </h2>
          </div>
          {!loadingSub && subInfo && <StatusBadge status={statusLabel} dot />}
        </div>

        {loadingSub ? (
          <LoadingSpinner text="Loading your membership details..." minHeight={100} />
        ) : !subInfo ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-sm text-slate-300">
              Membership details are currently unavailable.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => openUpgradeModal()}
              className="border-violet-400/30 bg-violet-500/10 text-xs text-violet-200 hover:bg-violet-500/20"
            >
              Explore Plans
            </Button>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <div className="text-xs font-medium text-slate-400">Active Plan</div>
                <div className="mt-1 text-lg font-bold text-white">{planName}</div>
                {subInfo.plan?.duration && (
                  <div className="mt-0.5 text-xs text-slate-400">
                    {subInfo.plan.sellingPrice > 0
                      ? `₹${Number(subInfo.plan.sellingPrice).toLocaleString("en-IN")} · ${subInfo.plan.duration}`
                      : subInfo.plan.duration}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <div className="text-xs font-medium text-slate-400">Started On</div>
                <div className="mt-1 flex items-center gap-2 text-sm font-semibold text-slate-200">
                  <CalendarClock aria-hidden="true" className="size-4 text-cyan-300" />
                  <span>{formatPlanDate(subInfo.startDate)}</span>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <div className="text-xs font-medium text-slate-400">
                  {isExpired ? "Expired On" : "Valid Until"}
                </div>
                <div className="mt-1 flex items-center gap-2 text-sm font-semibold text-slate-200">
                  <CalendarClock aria-hidden="true" className="size-4 text-violet-300" />
                  <span>{formatPlanDate(subInfo.expiryDate)}</span>
                </div>
              </div>
            </div>

            {usageRows.length > 0 && (
              <div>
                <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Plan Usage
                </h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  {usageRows.map((row) => (
                    <div
                      key={row.label}
                      className="rounded-xl border border-white/[0.08] bg-white/[0.025] px-3.5 py-3"
                    >
                      <div className="text-xs text-slate-400">{row.label}</div>
                      <div className="mt-1 text-sm font-semibold text-white">
                        {formatUsageText(row.item)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <BillingInvoices />
    </main>
  );
}
