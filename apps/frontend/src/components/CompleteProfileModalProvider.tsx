"use client";

import React, { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import CompleteProfileModal from "@/features/profile/components/CompleteProfileModal";
import type { UserProfile, Education } from "@/types";
import { fetchCurrentUserApi, updateUserProfileApi } from "@/services/userService";

function parseStoredUser(): UserProfile {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem("user") : null;
    if (!raw) return {};
    const u = JSON.parse(raw);

    const educationList: Education[] = Array.isArray(u.educationList)
      ? u.educationList
      : u.degree || u.field_of_study || u.institution
      ? [
          {
            degree: u.degree || "",
            field_of_study: u.field_of_study || "",
            institution: u.institution || "",
            start_year: u.start_year || "",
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
      start_year: u.start_year,
      end_year: u.end_year,
    };
  } catch {
    return {};
  }
}

export default function CompleteProfileModalProvider() {
  const [isOpen, setIsOpen] = useState(false);
  const [profile, setProfile] = useState<UserProfile>(() => parseStoredUser());

  const checkShouldOpen = useCallback(async () => {
    try {
      const shouldShowFlag = localStorage.getItem("show_complete_profile_modal");
      const current = parseStoredUser();
      setProfile(current);

      const userKey = current.id || current.email;

      // Only show if explicitly triggered on login and profile is not already completed
      if (shouldShowFlag === "true") {
        // Clear flag immediately so any page reload never triggers it
        localStorage.removeItem("show_complete_profile_modal");

        let liveUser: any = null;
        try {
          liveUser = await fetchCurrentUserApi();
        } catch {}

        const updatedProfile = parseStoredUser();
        setProfile(updatedProfile);

        const rawStored = localStorage.getItem("user");
        let storedRecord: Record<string, any> = {};
        if (rawStored) {
          try {
            storedRecord = JSON.parse(rawStored) || {};
          } catch {}
        }

        const isProfileCompleted = Boolean(
          liveUser?.profile_completed ?? storedRecord?.profile_completed
        );
        const liveRole = liveUser?.role || storedRecord?.role || updatedProfile.role;

        if (isProfileCompleted || liveRole === "admin") {
          return;
        }

        const liveUserKey = updatedProfile.id || updatedProfile.email || userKey;
        const alreadyShown = liveUserKey
          ? localStorage.getItem(`profile_modal_shown_${liveUserKey}`) === "true"
          : false;

        // Show once on login when profile is incomplete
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
        await fetchCurrentUserApi();
      } catch {}
      setProfile(parseStoredUser());
      setIsOpen(true);
    };

    const handleUserUpdated = () => {
      setProfile(parseStoredUser());
    };

    window.addEventListener("open-complete-profile-modal", handleOpen);
    window.addEventListener("user-profile-updated", handleUserUpdated);
    window.addEventListener("storage", handleUserUpdated);

    return () => {
      window.removeEventListener("open-complete-profile-modal", handleOpen);
      window.removeEventListener("user-profile-updated", handleUserUpdated);
      window.removeEventListener("storage", handleUserUpdated);
    };
  }, [checkShouldOpen]);

  const handleClose = () => {
    try {
      const current = parseStoredUser();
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
      const raw = localStorage.getItem("user");
      const prev = raw ? JSON.parse(raw) : {};

      const userKey = updated.id || prev.id || prev._id || updated.email || prev.email;
      if (userKey) {
        localStorage.setItem(`profile_modal_shown_${userKey}`, "true");
      }

      // Save into MongoDB via backend API
      const result = await updateUserProfileApi(updated);

      localStorage.removeItem("show_complete_profile_modal");
      setProfile(result ? parseStoredUser() : updated);
      toast.success("Profile saved successfully!");
    } catch (e) {
      console.error("Failed to save profile into database:", e);
      toast.warning("Saved locally. Could not sync profile to server.");
      // Fallback: update local storage if offline
      try {
        const raw = localStorage.getItem("user");
        const prev = raw ? JSON.parse(raw) : {};
        const merged = {
          ...prev,
          ...updated,
          fullName: updated.full_name || prev.fullName || prev.full_name,
          avatarUrl: updated.avatar_url || prev.avatarUrl || prev.avatar_url,
          professionalTitle: updated.professional_title || prev.professionalTitle || prev.professional_title,
          phoneNo: updated.phone_no || prev.phoneNo || prev.phone_no,
          portfolioUrl: updated.portfolio_url || prev.portfolioUrl || prev.portfolio_url,
          profile_completed: true,
        };
        localStorage.setItem("user", JSON.stringify(merged));
        window.dispatchEvent(new Event("user-profile-updated"));
        window.dispatchEvent(new Event("storage"));
      } catch {}
    }
  };

  return (
    <CompleteProfileModal
      isOpen={isOpen}
      onClose={handleClose}
      profile={profile}
      onSaveProfile={handleSaveProfile}
    />
  );
}
