"use client";

import React from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface FilterOption {
  label: string;
  value: string;
}

export interface FilterDropdownProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: (FilterOption | string)[];
  className?: string;
  style?: React.CSSProperties;
  triggerClassName?: string;
  triggerStyle?: React.CSSProperties;
  contentClassName?: string;
  fullWidth?: boolean;
  "aria-label"?: string;
}

export default function FilterDropdown({
  label,
  value,
  onChange,
  options,
  className = "",
  style,
  triggerClassName,
  triggerStyle,
  contentClassName,
  fullWidth = false,
  "aria-label": ariaLabel,
}: FilterDropdownProps) {
  const normalizedOptions: FilterOption[] = options.map((opt) =>
    typeof opt === "string" ? { label: opt, value: opt } : opt
  );
  const selectedOption = normalizedOptions.find((opt) => opt.value === value);

  return (
    <div
      className={cn("flex items-center gap-2", fullWidth && "w-full", className)}
      style={{
        display: fullWidth ? "flex" : "inline-flex",
        alignItems: "center",
        gap: 8,
        ...style,
      }}
    >
      {label && (
        <label
          style={{
            fontSize: 12,
            color: "#94a3b8",
            fontWeight: 500,
            whiteSpace: "nowrap",
          }}
        >
          {label}
        </label>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="outline"
              aria-label={ariaLabel}
              style={triggerStyle}
              className={cn(
                "h-auto justify-between gap-2 rounded-lg border-white/12 bg-white/[0.06] px-3 py-[7px] text-[13px] font-medium text-white transition hover:bg-white/10 hover:text-white focus-visible:border-violet-500/50",
                fullWidth && "w-full",
                triggerClassName
              )}
            >
              <span className="truncate">{selectedOption?.label ?? value}</span>
              <ChevronDown className="size-3.5 shrink-0 text-slate-400" />
            </Button>
          }
        />
        <DropdownMenuContent
          align="start"
          className={cn(
            "dark w-auto min-w-[max(var(--anchor-width),160px)] border border-white/12 bg-[#13122b] p-1 text-white shadow-xl",
            contentClassName
          )}
        >
          {normalizedOptions.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <DropdownMenuItem
                key={opt.value}
                onClick={() => onChange(opt.value)}
                className={cn(
                  "cursor-pointer justify-between gap-3 text-[13px] focus:bg-violet-500/20 focus:text-white",
                  isSelected ? "bg-violet-500/15 font-semibold text-white" : "text-slate-200"
                )}
              >
                <span>{opt.label}</span>
                {isSelected && <Check className="size-3.5 shrink-0 text-violet-300" />}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
