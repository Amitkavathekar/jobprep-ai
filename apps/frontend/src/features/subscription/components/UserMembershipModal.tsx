"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import { PlanData } from "@/components/admin/PlanModal";

export interface UserMembershipModalProps {
  isOpen: boolean;
  onClose: () => void;
  plans: PlanData[];
  currentPlanId?: string | null;
  upgradeMessage?: string | null;
  onSubscribe: (plan: PlanData) => Promise<void> | void;
}

export default function UserMembershipModal({
  isOpen,
  onClose,
  plans,
  currentPlanId = null,
  upgradeMessage = null,
  onSubscribe,
}: UserMembershipModalProps) {
  const [processingPlanId, setProcessingPlanId] = useState<string | null>(null);
  const [hoveredPlanId, setHoveredPlanId] = useState<string | null>(null);

  if (!isOpen) return null;

  const hasActivePlan = Boolean(currentPlanId && currentPlanId.trim());

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(5, 5, 20, 0.82)",
        backdropFilter: "blur(14px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "12px",
        overflowY: "auto",
      }}
      onClick={onClose}
    >
      <div
        className="fade-in glass-card max-h-[95vh] w-full max-w-7xl overflow-y-auto rounded-3xl border border-violet-500/35 p-4 sm:p-6 2xl:max-w-screen-2xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{
          background: "linear-gradient(145deg, rgba(15, 15, 42, 0.95), rgba(7, 7, 26, 0.98))",
          boxShadow: "0 25px 70px rgba(0, 0, 0, 0.8), 0 0 40px rgba(124, 58, 237, 0.25)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 }}>
          <div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 12px", borderRadius: 20, background: "rgba(124,58,237,0.15)", border: "1px solid rgba(124,58,237,0.3)", color: "#c4b5fd", fontSize: 11, fontWeight: 700, marginBottom: 6, fontFamily: "JetBrains Mono" }}>
              ⚡ UNLOCK ALL PREMIUM FEATURES
            </div>
            <h2 style={{ fontSize: 24, fontWeight: 800, color: "white", margin: 0, letterSpacing: "-0.02em" }}>
              Upgrade Your <span className="gradient-text">Membership Plan</span>
            </h2>

          </div>
          <button
            type="button"
            aria-label="Close Modal"
            onClick={onClose}
            style={{
              background: "rgba(255, 255, 255, 0.08)",
              border: "1px solid rgba(255, 255, 255, 0.12)",
              color: "rgba(255, 255, 255, 0.7)",
              borderRadius: "50%",
              width: 36,
              height: 36,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              fontSize: 18,
              transition: "all 0.2s ease",
            }}
          >
            ✕
          </button>
        </div>

        {/* Upgrade alert notification if limit reached or subscription expired */}
        {upgradeMessage && (
          <div
            style={{
              marginBottom: 24,
              padding: "14px 20px",
              borderRadius: 14,
              background: "linear-gradient(135deg, rgba(239, 68, 68, 0.18), rgba(220, 38, 38, 0.08))",
              border: "1px solid rgba(239, 68, 68, 0.4)",
              display: "flex",
              alignItems: "center",
              gap: 12,
              color: "#fecaca",
              fontSize: 14,
              fontWeight: 600,
              boxShadow: "0 4px 16px rgba(239, 68, 68, 0.15)",
            }}
          >
            <span style={{ fontSize: 20 }}>⚠️</span>
            <div style={{ flex: 1 }}>
              <div style={{ color: "#ffffff", fontWeight: 700, fontSize: 14 }}>
                {upgradeMessage}
              </div>
              <div style={{ color: "rgba(254, 202, 202, 0.8)", fontSize: 12, marginTop: 2 }}>
                Upgrade your subscription to unlock uninterrupted access and continue seamlessly.
              </div>
            </div>
          </div>
        )}

        {/* Plans Grid */}
        <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {plans.map((plan) => {
            const isCurrent = Boolean(
              currentPlanId &&
              (currentPlanId === plan.id ||
                currentPlanId.toLowerCase() === plan.name.toLowerCase())
            );
            const isPopular = plan.popular || plan.badge?.toLowerCase().includes("popular");
            const isHovered = hoveredPlanId === plan.id;
            const isButtonDisabled = Boolean(isCurrent || hasActivePlan || processingPlanId);

            return (
              <div
                key={plan.id}
                onMouseEnter={() => setHoveredPlanId(plan.id)}
                onMouseLeave={() => setHoveredPlanId((prev) => (prev === plan.id ? null : prev))}
                style={{
                  position: "relative",
                  background: isHovered
                    ? isPopular
                      ? "linear-gradient(160deg, rgba(124, 58, 237, 0.28), rgba(15, 15, 42, 0.95))"
                      : "rgba(255, 255, 255, 0.06)"
                    : isPopular
                      ? "linear-gradient(160deg, rgba(124, 58, 237, 0.2), rgba(15, 15, 42, 0.9))"
                      : "rgba(255, 255, 255, 0.03)",
                  border: isHovered
                    ? isPopular
                      ? "2px solid rgba(167, 139, 250, 0.95)"
                      : "1px solid rgba(139, 92, 246, 0.55)"
                    : isPopular
                      ? "2px solid rgba(124, 58, 237, 0.7)"
                      : "1px solid rgba(255, 255, 255, 0.08)",
                  borderRadius: 18,
                  padding: "18px 18px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  transform: isHovered ? "translateY(-6px)" : "translateY(0)",
                  boxShadow: isHovered
                    ? isPopular
                      ? "0 18px 42px rgba(124, 58, 237, 0.42)"
                      : "0 14px 32px rgba(124, 58, 237, 0.22)"
                    : isPopular
                      ? "0 12px 30px rgba(124, 58, 237, 0.3)"
                      : undefined,
                  transition: "transform 0.22s ease, border-color 0.22s ease, box-shadow 0.22s ease, background 0.22s ease",
                }}
              >
                {plan.badge && (
                  <div
                    style={{
                      position: "absolute",
                      top: -12,
                      right: 16,
                      background: isPopular ? "linear-gradient(135deg, #7c3aed, #a855f7)" : "rgba(6, 182, 212, 0.9)",
                      color: "white",
                      fontSize: 10,
                      fontWeight: 800,
                      padding: "3px 10px",
                      borderRadius: 12,
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                      boxShadow: "0 4px 12px rgba(0,0,0,0.4)",
                    }}
                  >
                    {plan.badge}
                  </div>
                )}

                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "rgba(148,163,184,0.8)", marginBottom: 4, fontFamily: "JetBrains Mono" }}>
                    {plan.duration}
                  </div>
                  <h3 style={{ fontSize: 18, fontWeight: 800, color: "white", margin: "0 0 6px 0" }}>
                    {plan.name}
                  </h3>
                  {plan.description && (
                    <p style={{ fontSize: 12, color: "rgba(148,163,184,0.8)", margin: "0 0 10px 0", lineHeight: 1.4 }}>
                      {plan.description}
                    </p>
                  )}

                  {/* Price display */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 12 }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                      <span style={{ fontSize: 26, fontWeight: 900, color: "white", letterSpacing: "-0.03em" }}>
                        ₹{plan.priceINR.toLocaleString()}
                      </span>
                      {plan.originalPriceINR && plan.originalPriceINR > plan.priceINR && (
                        <span style={{ fontSize: 14, color: "rgba(148,163,184,0.5)", textDecoration: "line-through" }}>
                          ₹{plan.originalPriceINR.toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Limits summary */}
                  <div
                    style={{
                      padding: "8px 10px",
                      borderRadius: 10,
                      background: "rgba(255, 255, 255, 0.04)",
                      border: "1px solid rgba(255, 255, 255, 0.06)",
                      marginBottom: 12,
                      fontSize: 11,
                      color: "rgba(226, 232, 240, 0.8)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 3,
                    }}
                  >
                    <div>🎯 <strong>{plan.mockLimit}</strong></div>
                    <div>⚡ <strong>{plan.atsLimit}</strong></div>
                    {plan.aiCredits ? <div>💎 <strong>{plan.aiCredits} AI Credits</strong> included</div> : null}
                  </div>

                  {/* Features list */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 14 }}>
                    {plan.features.map((feat: string, idx: number) => (
                      <div key={idx} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12, color: "rgba(226, 232, 240, 0.85)" }}>
                        <span style={{ color: "#10b981", fontSize: 12, fontWeight: 800 }}>✓</span>
                        <span>{feat}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Button */}
                <button
                  type="button"
                  className={`${isPopular ? "btn-primary" : "btn-ghost"} disabled:pointer-events-none`}
                  title={
                    isCurrent
                      ? "This is your currently active plan"
                      : hasActivePlan
                        ? "You already have an active membership plan"
                        : undefined
                  }
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    fontSize: 13,
                    fontWeight: 700,
                    borderRadius: 10,
                    justifyContent: "center",
                    background: isCurrent ? "rgba(16, 185, 129, 0.2)" : undefined,
                    borderColor: isCurrent ? "#10b981" : undefined,
                    color: isCurrent ? "#10b981" : undefined,
                    opacity: isCurrent ? 1 : isButtonDisabled ? 0.45 : 1,
                    cursor: isButtonDisabled ? "not-allowed" : "pointer",
                  }}
                  disabled={isButtonDisabled}
                  onClick={async () => {
                    if (isButtonDisabled) return;
                    try {
                      setProcessingPlanId(plan.id);
                      await onSubscribe(plan);
                    } catch (err: any) {
                      toast.error(err?.response?.data?.message || err?.message || "Failed to initiate payment");
                    } finally {
                      setProcessingPlanId(null);
                    }
                  }}
                >
                  {isCurrent
                    ? "✓ Currently Active"
                    : processingPlanId === plan.id
                      ? "Processing Payment..."
                      : "Upgrade Now →"}
                </button>
              </div>
            );
          })}
        </div>

        {/* Footer Guarantee */}

      </div>
    </div>
  );
}
