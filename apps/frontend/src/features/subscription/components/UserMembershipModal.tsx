"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import { PlanData } from "@/components/admin/PlanModal";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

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

  if (!isOpen) return null;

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
        className="fade-in glass-card [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{
          width: "100%",
          maxWidth: 1340,
          background: "linear-gradient(145deg, rgba(15, 15, 42, 0.95), rgba(7, 7, 26, 0.98))",
          border: "1px solid rgba(124, 58, 237, 0.35)",
          borderRadius: 24,
          padding: "22px 28px",
          boxShadow: "0 25px 70px rgba(0, 0, 0, 0.8), 0 0 40px rgba(124, 58, 237, 0.25)",
          maxHeight: "95vh",
          overflowY: "auto",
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
            <p style={{ color: "rgba(148,163,184,0.7)", fontSize: 13, margin: "4px 0 0" }}>
              Unlock complete AI analysis, all ATS checks, unlimited mock interview questions &amp; full model answers.
            </p>
          </div>
          <Tooltip>
            <TooltipTrigger
              render={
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
              }
            />
            <TooltipContent side="left" sideOffset={6}>
              Close Modal
            </TooltipContent>
          </Tooltip>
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
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16, marginBottom: 16 }}>
          {plans.map((plan) => {
            const isCurrent = Boolean(
              currentPlanId &&
                (currentPlanId === plan.id ||
                  currentPlanId.toLowerCase() === plan.name.toLowerCase())
            );
            const isPopular = plan.popular || plan.badge?.toLowerCase().includes("popular");

            return (
              <div
                key={plan.id}
                style={{
                  position: "relative",
                  background: isPopular
                    ? "linear-gradient(160deg, rgba(124, 58, 237, 0.2), rgba(15, 15, 42, 0.9))"
                    : "rgba(255, 255, 255, 0.03)",
                  border: isPopular
                    ? "2px solid rgba(124, 58, 237, 0.7)"
                    : "1px solid rgba(255, 255, 255, 0.08)",
                  borderRadius: 18,
                  padding: "18px 18px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  boxShadow: isPopular
                    ? "0 12px 30px rgba(124, 58, 237, 0.3)"
                    : undefined,
                  transition: "transform 0.2s ease, border-color 0.2s ease",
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
                  className={isPopular ? "btn-primary" : "btn-ghost"}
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
                    opacity: processingPlanId === plan.id ? 0.7 : 1,
                    cursor: isCurrent || processingPlanId ? "not-allowed" : "pointer",
                  }}
                  disabled={Boolean(isCurrent || processingPlanId)}
                  onClick={async () => {
                    if (isCurrent || processingPlanId) return;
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
