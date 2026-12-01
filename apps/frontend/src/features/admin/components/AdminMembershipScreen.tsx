"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Coupon } from "@/types";
import { DEFAULT_COUPONS } from "@/services/couponService";
import { PlanData } from "./PlanModal";

interface AdminMembershipScreenProps {
  plans: PlanData[];
  coupons: Coupon[];
  onAddPlan: () => void;
  onEditPlan: (plan: PlanData) => void;
  onToggleStatus: (plan: PlanData) => void;
  onDeletePlan: (plan: PlanData) => void;
}

const ACCENT_COLORS = [
  "#38bdf8", // cyan
  "#a855f7", // purple
  "#ec4899", // pink
  "#34d399", // emerald
  "#f59e0b", // amber
  "#06b6d4", // sky
  "#8b5cf6", // violet
  "#f43f5e", // rose
];

export default function AdminMembershipScreen({
  plans,
  coupons,
  onAddPlan,
  onEditPlan,
  onToggleStatus,
  onDeletePlan,
}: AdminMembershipScreenProps) {
  const router = useRouter();
  const displayPlans = plans || [];

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <h4
          style={{
            margin: 0,
            fontSize: 14,
            fontWeight: 700,
            color: "#ec4899",
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            fontFamily: "JetBrains Mono",
          }}
        >
          Financial Analytics &amp; Plan Revenue Overview
        </h4>
        <span style={{ fontSize: 11, color: "#64748b" }}>
          💡 Click any plan card to view filtered candidates
        </span>
      </div>

      <div
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
        style={{
          gap: 16,
          marginBottom: 24,
        }}
      >
        {displayPlans.map((plan, idx) => {
          const color = ACCENT_COLORS[idx % ACCENT_COLORS.length];
          const isPro = Boolean(plan.popular || plan.name.toLowerCase().includes("pro"));
          const displayLabel = plan.duration
            ? (plan.name.toLowerCase().includes(plan.duration.toLowerCase())
                ? plan.name
                : `${plan.duration} (${plan.name})`)
            : plan.name;
          const activeCount = plan.subscribersCount || 0;
          const revenue = (plan.priceINR || 0) * activeCount;
          const revenueText = `₹${revenue.toLocaleString("en-IN")}`;
          const subscribersText = `${activeCount.toLocaleString("en-IN")} Active Subscriber${activeCount === 1 ? "" : "s"}${
            plan.popular ? " (Popular)" : ""
          }`;

          return (
            <div
              key={plan.id || plan.name || idx}
              className="glass-card"
              onClick={() => {
                router.push(`/admin/users?plan=${encodeURIComponent(plan.name)}`);
              }}
              title={`Click to filter candidates directory by "${plan.name}" plan`}
              style={{
                padding: 18,
                borderLeft: `4px solid ${color}`,
                background: isPro
                  ? "rgba(236,72,153,0.08)"
                  : "rgba(255,255,255,0.025)",
                cursor: "pointer",
                transition: "transform 0.15s ease, background 0.15s ease, box-shadow 0.15s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "translateY(-3px)";
                e.currentTarget.style.background = isPro
                  ? "rgba(236,72,153,0.16)"
                  : "rgba(255,255,255,0.06)";
                e.currentTarget.style.boxShadow = `0 8px 24px ${color}25`;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "none";
                e.currentTarget.style.background = isPro
                  ? "rgba(236,72,153,0.08)"
                  : "rgba(255,255,255,0.025)";
                e.currentTarget.style.boxShadow = "none";
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 12, color: "#94a3b8", fontWeight: 600 }}>
                  {displayLabel}
                </div>
                <span
                  style={{
                    fontSize: 10,
                    color: color,
                    background: "rgba(255,255,255,0.06)",
                    padding: "2px 6px",
                    borderRadius: 4,
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                  }}
                >
                  View &rarr;
                </span>
              </div>
              <div
                style={{
                  fontSize: 22,
                  fontWeight: 800,
                  color: "white",
                  marginTop: 4,
                }}
              >
                {revenueText}
              </div>
              <div style={{ fontSize: 11, color, marginTop: 2 }}>
                {subscribersText}
              </div>
            </div>
          );
        })}
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 18,
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "white" }}>
          Membership &amp; Subscription Tiers
        </h3>

        <button
          type="button"
          className="btn-primary"
          onClick={onAddPlan}
          style={{
            fontSize: 12,
            padding: "8px 16px",
            borderRadius: 8,
            background: "linear-gradient(135deg, #ec4899, #7c3aed)",
          }}
        >
          + Add New Plan
        </button>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: 20,
        }}
      >
        {plans.map((plan) => (
          <MembershipPlanCard
            key={plan.id}
            plan={plan}
            coupons={coupons}
            onEditPlan={onEditPlan}
            onToggleStatus={onToggleStatus}
            onDeletePlan={onDeletePlan}
          />
        ))}
      </div>
    </div>
  );
}

interface MembershipPlanCardProps {
  plan: PlanData;
  coupons: Coupon[];
  onEditPlan: (plan: PlanData) => void;
  onToggleStatus: (plan: PlanData) => void;
  onDeletePlan: (plan: PlanData) => void;
}

function MembershipPlanCard({
  plan,
  coupons,
  onEditPlan,
  onToggleStatus,
  onDeletePlan,
}: MembershipPlanCardProps) {
  const [couponCode, setCouponCode] = useState("");
  const [testResult, setTestResult] = useState<{
    valid: boolean;
    text: string;
    finalPrice: number;
  } | null>(null);

  const checkCoupon = () => {
    const code = couponCode.trim().toUpperCase();

    if (!code) {
      setTestResult(null);
      return;
    }

    const coupon =
      coupons.find((item: Coupon) => item.code.toUpperCase() === code) ||
      DEFAULT_COUPONS.find((item: Coupon) => item.code.toUpperCase() === code);

    if (!coupon) {
      setTestResult({
        valid: false,
        text: `✕ Invalid coupon code "${code}"`,
        finalPrice: plan.priceINR,
      });
      return;
    }

    if (coupon.status === "Expired") {
      setTestResult({
        valid: false,
        text: `⚠️ Coupon ${coupon.code} is Expired!`,
        finalPrice: plan.priceINR,
      });
      return;
    }

    const applicable =
      coupon.applicablePlans.includes("All Plans") ||
      coupon.applicablePlans.includes("All") ||
      coupon.applicablePlans.some(
        (item: string) =>
          item.toLowerCase().includes(plan.name.toLowerCase()) ||
          plan.name.toLowerCase().includes(item.toLowerCase())
      );

    if (!applicable) {
      setTestResult({
        valid: false,
        text: `⚠️ Coupon ${coupon.code} is NOT eligible for ${plan.name}`,
        finalPrice: plan.priceINR,
      });
      return;
    }

    const finalPrice =
      coupon.discountType === "Percentage"
        ? Math.round(plan.priceINR * (1 - coupon.discountValue / 100))
        : Math.max(0, plan.priceINR - coupon.discountValue);

    setTestResult({
      valid: true,
      text: `✓ ${coupon.code} applied`,
      finalPrice,
    });
  };

  return (
    <div
      className="glass-card"
      style={{
        padding: 22,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        position: "relative",
        border: "1px solid rgba(255,255,255,0.08)",
        background: "rgba(255,255,255,0.02)",
        minHeight: 430,
      }}
    >
      <div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              fontFamily: "JetBrains Mono",
              color: "#ec4899",
              textTransform: "uppercase",
            }}
          >
            {plan.duration} ({plan.months} MONTH{plan.months > 1 ? "S" : ""})
          </span>
          <span
            style={{
              fontSize: 11,
              padding: "2px 8px",
              borderRadius: 4,
              background:
                plan.status === "Active"
                  ? "rgba(16, 185, 129, 0.15)"
                  : "rgba(239, 68, 68, 0.15)",
              color: plan.status === "Active" ? "#34d399" : "#f87171",
              fontWeight: 600,
            }}
          >
            ● {plan.status}
          </span>
        </div>

        <h4
          style={{
            fontSize: 20,
            fontWeight: 800,
            color: "white",
            margin: "8px 0 4px",
          }}
        >
          {plan.name}
        </h4>

        {plan.description && (
          <p
            style={{
              fontSize: 12,
              color: "#94a3b8",
              margin: "0 0 6px",
              lineHeight: 1.4,
            }}
          >
            {plan.description}
          </p>
        )}

        <div style={{ display: "flex", alignItems: "baseline", margin: "8px 0" }}>
          <span style={{ fontSize: 25, fontWeight: 800, color: "white" }}>
            ₹
            {testResult?.valid
              ? testResult.finalPrice.toLocaleString("en-IN")
              : plan.priceINR.toLocaleString("en-IN")}
          </span>
          {testResult?.valid && (
            <span
              style={{
                marginLeft: 8,
                fontSize: 12,
                color: "#94a3b8",
                textDecoration: "line-through",
              }}
            >
              ₹{plan.priceINR.toLocaleString("en-IN")}
            </span>
          )}
          <span style={{ fontSize: 11, color: "#94a3b8", marginLeft: 4 }}>
            / total
          </span>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 6,
            fontSize: 12,
            color: "#cbd5e1",
            margin: "10px 0",
          }}
        >
          {plan.features.map((feature, index) => (
            <div
              key={`${feature}-${index}`}
              style={{ display: "flex", alignItems: "flex-start", gap: 8 }}
            >
              <span style={{ color: "#10b981" }}>✓</span>
              <span>{feature}</span>
            </div>
          ))}
        </div>

        {testResult && (
          <div
            style={{
              marginBottom: 8,
              fontSize: 11,
              color: testResult.valid ? "#34d399" : "#f87171",
            }}
          >
            {testResult.text}
          </div>
        )}
      </div>

      <div>
        <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
          <input
            value={couponCode}
            onChange={(event) => setCouponCode(event.target.value)}
            placeholder="Enter code (e.g. FEST)"
            style={{
              width: "100%",
              minWidth: 0,
              background: "rgba(0,0,0,0.35)",
              border: "1px solid rgba(255,255,255,0.12)",
              color: "white",
              borderRadius: 6,
              padding: "6px 8px",
              fontSize: 11,
            }}
          />
          <button
            type="button"
            onClick={checkCoupon}
            style={{
              background: "#0891b2",
              color: "white",
              border: "none",
              borderRadius: 6,
              padding: "6px 10px",
              fontSize: 10,
              fontWeight: 700,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            Check Coupon
          </button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
          <button
            type="button"
            onClick={() => onToggleStatus(plan)}
            style={{
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.12)",
              color: "white",
              borderRadius: 8,
              padding: "8px 6px",
              cursor: "pointer",
              fontSize: 12,
              whiteSpace: "nowrap",
            }}
          >
            {plan.status === "Active" ? "Deactivate" : "Activate"}
          </button>
          <button
            type="button"
            onClick={() => onEditPlan(plan)}
            style={{
              background: "linear-gradient(135deg, #ec4899, #7c3aed)",
              border: "none",
              color: "white",
              borderRadius: 8,
              padding: "8px 6px",
              cursor: "pointer",
              fontSize: 12,
              fontWeight: 700,
              whiteSpace: "nowrap",
            }}
          >
            Edit Plan
          </button>
          <button
            type="button"
            onClick={() => onDeletePlan(plan)}
            style={{
              background: "rgba(239, 68, 68, 0.1)",
              border: "1px solid rgba(239, 68, 68, 0.25)",
              color: "#f87171",
              borderRadius: 8,
              padding: "8px 6px",
              cursor: "pointer",
              fontSize: 12,
              fontWeight: 600,
              whiteSpace: "nowrap",
            }}
          >
            Delete Plan
          </button>
        </div>
      </div>
    </div>
  );
}
