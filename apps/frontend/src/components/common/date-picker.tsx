"use client";

import * as React from "react";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { cn } from "cn";

import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export interface DatePickerProps {
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  align?: "start" | "center" | "end";
  startMonth?: Date;
  endMonth?: Date;
  minDate?: string | Date;
  maxDate?: string | Date;
  allowClear?: boolean;
  "aria-label"?: string;
}

/**
 * Parse a YYYY-MM-DD (or ISO) string into a local Date without UTC day-shift.
 */
function parseDateValue(value?: string | Date): Date | undefined {
  if (!value) return undefined;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return undefined;
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (match) {
    const parsed = new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3])
    );
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/**
 * Reusable popover date picker backed by shadcn Calendar (`captionLayout="dropdown"`).
 */
export default function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  className,
  style,
  align = "start",
  startMonth,
  endMonth,
  minDate,
  maxDate,
  allowClear = false,
  "aria-label": ariaLabel,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const selectedDate = React.useMemo(() => parseDateValue(value), [value]);
  const parsedMinDate = React.useMemo(() => parseDateValue(minDate), [minDate]);
  const parsedMaxDate = React.useMemo(() => parseDateValue(maxDate), [maxDate]);

  const disabledMatcher = React.useMemo(() => {
    if (!parsedMinDate && !parsedMaxDate) return undefined;
    return (date: Date) => {
      const normalized = new Date(date.getFullYear(), date.getMonth(), date.getDate());
      if (parsedMinDate && normalized < parsedMinDate) return true;
      if (parsedMaxDate && normalized > parsedMaxDate) return true;
      return false;
    };
  }, [parsedMinDate, parsedMaxDate]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={ariaLabel}
            style={style}
            className={cn(
              "inline-flex items-center gap-2 text-left transition focus:outline-none",
              !selectedDate && "text-slate-400",
              className
            )}
          >
            <CalendarIcon className="size-3.5 shrink-0 text-slate-400" />
            <span className="truncate">
              {selectedDate ? format(selectedDate, "MMM dd, yyyy") : placeholder}
            </span>
          </button>
        }
      />
      <PopoverContent
        align={align}
        sideOffset={6}
        className="dark w-auto border border-white/12 bg-[#0d0d2b] p-0 text-slate-100 shadow-2xl"
      >
        <Calendar
          mode="single"
          selected={selectedDate}
          defaultMonth={selectedDate}
          startMonth={startMonth}
          endMonth={endMonth}
          disabled={disabledMatcher}
          onSelect={(date) => {
            if (!date) {
              if (allowClear) {
                onChange("");
                setOpen(false);
              }
              return;
            }
            const normalized = new Date(date.getFullYear(), date.getMonth(), date.getDate());
            if (parsedMinDate && normalized < parsedMinDate) return;
            if (parsedMaxDate && normalized > parsedMaxDate) return;
            onChange(format(date, "yyyy-MM-dd"));
            setOpen(false);
          }}
          className="rounded-lg border border-white/10"
          captionLayout="dropdown"
        />
      </PopoverContent>
    </Popover>
  );
}
