"use client";

import React, { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import type { UserProfile, Education } from "@/types";

const CompleteProfileModal = dynamic(
  () => import("@/features/profile/components/CompleteProfileModal"),
  { ssr: false }
);
import {
  fetchCurrentUserApi,
  getCachedUser,
  updateUserProfileApi,
} from "@/services/userService";

function toUserProfile(u: Record<string, any> | null | undefined): UserProfile {
  if (!u) return {};

  const educationList: Education[] = Array.isArray(u.educationList)
    ? u.educationList
    : u.degree || u.field_of_study || u.institution
    ? [
        {
          degree: u.degree || "",
          field_of_study: u.field_of_study || "",
          institution: u.institution || "",
          start_month: u.start_month || "",
          start_year: u.start_year || "",
          end_month: u.end_month || "",
          end_year: u.end_year || "",
        },
      ]
    : [];

  return {
    id: u.id || u._id,
    full_name: u.fullName || u.full_name || "",
    email: u.email || "",
    role: u.role || "user",
    avatar_url: u.avatarUrl || u.avatar_url || "",
    professional_title: u.professionalTitle || u.professional_title || "",
    phone_no: u.phoneNo || u.phone_no || "",
    location: u.location || "",
    portfolio_url: u.portfolioUrl || u.portfolio_url || "",
    github: u.github || "",
    linkedin: u.linkedin || "",
    bio: u.bio || "",
    educationList,
    degree: u.degree || "",
    field_of_study: u.field_of_study || "",
    institution: u.institution || "",
    start_month: u.start_month,
    start_year: u.start_year,
    end_month: u.end_month,
    end_year: u.end_year,
  };
}

function getLiveProfileSnapshot(): UserProfile {
  const cached = getCachedUser() as Record<string, any> | null;
  if (cached) return toUserProfile(cached);
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem("user") : null;
    if (raw) return toUserProfile(JSON.parse(raw));
  } catch {}
  return {};
}

export default function CompleteProfileModalProvider() {
  const [isOpen, setIsOpen] = useState(false);
  const [profile, setProfile] = useState<UserProfile>(() => getLiveProfileSnapshot());

  const checkShouldOpen = useCallback(async () => {
    try {
      const shouldShowFlag = localStorage.getItem("show_complete_profile_modal");
      const current = getLiveProfileSnapshot();
      setProfile(current);

      const userKey = current.id || current.email;

      // Only show if explicitly triggered on login and profile is not already completed
      if (shouldShowFlag === "true") {
        localStorage.removeItem("show_complete_profile_modal");

        let liveUser: any = null;
        try {
          liveUser = await fetchCurrentUserApi();
        } catch {}

        const updatedProfile = liveUser ? toUserProfile(liveUser) : getLiveProfileSnapshot();
        setProfile(updatedProfile);

        const isProfileCompleted = Boolean(liveUser?.profile_completed);
        const liveRole = liveUser?.role || updatedProfile.role;

        if (isProfileCompleted || liveRole === "admin") {
          return;
        }

        const liveUserKey = updatedProfile.id || updatedProfile.email || userKey;
        const alreadyShown = liveUserKey
          ? localStorage.getItem(`profile_modal_shown_${liveUserKey}`) === "true"
          : false;

        if (!alreadyShown) {
          if (liveUserKey) {
            localStorage.setItem(`profile_modal_shown_${liveUserKey}`, "true");
          }
          setIsOpen(true);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    checkShouldOpen();

    const handleOpen = async () => {
      try {
        const live = await fetchCurrentUserApi();
        if (live) {
          setProfile(toUserProfile(live as Record<string, any>));
        } else {
          setProfile(getLiveProfileSnapshot());
        }
      } catch {
        setProfile(getLiveProfileSnapshot());
      }
      setIsOpen(true);
    };

    const handleUserUpdated = () => {
      setProfile(getLiveProfileSnapshot());
    };

    window.addEventListener("open-complete-profile-modal", handleOpen);
    window.addEventListener("user-profile-updated", handleUserUpdated);

    return () => {
      window.removeEventListener("open-complete-profile-modal", handleOpen);
      window.removeEventListener("user-profile-updated", handleUserUpdated);
    };
  }, [checkShouldOpen]);

  const handleClose = () => {
    try {
      const current = getLiveProfileSnapshot();
      const userKey = current.id || current.email;
      if (userKey) {
        localStorage.setItem(`profile_modal_shown_${userKey}`, "true");
      }
      localStorage.removeItem("show_complete_profile_modal");
    } catch {}
    setIsOpen(false);
  };

  const handleSaveProfile = async (updated: UserProfile) => {
    try {
      const userKey = updated.id || profile.id || updated.email || profile.email;
      if (userKey) {
        localStorage.setItem(`profile_modal_shown_${userKey}`, "true");
      }

      // Persist directly to MongoDB via backend API (never store profile in localStorage)
      const result = await updateUserProfileApi(updated);

      localStorage.removeItem("show_complete_profile_modal");
      setProfile(result ? toUserProfile(result) : updated);
      toast.success("Profile saved successfully!");
    } catch (e: any) {
      console.error("Failed to save profile into database:", e);
      const msg =
        e?.response?.data?.message ||
        "Could not save your profile to the database. Please try again.";
      toast.error(msg);
      throw e;
    }
  };

  if (!isOpen) return null;

  return (
    <CompleteProfileModal
      isOpen={isOpen}
      onClose={handleClose}
      profile={profile}
      onSaveProfile={handleSaveProfile}
    />
  );
}
