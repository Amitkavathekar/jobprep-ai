"use client";

import React, { useState, useEffect, useMemo } from "react";
import { AdminUser } from "@/types";
import EmptyState from "./EmptyState";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export type KpiModalType = "total" | "active" | "unsubscribed" | "interviews";

export interface KpiDrilldownModalProps {
  type: KpiModalType;
  title: string;
  icon?: string;
  filterLabel: string;
  users: AdminUser[];
  pageSize?: number;
  onClose: () => void;
  onManageUser: (user: AdminUser) => void;
}

const getPlanTextColor = (plan?: string) => {
  const p = (plan || "").toLowerCase();
  if (p === "pro") return "#f472b6";
  if (p === "basic") return "#38bdf8";
  if (p === "plus") return "#818cf8";
  if (p === "elite") return "#c084fc";
  return "#94a3b8";
};

export default function KpiDrilldownModal({
  type,
  title,
  icon = "📋",
  filterLabel,
  users,
  pageSize = 5,
  onClose,
  onManageUser,
}: KpiDrilldownModalProps) {
  const [currentPage, setCurrentPage] = useState(1);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const totalPages = Math.max(1, Math.ceil(users.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedUsers = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return users.slice(start, start + pageSize);
  }, [users, safePage, pageSize]);

  const showMockColumn = type === "interviews";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="kpi-drilldown-modal-title"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(5, 5, 16, 0.8)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 9999,
        padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 1020,
          maxHeight: "88vh",
          display: "flex",
          flexDirection: "column",
          background: "linear-gradient(180deg, #100e24 0%, #0b0a1a 100%)",
          border: "1px solid rgba(236, 72, 153, 0.22)",
          borderRadius: 16,
          padding: "24px 28px",
          boxShadow: "0 24px 60px rgba(0, 0, 0, 0.65), 0 0 40px rgba(236, 72, 153, 0.08)",
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            marginBottom: 20,
            gap: 16,
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 18, lineHeight: 1 }}>{icon}</span>
              <h3
                id="kpi-drilldown-modal-title"
                style={{
                  margin: 0,
                  fontSize: 19,
                  fontWeight: 800,
                  color: "#ffffff",
                  letterSpacing: "-0.01em",
                }}
              >
                {title}
              </h3>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginTop: 8,
                fontSize: 12,
                color: "#94a3b8",
              }}
            >
              <span>Filtered by:</span>
              <span
                style={{
                  background: "rgba(236, 72, 153, 0.14)",
                  border: "1px solid rgba(236, 72, 153, 0.3)",
                  color: "#f472b6",
                  fontFamily: "JetBrains Mono, monospace",
                  fontSize: 11,
                  fontWeight: 600,
                  padding: "2px 9px",
                  borderRadius: 5,
                }}
              >
                {filterLabel}
              </span>
            </div>
          </div>

          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={onClose}
                  style={{
                    background: "rgba(255, 255, 255, 0.06)",
                    border: "1px solid rgba(255, 255, 255, 0.12)",
                    color: "#cbd5e1",
                    borderRadius: "50%",
                    width: 34,
                    height: 34,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    fontSize: 15,
                    flexShrink: 0,
                    transition: "all 0.15s ease",
                  }}
                >
                  ✕
                </button>
              }
            />
            <TooltipContent side="left" sideOffset={6}>
              Close
            </TooltipContent>
          </Tooltip>
        </div>

        {/* Table Body */}
        {users.length === 0 ? (
          <EmptyState
            icon="👥"
            title="No candidates found"
            description="No candidate records match the selected KPI criteria within this date range."
          />
        ) : (
          <>
            <div style={{ overflowX: "auto", overflowY: "auto", flex: 1 }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: 13,
                  textAlign: "left",
                }}
              >
                <thead>
                  <tr
                    style={{
                      borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                      color: "#64748b",
                      fontFamily: "JetBrains Mono, monospace",
                      fontSize: 11,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                    }}
                  >
                    <th style={{ padding: "10px 12px", fontWeight: 700 }}>CANDIDATE</th>
                    <th style={{ padding: "10px 12px", fontWeight: 700 }}>ACTIVE PLAN</th>
                    <th style={{ padding: "10px 12px", fontWeight: 700 }}>PLAN EXPIRY</th>
                    <th style={{ padding: "10px 12px", fontWeight: 700 }}>STATUS</th>
                    <th style={{ padding: "10px 12px", fontWeight: 700 }}>JOINED DATE</th>
                    <th style={{ padding: "10px 12px", fontWeight: 700 }}>TOTAL SPENT</th>
                    {showMockColumn && (
                      <th style={{ padding: "10px 12px", fontWeight: 700 }}>MOCKS</th>
                    )}
                    <th style={{ padding: "10px 12px", fontWeight: 700, textAlign: "right" }}>
                      ACTION
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedUsers.map((u) => {
                    const isActive = u.status === "Active";
                    const isSuspended = u.status === "Suspended";
                    const statusBg = isActive
                      ? "rgba(16, 185, 129, 0.12)"
                      : isSuspended
                      ? "rgba(239, 68, 68, 0.12)"
                      : "rgba(234, 179, 8, 0.12)";
                    const statusColor = isActive
                      ? "#10b981"
                      : isSuspended
                      ? "#f87171"
                      : "#fbbf24";
                    const statusBorder = isActive
                      ? "rgba(16, 185, 129, 0.3)"
                      : isSuspended
                      ? "rgba(239, 68, 68, 0.3)"
                      : "rgba(234, 179, 8, 0.3)";

                    return (
                      <tr
                        key={u.id}
                        style={{
                          borderBottom: "1px solid rgba(255, 255, 255, 0.05)",
                        }}
                      >
                        <td style={{ padding: "14px 12px" }}>
                          <div style={{ fontWeight: 700, color: "#ffffff", fontSize: 13.5 }}>
                            {u.name}
                          </div>
                          <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                            {u.email}
                          </div>
                        </td>

                        <td style={{ padding: "14px 12px" }}>
                          <span
                            style={{
                              color: getPlanTextColor(u.plan),
                              fontWeight: 700,
                              fontSize: 13,
                            }}
                          >
                            {u.plan || "None"}
                          </span>
                        </td>

                        <td
                          style={{
                            padding: "14px 12px",
                            color: u.planExpiry ? "#f59e0b" : "#64748b",
                            fontFamily: "JetBrains Mono, monospace",
                            fontSize: 12,
                          }}
                        >
                          {u.planExpiry || "N/A"}
                        </td>

                        <td style={{ padding: "14px 12px" }}>
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                              padding: "3px 10px",
                              borderRadius: 6,
                              fontSize: 11,
                              fontWeight: 700,
                              background: statusBg,
                              color: statusColor,
                              border: `1px solid ${statusBorder}`,
                            }}
                          >
                            <span>●</span>
                            <span>{u.status}</span>
                          </span>
                        </td>

                        <td
                          style={{
                            padding: "14px 12px",
                            color: "#cbd5e1",
                            fontFamily: "JetBrains Mono, monospace",
                            fontSize: 12,
                          }}
                        >
                          {u.joined}
                        </td>

                        <td
                          style={{
                            padding: "14px 12px",
                            color: "#ffffff",
                            fontWeight: 700,
                            fontSize: 13,
                          }}
                        >
                          {u.spent}
                        </td>

                        {showMockColumn && (
                          <td
                            style={{
                              padding: "14px 12px",
                              color: "#ff8a00",
                              fontWeight: 700,
                              fontSize: 13,
                            }}
                          >
                            {u.mockCount || 0}
                          </td>
                        )}

                        <td style={{ padding: "14px 12px", textAlign: "right" }}>
                          <button
                            type="button"
                            onClick={() => onManageUser(u)}
                            style={{
                              background: "rgba(236, 72, 153, 0.12)",
                              border: "1px solid rgba(236, 72, 153, 0.35)",
                              color: "#f472b6",
                              padding: "5px 15px",
                              borderRadius: 6,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: "pointer",
                              transition: "all 0.15s ease",
                            }}
                          >
                            Manage
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginTop: 18,
                paddingTop: 14,
                borderTop: "1px solid rgba(255, 255, 255, 0.06)",
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <span style={{ fontSize: 12, color: "#64748b" }}>
                Showing Page {safePage} of {totalPages} ({users.length} total candidates)
              </span>

              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  style={{
                    padding: "6px 16px",
                    fontSize: 12,
                    fontWeight: 600,
                    background: "rgba(255, 255, 255, 0.03)",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                    borderRadius: 6,
                    color: safePage <= 1 ? "#475569" : "#ffffff",
                    cursor: safePage <= 1 ? "not-allowed" : "pointer",
                    opacity: safePage <= 1 ? 0.5 : 1,
                  }}
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  style={{
                    padding: "6px 16px",
                    fontSize: 12,
                    fontWeight: 600,
                    background: "rgba(255, 255, 255, 0.08)",
                    border: "1px solid rgba(255, 255, 255, 0.15)",
                    borderRadius: 6,
                    color: safePage >= totalPages ? "#64748b" : "#ffffff",
                    cursor: safePage >= totalPages ? "not-allowed" : "pointer",
                    opacity: safePage >= totalPages ? 0.5 : 1,
                  }}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
