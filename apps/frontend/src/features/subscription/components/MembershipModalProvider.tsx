"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import UserMembershipModal from "./UserMembershipModal";
import { PlanData } from "@/components/admin/PlanModal";
import api from "@/lib/axios";
import {
  createRazorpayOrderApi,
  verifyRazorpayPaymentApi,
} from "@/services/paymentService";
import { fetchMySubscriptionApi, UserSubscriptionInfo } from "@/services/subscriptionService";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if ((window as any).Razorpay) return resolve(true);

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function MembershipModalProvider() {
  const [isOpen, setIsOpen] = useState(false);
  const [currentPlanId, setCurrentPlanId] = useState<string | null>(null);
  const [upgradeMessage, setUpgradeMessage] = useState<string | null>(null);
  const [plans, setPlans] = useState<PlanData[]>([]);
  const [planToast, setPlanToast] = useState<{
    id: number;
    title: string;
    message: string;
    variant: "expired" | "limit";
  } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAutoToastKeyRef = useRef<string | null>(null);

  const triggerTopRightToast = useCallback(
    (message: string, variant: "expired" | "limit" = "limit") => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      setPlanToast({
        id: Date.now(),
        title: variant === "expired" ? "Membership Plan Expired" : "Plan Limit Reached",
        message,
        variant,
      });
      toastTimerRef.current = setTimeout(() => {
        setPlanToast(null);
        toastTimerRef.current = null;
      }, 7000);
    },
    []
  );

  const checkSubAndNotify = useCallback(
    (sub: UserSubscriptionInfo | null) => {
      if (!sub) return;
      if (sub.isExpired) {
        const key = `expired:${sub.plan?.name || "plan"}`;
        if (lastAutoToastKeyRef.current !== key) {
          lastAutoToastKeyRef.current = key;
          triggerTopRightToast(
            "Your membership plan has expired. Upgrade or renew your plan to continue.",
            "expired"
          );
        }
        return;
      }

      if (sub.hasActiveSubscription) {
        const meteredEntries: Array<[string, any]> = [
          ["AI Analyses", sub.usage?.aiAnalyses],
          ["Resume Optimizations", sub.usage?.resumeOptimizations],
          ["ATS Scans", sub.usage?.atsScans],
          ["Interview Prep", sub.usage?.questionBank],
          ["Mock Interviews", sub.usage?.mockInterviews],
        ];
        const exhausted = meteredEntries
          .filter(([, u]) => u && !u.isDisabled && !u.isUnlimited && u.limitReached)
          .map(([label]) => label);

        if (exhausted.length > 0) {
          const key = `limit:${sub.plan?.id || sub.plan?.name}:${exhausted.join(",")}`;
          if (lastAutoToastKeyRef.current !== key) {
            lastAutoToastKeyRef.current = key;
            triggerTopRightToast(
              `Your ${sub.plan?.name || "membership"} limit for ${exhausted.join(", ")} has been reached. Upgrade your plan to continue.`,
              "limit"
            );
          }
        }
      }
    },
    [triggerTopRightToast]
  );

  useEffect(() => {
    // Fetch real active plans from backend MongoDB API
    async function fetchPlans() {
      try {
        const res = await api.get("/subscriptions/plans");
        if (res.data?.success && Array.isArray(res.data.data)) {
          const visiblePlans = res.data.data.filter((p: any) => p.status !== "Archived");
          setPlans(visiblePlans);
        }
      } catch (err) {
        console.warn("Could not fetch plans from backend:", err);
      }
    }

    async function syncActivePlanId() {
      try {
        const sub = await fetchMySubscriptionApi();
        checkSubAndNotify(sub);
        if (sub?.hasActiveSubscription && !sub.isExpired) {
          setCurrentPlanId(sub.plan?.id || sub.plan?.name || null);
          return;
        }
        setCurrentPlanId(null);
      } catch {
        try {
          const raw = localStorage.getItem("user");
          if (raw) {
            const u = JSON.parse(raw);
            const hasSub = Boolean(u?.hasActiveSubscription && (!u?.planExpiry || new Date(u.planExpiry) > new Date()));
            setCurrentPlanId(hasSub ? u?.planId || u?.plan || null : null);
          }
        } catch {}
      }
    }

    fetchPlans();
    syncActivePlanId();

    const handleOpen = (e?: Event) => {
      const customEvent = e as CustomEvent<{ message?: string | null; feature?: string; showToast?: boolean }>;
      if (customEvent?.detail?.message) {
        setUpgradeMessage(customEvent.detail.message);
      } else {
        setUpgradeMessage(null);
      }

      fetchPlans();
      syncActivePlanId();
      setIsOpen(true);
    };

    const handleToast = (e: Event) => {
      const customEvent = e as CustomEvent<{ message?: string; variant?: "expired" | "limit" }>;
      const msg = customEvent?.detail?.message;
      if (msg) {
        triggerTopRightToast(msg, customEvent?.detail?.variant || "limit");
      }
    };

    const handleUsageUpdated = () => {
      syncActivePlanId();
    };

    const handleSubUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ plan?: PlanData }>;
      const plan = customEvent?.detail?.plan;
      lastAutoToastKeyRef.current = null;
      setPlanToast(null);
      if (plan?.id) {
        setCurrentPlanId(plan.id);
      }
    };

    window.addEventListener("open-membership-modal", handleOpen);
    window.addEventListener("plan-limit-toast", handleToast);
    window.addEventListener("subscription-updated", handleSubUpdated);
    window.addEventListener("subscription-usage-updated", handleUsageUpdated);

    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      window.removeEventListener("open-membership-modal", handleOpen);
      window.removeEventListener("plan-limit-toast", handleToast);
      window.removeEventListener("subscription-updated", handleSubUpdated);
      window.removeEventListener("subscription-usage-updated", handleUsageUpdated);
    };
  }, [checkSubAndNotify, triggerTopRightToast]);

  const handleSubscribe = async (plan: PlanData) => {
    const isLoaded = await loadRazorpayScript();
    if (!isLoaded) {
      alert("Razorpay payment gateway failed to load. Please check your internet connection.");
      return;
    }

    let user: any = null;
    try {
      const raw = localStorage.getItem("user");
      if (raw) user = JSON.parse(raw);
    } catch {}

    const orderData = await createRazorpayOrderApi(plan.id);

    const options = {
      key: orderData.keyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
      amount: orderData.amount,
      currency: orderData.currency || "INR",
      name: "JobPrep AI",
      description: `Upgrade to ${orderData.planName} Membership`,
      order_id: orderData.orderId,
      prefill: {
        name: user?.name || user?.fullName || "",
        email: user?.email || "",
        contact: user?.phone || user?.phoneNo || "",
      },
      theme: {
        color: "#7c3aed",
      },
      handler: async function (response: any) {
        try {
          const verifyRes = await verifyRazorpayPaymentApi({
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
            planId: plan.id,
          });

          if (verifyRes.success) {
            try {
              const raw = localStorage.getItem("user");
              const u = raw ? JSON.parse(raw) : {};
              u.hasActiveSubscription = true;
              u.isSubscribed = true;
              u.plan = plan.name;
              u.planId = plan.id;
              if (verifyRes.data?.expiryDate) {
                u.planExpiry = verifyRes.data.expiryDate;
              }
              localStorage.setItem("user", JSON.stringify(u));
            } catch {}

            setCurrentPlanId(plan.id);
            setIsOpen(false);

            if (typeof window !== "undefined") {
              window.dispatchEvent(
                new CustomEvent("subscription-updated", { detail: { plan } })
              );
            }
          }
        } catch (err: any) {
          console.error("Payment verification failed:", err);
          alert(
            err?.response?.data?.message ||
              "Payment verification failed. Please contact support."
          );
        }
      },
      modal: {
        ondismiss: function () {
          console.log("Payment dismissed by user");
        },
      },
    };

    const razorpay = new (window as any).Razorpay(options);
    razorpay.open();
  };

  return (
    <>
      {planToast && (
        <div
          key={planToast.id}
          role="alert"
          style={{
            position: "fixed",
            top: 20,
            right: 24,
            zIndex: 10050,
            width: "min(380px, calc(100vw - 32px))",
            background: "rgba(15, 23, 42, 0.96)",
            border:
              planToast.variant === "expired"
                ? "1px solid rgba(239, 68, 68, 0.55)"
                : "1px solid rgba(245, 158, 11, 0.55)",
            borderRadius: 14,
            padding: "14px 16px",
            boxShadow: "0 18px 40px rgba(0, 0, 0, 0.7)",
            backdropFilter: "blur(16px)",
            color: "#f8fafc",
            display: "flex",
            alignItems: "flex-start",
            gap: 12,
          }}
        >
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: 10,
              background:
                planToast.variant === "expired"
                  ? "rgba(239, 68, 68, 0.18)"
                  : "rgba(245, 158, 11, 0.18)",
              border:
                planToast.variant === "expired"
                  ? "1px solid rgba(239, 68, 68, 0.45)"
                  : "1px solid rgba(245, 158, 11, 0.45)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 16,
              flexShrink: 0,
            }}
          >
            ⚠️
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 800,
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                color: planToast.variant === "expired" ? "#fca5a5" : "#fcd34d",
              }}
            >
              {planToast.title}
            </div>
            <p
              style={{
                fontSize: 12.5,
                color: "#e2e8f0",
                margin: "4px 0 10px",
                lineHeight: 1.45,
              }}
            >
              {planToast.message}
            </p>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setUpgradeMessage(planToast.message);
                  setIsOpen(true);
                }}
                style={{
                  padding: "5px 12px",
                  borderRadius: 8,
                  border: "none",
                  background: "linear-gradient(135deg, #7c3aed, #ec4899)",
                  color: "white",
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Upgrade Plan →
              </button>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      onClick={() => setPlanToast(null)}
                      style={{
                        marginLeft: "auto",
                        background: "transparent",
                        border: "none",
                        color: "#94a3b8",
                        fontSize: 12,
                        cursor: "pointer",
                        padding: "2px 6px",
                      }}
                      aria-label="Dismiss plan notification"
                    >
                      ✕
                    </button>
                  }
                />
                <TooltipContent side="left" sideOffset={6}>
                  Dismiss
                </TooltipContent>
              </Tooltip>
            </div>
          </div>
        </div>
      )}

      <UserMembershipModal
        isOpen={isOpen}
        onClose={() => {
          setIsOpen(false);
          setUpgradeMessage(null);
        }}
        plans={plans}
        currentPlanId={currentPlanId}
        upgradeMessage={upgradeMessage}
        onSubscribe={handleSubscribe}
      />
    </>
  );
}
