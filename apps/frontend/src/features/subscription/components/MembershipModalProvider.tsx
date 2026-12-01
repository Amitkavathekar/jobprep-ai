"use client";

import React, { useState, useEffect } from "react";
import UserMembershipModal from "./UserMembershipModal";
import { PlanData } from "@/components/admin/PlanModal";
import api from "@/lib/axios";
import {
  createRazorpayOrderApi,
  verifyRazorpayPaymentApi,
} from "@/services/paymentService";
import { fetchMySubscriptionApi } from "@/services/subscriptionService";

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
      const customEvent = e as CustomEvent<{ message?: string; feature?: string }>;
      if (customEvent?.detail?.message) {
        setUpgradeMessage(customEvent.detail.message);
      } else {
        setUpgradeMessage(null);
      }

      fetchPlans();
      syncActivePlanId();
      setIsOpen(true);
    };

    const handleSubUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ plan?: PlanData }>;
      const plan = customEvent?.detail?.plan;
      if (plan?.id) {
        setCurrentPlanId(plan.id);
      }
    };

    window.addEventListener("open-membership-modal", handleOpen);
    window.addEventListener("subscription-updated", handleSubUpdated);

    return () => {
      window.removeEventListener("open-membership-modal", handleOpen);
      window.removeEventListener("subscription-updated", handleSubUpdated);
    };
  }, []);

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
