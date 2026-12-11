"use client";

import React, { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * Top-bar notification bell button for the Admin Portal.
 * Syncs unread count with AdminNotificationsWidget via custom window events
 * and opens the Admin Notification Center modal on click.
 */
export default function AdminNotificationBell() {
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const handleNotifCount = (event: Event) => {
      const detail = (event as CustomEvent<{ unreadCount?: number }>).detail;
      if (typeof detail?.unreadCount === "number") {
        setUnreadCount(detail.unreadCount);
      }
    };

    window.addEventListener("admin-notifications-count", handleNotifCount);
    window.dispatchEvent(new CustomEvent("request-admin-notifications-count"));

    return () => {
      window.removeEventListener("admin-notifications-count", handleNotifCount);
    };
  }, []);

  const handleClick = () => {
    window.dispatchEvent(new CustomEvent("open-admin-notifications"));
  };

  const label =
    unreadCount > 0
      ? `Admin Notifications (${unreadCount} unread)`
      : "Admin Notifications";

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            onClick={handleClick}
            aria-label={label}
            className="group relative inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-pink-500/35 bg-pink-500/10 text-pink-300 transition-all hover:border-pink-400/60 hover:bg-pink-500/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/60 cursor-pointer"
          >
            <Bell
              className={`size-4 transition-transform duration-200 group-hover:scale-105 ${
                unreadCount > 0 ? "text-pink-200" : ""
              }`}
            />
            {unreadCount > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex min-w-[18px] items-center justify-center rounded-full bg-linear-to-r from-rose-500 to-pink-500 px-1 py-0.5 text-[10px] font-bold leading-none text-white shadow-md shadow-pink-500/40 ring-2 ring-[#0a0a1c]">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>
        }
      />
      <TooltipContent side="bottom" sideOffset={8}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
