"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { PlanData } from "@/components/admin/PlanModal";

const UserMembershipModal = dynamic(
  () => import("./UserMembershipModal"),
  { ssr: false }
);
import api from "@/lib/axios";
import {
  createRazorpayOrderApi,
  verifyRazorpayPaymentApi,
} from "@/services/paymentService";
import {
  clearSubscriptionCache,
  fetchMySubscriptionApi,
  UserSubscriptionInfo,
} from "@/services/subscriptionService";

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
  const lastAutoToastKeyRef = useRef<string | null>(null);
  const activePlanToastIdRef = useRef<string | number | null>(null);

  const triggerTopRightToast = useCallback(
    (message: string, variant: "expired" | "limit" = "limit") => {
      const title =
        variant === "expired" ? "Membership Plan Expired" : "Plan Limit Reached";
      const action = {
        label: "Upgrade Plan →",
        onClick: () => {
          setUpgradeMessage(message);
          setIsOpen(true);
        },
      };

      if (variant === "expired") {
        activePlanToastIdRef.current = toast.error(title, {
          id: "plan-status-toast",
          description: message,
          duration: 7000,
          action,
        });
      } else {
        activePlanToastIdRef.current = toast.warning(title, {
          id: "plan-status-toast",
          description: message,
          duration: 7000,
          action,
        });
      }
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
    let plansLoaded = false;
    // Fetch real active plans from backend MongoDB API only when modal opens
    async function fetchPlans() {
      if (plansLoaded) return;
      try {
        const res = await api.get("/subscriptions/plans");
        if (res.data?.success && Array.isArray(res.data.data)) {
          const visiblePlans = res.data.data.filter((p: any) => p.status !== "Archived");
          plansLoaded = true;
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
      if (activePlanToastIdRef.current !== null) {
        toast.dismiss(activePlanToastIdRef.current);
        activePlanToastIdRef.current = null;
      }
      if (plan?.id) {
        setCurrentPlanId(plan.id);
      }
    };

    window.addEventListener("open-membership-modal", handleOpen);
    window.addEventListener("plan-limit-toast", handleToast);
    window.addEventListener("subscription-updated", handleSubUpdated);
    window.addEventListener("subscription-usage-updated", handleUsageUpdated);

    return () => {
      window.removeEventListener("open-membership-modal", handleOpen);
      window.removeEventListener("plan-limit-toast", handleToast);
      window.removeEventListener("subscription-updated", handleSubUpdated);
      window.removeEventListener("subscription-usage-updated", handleUsageUpdated);
    };
  }, [checkSubAndNotify, triggerTopRightToast]);

  const handleSubscribe = async (plan: PlanData) => {
    const isLoaded = await loadRazorpayScript();
    if (!isLoaded) {
      toast.error("Razorpay payment gateway failed to load. Please check your internet connection.");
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

            clearSubscriptionCache();
            setCurrentPlanId(plan.id);
            setIsOpen(false);
            toast.success(`${plan.name} membership activated!`);

            if (typeof window !== "undefined") {
              window.dispatchEvent(
                new CustomEvent("subscription-updated", { detail: { plan } })
              );
            }
          }
        } catch (err: any) {
          console.error("Payment verification failed:", err);
          toast.error(
            err?.response?.data?.message ||
              "Payment verification failed. Please contact support."
          );
        }
      },
      modal: {
        ondismiss: function () {
          toast.info("Payment cancelled.");
        },
      },
    };

    const razorpay = new (window as any).Razorpay(options);
    razorpay.open();
  };

  if (!isOpen) return null;

  return (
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
  );
}
