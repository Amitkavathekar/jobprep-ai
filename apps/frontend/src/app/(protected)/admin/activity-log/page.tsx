"use client";

import React, { useState, useEffect } from "react";
import ActivityLogScreen from "@/components/admin/ActivityLogScreen";
import { ActivityLogItem } from "@/types";
import { fetchActivityLogsApi, getStoredActivityLogs } from "@/services/activityLogService";
import { SquareSpin } from "@/components/ui/loader";

export default function AdminActivityLogPage() {
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshLogs = async () => {
    try {
      const data = await fetchActivityLogsApi();
      setLogs(data);
    } catch {
      setLogs(getStoredActivityLogs());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshLogs();

    // Listen to real-time events triggered from anywhere in the admin dashboard
    const handleActivityLogged = () => {
      refreshLogs();
    };

    window.addEventListener("admin_activity_logged", handleActivityLogged);
    window.addEventListener("storage", handleActivityLogged);

    return () => {
      window.removeEventListener("admin_activity_logged", handleActivityLogged);
      window.removeEventListener("storage", handleActivityLogged);
    };
  }, []);

  return (
    <div className="mx-auto min-h-full w-full max-w-7xl bg-[#0a0a1a] p-4 text-[#f8fafc] sm:p-6 lg:p-8 2xl:max-w-screen-2xl">
      {loading ? (
        <SquareSpin size="md" text="Loading activity logs..." minHeight={260} />
      ) : (
        <ActivityLogScreen logs={logs} />
      )}
    </div>
  );
}
