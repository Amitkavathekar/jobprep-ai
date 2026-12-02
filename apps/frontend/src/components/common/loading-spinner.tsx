import React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface LoadingSpinnerProps {
  variant?: "square-spin" | "spinner";
  size?: "sm" | "md" | "lg" | number;
  text?: string;
  color?: string;
  className?: string;
  fullScreen?: boolean;
  minHeight?: number | string;
}

const sizeMap = {
  sm: 16,
  md: 26,
  lg: 38,
};

export default function LoadingSpinner({
  variant = "square-spin",
  size = "md",
  text,
  color,
  className = "",
  fullScreen = false,
  minHeight,
}: LoadingSpinnerProps) {
  const pixelSize = typeof size === "number" ? size : sizeMap[size];
  const isBlockContainer = Boolean(text || minHeight || fullScreen);

  const indicator =
    variant === "square-spin" ? (
      <span
        aria-hidden="true"
        className={cn("square-spin-loader shrink-0", !isBlockContainer && className)}
        style={{
          width: pixelSize,
          height: pixelSize,
          borderRadius: pixelSize <= 18 ? 4 : 6,
          ...(color
            ? {
                background: color,
                borderColor: "rgba(255, 255, 255, 0.25)",
                boxShadow: `0 0 16px ${color}66`,
              }
            : {}),
        }}
      />
    ) : (
      <Loader2
        aria-hidden="true"
        style={{
          width: pixelSize,
          height: pixelSize,
          color: color || "#a855f7",
        }}
        className={cn("animate-spin", !isBlockContainer && className)}
      />
    );

  if (!isBlockContainer) {
    return (
      <span
        role="status"
        aria-label="Loading"
        className="inline-flex items-center justify-center"
      >
        {indicator}
      </span>
    );
  }

  const content = (
    <div
      role="status"
      aria-label={text || "Loading"}
      className={cn("flex w-full flex-col items-center justify-center gap-3", className)}
      style={{
        minHeight: fullScreen ? "100vh" : minHeight || "auto",
      }}
    >
      {indicator}
      {text && (
        <span
          style={{
            fontSize: 13,
            color: "#94a3b8",
            fontWeight: 500,
          }}
        >
          {text}
        </span>
      )}
    </div>
  );

  if (fullScreen) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center"
        style={{
          backgroundColor: "#07071a",
        }}
      >
        {content}
      </div>
    );
  }

  return content;
}

export type SquareSpinProps = Omit<LoadingSpinnerProps, "variant">;

export function SquareSpin({
  size = "md",
  className = "",
  ...props
}: SquareSpinProps = {}) {
  return (
    <LoadingSpinner
      variant="square-spin"
      size={size}
      className={className}
      {...props}
    />
  );
}
