"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

interface ProfileAvatarPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  avatarUrl?: string;
  name?: string;
}

function getInitials(name?: string): string {
  if (!name) return "U";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return (parts[0] || "U").slice(0, 2).toUpperCase();
}

export function ProfileAvatarPreviewModal({
  isOpen,
  onClose,
  avatarUrl,
  name,
}: ProfileAvatarPreviewModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const displayName = name?.trim() || "Profile Photo";

  return (
    <div
      className="fade-in fixed inset-0 z-[10060] flex flex-col items-center justify-center bg-black/85 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`${displayName} profile picture preview`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="relative flex w-full max-w-[440px] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0d0d2b] shadow-[0_24px_80px_rgba(0,0,0,0.9)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <span className="truncate text-sm font-semibold text-white">
            {displayName}
          </span>
          <button
            type="button"
            aria-label="Close profile picture preview"
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center justify-center bg-black/40 p-6">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl}
              alt={displayName}
              className="aspect-square w-full max-w-[360px] rounded-xl object-cover shadow-2xl"
            />
          ) : (
            <div className="flex aspect-square w-full max-w-[300px] items-center justify-center rounded-full bg-linear-to-br from-violet-600 to-cyan-500 text-6xl font-extrabold text-white shadow-2xl">
              {getInitials(name)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ProfileAvatarPreviewModal;
