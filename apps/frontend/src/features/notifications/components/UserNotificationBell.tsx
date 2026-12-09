"use client";

import React, { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * Top-bar notification bell button for the user module.
 * Syncs unread count with UserNotificationsWidget via custom window events
 * and opens the Notification Center modal on click.
 */
export default function UserNotificationBell() {
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const handleNotifCount = (event: Event) => {
      const detail = (event as CustomEvent<{ unreadCount?: number }>).detail;
      if (typeof detail?.unreadCount === "number") {
        setUnreadCount(detail.unreadCount);
      }
    };

    window.addEventListener("user-notifications-count", handleNotifCount);
    window.dispatchEvent(new CustomEvent("request-user-notifications-count"));

    return () => {
      window.removeEventListener("user-notifications-count", handleNotifCount);
    };
  }, []);

  const handleClick = () => {
    window.dispatchEvent(new CustomEvent("open-user-notifications"));
  };

  const label =
    unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications";

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            onClick={handleClick}
            aria-label={label}
            className="group relative inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-violet-500/30 bg-violet-500/10 text-violet-300 transition-all hover:border-violet-400/50 hover:bg-violet-500/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 cursor-pointer"
          >
            <Bell
              className={`size-4 transition-transform duration-200 group-hover:scale-105 ${
                unreadCount > 0 ? "text-violet-200" : ""
              }`}
            />
            {unreadCount > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex min-w-[17px] items-center justify-center rounded-full bg-linear-to-r from-pink-500 to-violet-500 px-1 py-0.5 text-[10px] font-bold leading-none text-white shadow-md shadow-pink-500/40 ring-2 ring-[#0b0a20]">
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
