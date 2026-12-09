"use client";

import React from "react";
import { Lock } from "lucide-react";

export interface LockedBlurOverlayProps {
  isLocked?: boolean;
  onOpenUpgradeModal?: () => void;
  customText?: string;
  style?: React.CSSProperties;
  className?: string;
  children: React.ReactNode;
}

export default function LockedBlurOverlay({
  isLocked = false,
  onOpenUpgradeModal,
  customText,
  style,
  className = "",
  children,
}: LockedBlurOverlayProps) {
  if (!isLocked) {
    return (
      <div style={style} className={className}>
        {children}
      </div>
    );
  }

  const handleOpen = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onOpenUpgradeModal) {
      onOpenUpgradeModal();
    } else if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("open-membership-modal", {
          detail: {
            message: customText
              ? `Upgrade your plan ${customText}.`
              : "Your plan limit has been reached. Upgrade your plan to continue.",
          },
        })
      );
    }
  };

  return (
    <div
      className={`group relative overflow-hidden transition-all duration-200 ${className}`}
      style={{
        position: "relative",
        overflow: "hidden",
        borderRadius: 12,
        ...style,
      }}
    >
      <div
        style={{
          filter: "blur(5px)",
          userSelect: "none",
          pointerEvents: "none",
          opacity: 0.45,
          width: "100%",
        }}
      >
        {children}
      </div>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "rgba(11, 10, 32, 0.45)",
          backdropFilter: "blur(2px)",
          padding: 12,
          zIndex: 10,
        }}
      >
        <button
          type="button"
          onClick={handleOpen}
          className="transition hover:scale-[1.02] hover:border-violet-400/70 active:scale-[0.99]"
          style={{
            background: "rgba(17, 14, 42, 0.94)",
            border: "1px solid rgba(139, 92, 246, 0.45)",
            boxShadow:
              "0 8px 28px rgba(0, 0, 0, 0.55), 0 0 18px rgba(124, 58, 237, 0.22)",
            borderRadius: 12,
            padding: "10px 18px",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            cursor: "pointer",
            maxWidth: "100%",
            textAlign: "center",
          }}
        >
          <Lock size={15} color="#fbbf24" style={{ flexShrink: 0 }} />
          <span style={{ fontSize: 13, lineHeight: 1.35 }}>
            <span style={{ fontWeight: 700, color: "#a78bfa" }}>
              Upgrade Membership Plan
            </span>{" "}
            <span style={{ fontWeight: 600, color: "#ffffff" }}>
              {customText || "to view remaining points"}
            </span>
          </span>
        </button>
      </div>
    </div>
  );
}
