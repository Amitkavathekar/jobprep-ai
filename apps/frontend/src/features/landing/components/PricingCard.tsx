import React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface PricingPlan {
  name: string;
  description?: string;
  badge: string;
  tag?: string;
  priceINR: number;
  period: string;
  moEquivalent: string;
  mockLimit: string;
  atsLimit: string;
  popular?: boolean;
  isElite?: boolean;
  color: string;
  bgBorder?: string;
  features: string[];
  cta: string;
  href?: string;
}

export interface PricingCardProps {
  plan: PricingPlan;
  className?: string;
  compact?: boolean;
}

export function PricingCard({ plan, className, compact = false }: PricingCardProps) {
  return (
    <div
      className={cn(
        "relative flex flex-col justify-between rounded-3xl border text-left transition-transform duration-300 hover:-translate-y-1.5",
        compact ? "p-5" : "p-7",
        plan.bgBorder || "border-white/10",
        !plan.popular && !plan.isElite ? "bg-white/5" : "",
        className
      )}
    >
      <div>
        {plan.tag && (
          <div
            className={cn(
              "absolute -top-3 right-5 rounded-full px-3 py-0.5 text-[10px] font-extrabold text-white shadow-lg tracking-wider",
              plan.popular
                ? "bg-gradient-to-br from-violet-600 to-pink-500"
                : "bg-gradient-to-br from-amber-500 to-amber-700"
            )}
          >
            {plan.tag}
          </div>
        )}

        <div className={cn("flex items-center justify-between", compact ? "mb-2" : "mb-3")}>
          <h3 className={cn("font-extrabold text-white", compact ? "text-lg" : "text-[22px]")}>
            {plan.name}
          </h3>
          <span
            className={cn(
              "rounded-lg border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] font-semibold",
              plan.color
            )}
          >
            {plan.badge}
          </span>
        </div>

        {plan.description && (
          <p className={cn("text-xs leading-relaxed text-slate-400", compact ? "mb-2 line-clamp-2" : "mb-3")}>
            {plan.description}
          </p>
        )}

        <div className="mb-1 flex items-baseline gap-1.5">
          <span className={cn("font-mono font-extrabold text-white", compact ? "text-2xl" : "text-3xl")}>
            ₹{plan.priceINR.toLocaleString("en-IN")}
          </span>
          <span className="text-xs text-slate-400">{plan.period}</span>
        </div>
        <div className={cn("text-xs font-semibold text-cyan-500", compact ? "mb-3" : "mb-5")}>
          Equivalent to ~{plan.moEquivalent}
        </div>

        <div className={cn("rounded-xl border border-white/5 bg-black/25 text-slate-200", compact ? "mb-3 p-2.5 text-[11px]" : "mb-5 p-3 text-xs")}>
          <div className="flex flex-col gap-1">
            <div>
              🎤 <strong className="font-semibold text-white">Mock:</strong> {plan.mockLimit}
            </div>
            <div>
              📊 <strong className="font-semibold text-white">ATS:</strong> {plan.atsLimit}
            </div>
          </div>
        </div>

        <hr className={cn("border-white/10", compact ? "mb-3" : "mb-5")} />

        <ul className={cn("flex flex-col", compact ? "mb-4 gap-1.5" : "mb-7 gap-3")}>
          {plan.features.map((feat, fIdx) => (
            <li
              key={fIdx}
              className={cn(
                "flex items-start gap-2 leading-snug text-slate-300",
                compact ? "text-xs" : "text-[13px] leading-tight"
              )}
            >
              <span className={cn("font-extrabold", plan.color)}>✓</span>
              <span>{feat}</span>
            </li>
          ))}
        </ul>
      </div>

      <Link href={plan.href || "/login"} className="w-full block">
        <Button
          size={compact ? "default" : "lg"}
          className={cn(
            "w-full rounded-xl text-center font-bold transition-all hover:scale-[1.02] h-auto cursor-pointer",
            compact ? "min-h-[38px] py-2 text-xs" : "min-h-[44px] py-3 text-sm",
            plan.popular
              ? "bg-gradient-to-br from-violet-600 to-cyan-500 text-white shadow-[0_0_20px_rgba(124,58,237,0.4)] hover:opacity-95"
              : plan.isElite
              ? "bg-gradient-to-br from-amber-500 to-amber-600 text-white hover:opacity-95"
              : "bg-white/10 text-white hover:bg-white/20 border border-white/10"
          )}
        >
          {plan.cta} →
        </Button>
      </Link>
    </div>
  );
}

export default PricingCard;
