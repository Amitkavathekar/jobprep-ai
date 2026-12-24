"use client";

import { useState, useEffect, useContext, useMemo } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";
import type { UserProfile, Education } from "@/types";
import { SidebarContext } from "@/components/ui/sidebar";
import { ProfileAvatarPreviewModal } from "./ProfileAvatarPreviewModal";

export interface CompleteProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: UserProfile;
  onSaveProfile: (updatedProfile: UserProfile) => Promise<void> | void;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const MONTH_OPTIONS = [
  { value: 1, label: "January" },
  { value: 2, label: "February" },
  { value: 3, label: "March" },
  { value: 4, label: "April" },
  { value: 5, label: "May" },
  { value: 6, label: "June" },
  { value: 7, label: "July" },
  { value: 8, label: "August" },
  { value: 9, label: "September" },
  { value: 10, label: "October" },
  { value: 11, label: "November" },
  { value: 12, label: "December" },
] as const;

function buildEmptyEducation(profile: UserProfile): Education[] {
  if (Array.isArray(profile.educationList) && profile.educationList.length > 0) {
    return profile.educationList.map((edu) => ({
      degree: edu.degree || "",
      field_of_study: edu.field_of_study || "",
      institution: edu.institution || "",
      start_month: edu.start_month ?? "",
      start_year: edu.start_year ?? "",
      end_month: edu.end_month ?? "",
      end_year: edu.end_year ?? "",
    }));
  }
  return [
    {
      degree: profile.degree || "",
      field_of_study: profile.field_of_study || "",
      institution: profile.institution || "",
      start_month: profile.start_month ?? "",
      start_year: profile.start_year ?? "",
      end_month: profile.end_month ?? "",
      end_year: profile.end_year ?? "",
    },
  ];
}

export function CompleteProfileModal({
  isOpen,
  onClose,
  profile,
  onSaveProfile,
}: CompleteProfileModalProps) {
  const sidebarContext = useContext(SidebarContext);
  const isMobile = sidebarContext?.isMobile ?? false;
  const sidebarState = sidebarContext?.state ?? "expanded";

  const [formData, setFormData] = useState<UserProfile>({ ...profile });
  const [isSaving, setIsSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [isAvatarPreviewOpen, setIsAvatarPreviewOpen] = useState(false);

  const [educationList, setEducationList] = useState<Education[]>(() =>
    buildEmptyEducation(profile)
  );

  useEffect(() => {
    if (isOpen) {
      setFormData({ ...profile });
      setEducationList(buildEmptyEducation(profile));
      setShowSuccess(false);
      setTouched({});
      setSubmitAttempted(false);
      setAvatarError(null);
    }
  }, [isOpen, profile]);

  const addEducation = () => {
    setEducationList((prev) => [
      ...prev,
      {
        degree: "",
        field_of_study: "",
        institution: "",
        start_month: "" as any,
        start_year: "" as any,
        end_month: "" as any,
        end_year: "" as any,
      },
    ]);
  };

  const removeEducation = (index: number) => {
    setEducationList((prev) => prev.filter((_, i) => i !== index));
  };

  const handleEducationChange = (
    index: number,
    field: keyof Education,
    value: string | number
  ) => {
    setEducationList((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const stepEducationYear = (
    index: number,
    field: "start_year" | "end_year",
    delta: 1 | -1
  ) => {
    const currentYear = new Date().getFullYear();
    const minYear = 1950;
    const maxYear = field === "start_year" ? currentYear + 5 : currentYear + 10;
    const edu = educationList[index];
    const parsed = Number(edu?.[field]);

    let nextYear: number;
    if (edu?.[field] !== "" && Number.isFinite(parsed) && parsed >= minYear) {
      nextYear = Math.min(maxYear, Math.max(minYear, parsed + delta));
    } else if (field === "end_year" && edu?.start_year !== "" && Number.isFinite(Number(edu?.start_year))) {
      const baseStart = Number(edu.start_year);
      nextYear = Math.min(maxYear, Math.max(minYear, baseStart + (delta > 0 ? 4 : 0)));
    } else {
      nextYear = field === "start_year" ? Math.min(maxYear, currentYear - 4) : currentYear;
    }

    handleEducationChange(index, field, nextYear);
    if (index === 0) handleChange(field, nextYear);
    markTouched(`edu_${index}_${field}`);
  };

  const handleChange = (
    key: keyof UserProfile,
    value: string | boolean | number
  ) => {
    setFormData((prev) => ({
      ...prev,
      [key]: value,
      updated_at: new Date().toISOString(),
    }));
  };

  const markTouched = (fieldKey: string) => {
    setTouched((prev) => (prev[fieldKey] ? prev : { ...prev, [fieldKey]: true }));
  };

  const validation = useMemo(() => {
    const errors: Record<string, string> = {};
    const currentYear = new Date().getFullYear();

    const fullName = (formData.full_name || "").trim();
    if (!fullName) {
      errors.full_name = "Full name is required.";
    } else if (fullName.length < 2 || fullName.length > 50) {
      errors.full_name = "Full name must be between 2 and 50 characters.";
    } else if (!/^[A-Za-z]+(?:\s+[A-Za-z]+)*$/.test(fullName)) {
      errors.full_name = "Full name can only contain letters and spaces.";
    }

    const title = (formData.professional_title || "").trim();
    if (!title) {
      errors.professional_title = "Professional title is required.";
    } else if (title.length < 2) {
      errors.professional_title = "Professional title must be at least 2 characters.";
    }

    const phone = (formData.phone_no || "").trim();
    const phoneDigits = phone.replace(/\D/g, "");
    if (!phone) {
      errors.phone_no = "Phone number is required.";
    } else if (
      !/^\+?[\d\s\-()]+$/.test(phone) ||
      phoneDigits.length < 10 ||
      phoneDigits.length > 15
    ) {
      errors.phone_no = "Enter a valid phone number (10 to 15 digits).";
    }

    const location = (formData.location || "").trim();
    if (!location) {
      errors.location = "Location is required.";
    } else if (location.length < 2) {
      errors.location = "Location must be at least 2 characters.";
    }

    if (formData.portfolio_url?.trim() && !isValidHttpUrl(formData.portfolio_url)) {
      errors.portfolio_url = "Enter a valid URL starting with http:// or https://";
    }
    if (formData.github?.trim() && !isValidHttpUrl(formData.github)) {
      errors.github = "Enter a valid GitHub URL starting with http:// or https://";
    }
    if (formData.linkedin?.trim() && !isValidHttpUrl(formData.linkedin)) {
      errors.linkedin = "Enter a valid LinkedIn URL starting with http:// or https://";
    }

    const bio = (formData.bio || "").trim();
    if (!bio) {
      errors.bio = "Bio / Candidate summary is required.";
    } else if (bio.length < 10) {
      errors.bio = "Bio must be at least 10 characters.";
    }

    if (educationList.length === 0) {
      errors.educationList = "At least one education entry is required.";
    } else {
      educationList.forEach((edu, idx) => {
        if (!(edu.degree || "").trim()) {
          errors[`edu_${idx}_degree`] = "Degree name is required.";
        }
        if (!(edu.field_of_study || "").trim()) {
          errors[`edu_${idx}_field_of_study`] = "Field of study is required.";
        }
        if (!(edu.institution || "").trim()) {
          errors[`edu_${idx}_institution`] = "Institution name is required.";
        }
        const sYear = Number(edu.start_year);
        const eYear = Number(edu.end_year);
        const sMonth = Number(edu.start_month) || 1;
        const eMonth = Number(edu.end_month) || 12;
        if (!edu.start_year || !Number.isInteger(sYear) || sYear < 1950 || sYear > currentYear + 5) {
          errors[`edu_${idx}_start_year`] = `Enter a valid year (1950-${currentYear + 5}).`;
        }
        if (!edu.end_year || !Number.isInteger(eYear) || eYear < 1950 || eYear > currentYear + 10) {
          errors[`edu_${idx}_end_year`] = `Enter a valid year (1950-${currentYear + 10}).`;
        } else if (
          edu.start_year &&
          Number.isInteger(sYear) &&
          (eYear < sYear || (eYear === sYear && eMonth < sMonth))
        ) {
          errors[`edu_${idx}_end_year`] = "End date must be on or after start date.";
        }
      });
    }

    return {
      errors,
      isValid: Object.keys(errors).length === 0,
    };
  }, [formData, educationList]);

  const showFieldError = (key: string) =>
    (submitAttempted || touched[key]) ? validation.errors[key] : undefined;

  const handleAvatarUpload = (file?: File) => {
    if (!file) return;
    setAvatarError(null);

    if (!file.type.startsWith("image/")) {
      const msg = "Please upload a valid image file (JPG, PNG, or WEBP).";
      setAvatarError(msg);
      toast.error(msg);
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      const msg = "Profile picture must be smaller than 2 MB.";
      setAvatarError(msg);
      toast.error(msg);
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      const msg = "Could not read the selected image file.";
      setAvatarError(msg);
      toast.error(msg);
    };
    reader.onload = () => {
      if (typeof reader.result === "string") {
        handleChange("avatar_url", reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitAttempted(true);

    if (!validation.isValid) {
      toast.warning("Please fill in all required fields with valid details.");
      return;
    }

    setIsSaving(true);

    const firstEdu = educationList[0];
    const finalData: UserProfile = {
      ...formData,
      full_name: (formData.full_name || "").trim(),
      professional_title: (formData.professional_title || "").trim(),
      phone_no: (formData.phone_no || "").trim(),
      location: (formData.location || "").trim(),
      portfolio_url: (formData.portfolio_url || "").trim(),
      github: (formData.github || "").trim(),
      linkedin: (formData.linkedin || "").trim(),
      bio: (formData.bio || "").trim(),
      educationList,
      degree: firstEdu?.degree || "",
      field_of_study: firstEdu?.field_of_study || "",
      institution: firstEdu?.institution || "",
      start_month:
        firstEdu?.start_month !== "" && Number.isFinite(Number(firstEdu?.start_month))
          ? Number(firstEdu?.start_month)
          : undefined,
      start_year:
        firstEdu?.start_year !== "" && Number.isFinite(Number(firstEdu?.start_year))
          ? Number(firstEdu.start_year)
          : undefined,
      end_month:
        firstEdu?.end_month !== "" && Number.isFinite(Number(firstEdu?.end_month))
          ? Number(firstEdu?.end_month)
          : undefined,
      end_year:
        firstEdu?.end_year !== "" && Number.isFinite(Number(firstEdu?.end_year))
          ? Number(firstEdu.end_year)
          : undefined,
      updated_at: new Date().toISOString(),
    };

    try {
      await Promise.resolve(onSaveProfile(finalData));
      setIsSaving(false);
      setShowSuccess(true);
      setTimeout(() => {
        setShowSuccess(false);
        onClose();
      }, 900);
    } catch (err) {
      setIsSaving(false);
      console.error("Failed to save profile:", err);
    }
  };

  const getInitials = (name?: string) => {
    if (!name) return "U";
    const parts = name.trim().split(" ");
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  if (!isOpen) return null;

  // Compute horizontal offset so the sidebar remains completely visible and uncovered on desktop
  const leftOffset = !isMobile
    ? sidebarState === "collapsed"
      ? "var(--sidebar-width-icon, 3rem)"
      : "var(--sidebar-width, 16rem)"
    : 0;

  return (
    <div
      className="fade-in fixed inset-y-0 right-0 z-40 flex items-center justify-center p-3 sm:p-5 transition-[left] duration-200"
      style={{
        left: leftOffset,
        background: "rgba(7, 7, 26, 0.78)",
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        boxSizing: "border-box",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="glass custom-scrollbar relative w-full max-w-[860px] max-h-[92vh] overflow-y-auto rounded-3xl border border-violet-500/40 bg-[#0d0d2b] p-4 text-white box-border sm:p-8"
        style={{
          boxShadow:
            "0 24px 70px rgba(0, 0, 0, 0.85), 0 0 45px rgba(124, 58, 237, 0.35)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Bar */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            marginBottom: 24,
            borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
            paddingBottom: 16,
          }}
        >
          <div>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "4px 14px",
                borderRadius: 20,
                background: "rgba(124, 58, 237, 0.15)",
                border: "1px solid rgba(124, 58, 237, 0.3)",
                fontSize: 11,
                fontWeight: 700,
                color: "#a78bfa",
                marginBottom: 8,
                textTransform: "uppercase",
                letterSpacing: "0.05em",
              }}
            >
              <span>⚡ CANDIDATE ACCOUNT PROFILE</span>
            </div>
            <h2
              style={{
                fontSize: 26,
                fontWeight: 800,
                color: "white",
                margin: 0,
                letterSpacing: "-0.02em",
              }}
            >
              Complete Your Profile
            </h2>
        
          </div>
          <button
            type="button"
            aria-label="Close / Skip"
            onClick={onClose}
            style={{
              width: 36,
              height: 36,
              borderRadius: "50%",
              background: "rgba(255, 255, 255, 0.08)",
              border: "1px solid rgba(255, 255, 255, 0.12)",
              color: "rgba(148, 163, 184, 0.8)",
              fontSize: 16,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "all 0.2s",
            }}
          >
            ✕
          </button>
        </div>

        {/* Form Body */}
        <form
          noValidate
          onSubmit={handleSubmit}
          style={{ display: "flex", flexDirection: "column", gap: 24 }}
        >
          {/* Avatar upload section (upload picture only) */}
          <div
            className="flex flex-col items-start gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 sm:flex-row sm:items-center sm:gap-5 sm:px-5 sm:py-4"
          >
            <button
              type="button"
              onClick={() => setIsAvatarPreviewOpen(true)}
              aria-label="Preview profile picture"
              title="Click to view profile picture"
              className="group relative flex size-[72px] shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-white/15 text-2xl font-extrabold text-white transition hover:scale-105 hover:border-violet-400/70"
              style={{
                background: formData.avatar_url
                  ? `url(${formData.avatar_url}) center/cover`
                  : "linear-gradient(135deg, #7c3aed, #06b6d4)",
                boxShadow: "0 0 24px rgba(124, 58, 237, 0.45)",
              }}
            >
              {!formData.avatar_url && getInitials(formData.full_name)}
            </button>
            <div className="w-full min-w-0 flex-1">
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: "white",
                  marginBottom: 4,
                }}
              >
                Profile Picture Upload
              </div>
              <p className="mb-3 text-xs text-slate-400">
                Upload a profile picture (JPG, PNG, or WEBP, up to 2 MB).
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <label
                  className="btn-ghost inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] px-4 py-2 text-xs sm:min-h-0"
                >
                  <span>📷 Upload Profile Picture</span>
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      handleAvatarUpload(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                {formData.avatar_url && (
                  <button
                    type="button"
                    onClick={() => {
                      handleChange("avatar_url", "");
                      setAvatarError(null);
                    }}
                    className="rounded-[10px] border border-white/10 px-3 py-2 text-xs text-slate-300 transition hover:bg-white/[0.06]"
                  >
                    Remove Picture
                  </button>
                )}
              </div>
              {avatarError && (
                <p className="mt-2 text-xs text-rose-400">{avatarError}</p>
              )}
            </div>
          </div>

          {/* Full Name */}
          <div>
            <label
              style={{
                fontSize: 13,
                color: "rgba(148, 163, 184, 0.9)",
                display: "block",
                marginBottom: 6,
                fontWeight: 600,
              }}
            >
              Full Name *
            </label>
            <input
              className="glass-input"
              style={{
                background: "rgba(255, 255, 255, 0.04)",
                color: "rgba(255, 255, 255, 0.9)",
                borderColor: showFieldError("full_name")
                  ? "rgba(248, 113, 113, 0.65)"
                  : "rgba(255, 255, 255, 0.1)",
              }}
              value={formData.full_name || ""}
              onChange={(e) => {
                const sanitized = e.target.value.replace(/[^A-Za-z\s]/g, "");
                handleChange("full_name", sanitized);
                markTouched("full_name");
              }}
              onBlur={() => markTouched("full_name")}
              placeholder="e.g. Arjun Kumar"
              required
            />
            {showFieldError("full_name") && (
              <p className="mt-1 text-xs text-rose-400">{showFieldError("full_name")}</p>
            )}
          </div>

          {/* Section: Professional Details & Contact Links */}
          <div>
            <div
              style={{
                fontSize: 14,
                fontWeight: 700,
                color: "#06b6d4",
                marginBottom: 14,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span>💼</span> Professional Details &amp; Contact Info
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {/* Professional Title & Phone Number */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label
                    style={{
                      fontSize: 13,
                      color: "rgba(148, 163, 184, 0.9)",
                      display: "block",
                      marginBottom: 6,
                      fontWeight: 600,
                    }}
                  >
                    Professional Title *
                  </label>
                  <input
                    className="glass-input"
                    value={formData.professional_title || ""}
                    onChange={(e) => {
                      handleChange("professional_title", e.target.value);
                      markTouched("professional_title");
                    }}
                    onBlur={() => markTouched("professional_title")}
                    placeholder="e.g. Senior Frontend Engineer"
                    required
                  />
                  {showFieldError("professional_title") && (
                    <p className="mt-1 text-xs text-rose-400">
                      {showFieldError("professional_title")}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    style={{
                      fontSize: 13,
                      color: "rgba(148, 163, 184, 0.9)",
                      display: "block",
                      marginBottom: 6,
                      fontWeight: 600,
                    }}
                  >
                    Phone Number *
                  </label>
                  <input
                    className="glass-input"
                    value={formData.phone_no || ""}
                    onChange={(e) => {
                      handleChange("phone_no", e.target.value);
                      markTouched("phone_no");
                    }}
                    onBlur={() => markTouched("phone_no")}
                    placeholder="e.g. +91 98765 43210"
                    required
                  />
                  {showFieldError("phone_no") && (
                    <p className="mt-1 text-xs text-rose-400">
                      {showFieldError("phone_no")}
                    </p>
                  )}
                </div>
              </div>

              {/* Location */}
              <div>
                <label
                  style={{
                    fontSize: 13,
                    color: "rgba(148, 163, 184, 0.9)",
                    display: "block",
                    marginBottom: 6,
                    fontWeight: 600,
                  }}
                >
                  Location *
                </label>
                <input
                  className="glass-input"
                  value={formData.location || ""}
                  onChange={(e) => {
                    handleChange("location", e.target.value);
                    markTouched("location");
                  }}
                  onBlur={() => markTouched("location")}
                  placeholder="e.g. Mumbai, India"
                  required
                />
                {showFieldError("location") && (
                  <p className="mt-1 text-xs text-rose-400">
                    {showFieldError("location")}
                  </p>
                )}
              </div>

              {/* Portfolio URL, GitHub & LinkedIn Links */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label
                    style={{
                      fontSize: 13,
                      color: "rgba(148, 163, 184, 0.9)",
                      display: "block",
                      marginBottom: 6,
                      fontWeight: 600,
                    }}
                  >
                    Portfolio URL
                  </label>
                  <input
                    className="glass-input"
                    value={formData.portfolio_url || ""}
                    onChange={(e) => {
                      handleChange("portfolio_url", e.target.value);
                      markTouched("portfolio_url");
                    }}
                    onBlur={() => markTouched("portfolio_url")}
                    placeholder="https://arjun-kumar.dev"
                  />
                  {showFieldError("portfolio_url") && (
                    <p className="mt-1 text-xs text-rose-400">
                      {showFieldError("portfolio_url")}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    style={{
                      fontSize: 13,
                      color: "rgba(148, 163, 184, 0.9)",
                      display: "block",
                      marginBottom: 6,
                      fontWeight: 600,
                    }}
                  >
                    GitHub Profile
                  </label>
                  <input
                    className="glass-input"
                    value={formData.github || ""}
                    onChange={(e) => {
                      handleChange("github", e.target.value);
                      markTouched("github");
                    }}
                    onBlur={() => markTouched("github")}
                    placeholder="https://github.com/username"
                  />
                  {showFieldError("github") && (
                    <p className="mt-1 text-xs text-rose-400">
                      {showFieldError("github")}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    style={{
                      fontSize: 13,
                      color: "rgba(148, 163, 184, 0.9)",
                      display: "block",
                      marginBottom: 6,
                      fontWeight: 600,
                    }}
                  >
                    LinkedIn Profile
                  </label>
                  <input
                    className="glass-input"
                    value={formData.linkedin || ""}
                    onChange={(e) => {
                      handleChange("linkedin", e.target.value);
                      markTouched("linkedin");
                    }}
                    onBlur={() => markTouched("linkedin")}
                    placeholder="https://linkedin.com/in/username"
                  />
                  {showFieldError("linkedin") && (
                    <p className="mt-1 text-xs text-rose-400">
                      {showFieldError("linkedin")}
                    </p>
                  )}
                </div>
              </div>

              {/* Bio / Candidate Summary */}
              <div>
                <label
                  style={{
                    fontSize: 13,
                    color: "rgba(148, 163, 184, 0.9)",
                    display: "block",
                    marginBottom: 6,
                    fontWeight: 600,
                  }}
                >
                  Bio / Candidate Summary *
                </label>
                <textarea
                  className="glass-textarea min-h-[100px]"
                  rows={4}
                  style={{
                    background: "rgba(255, 255, 255, 0.04)",
                    color: "rgba(255, 255, 255, 0.9)",
                    border: showFieldError("bio")
                      ? "1px solid rgba(248, 113, 113, 0.65)"
                      : "1px solid rgba(255, 255, 255, 0.12)",
                  }}
                  value={formData.bio || ""}
                  onChange={(e) => {
                    handleChange("bio", e.target.value);
                    markTouched("bio");
                  }}
                  onBlur={() => markTouched("bio")}
                  placeholder="5+ years building scalable web applications. Passionate about DX and design systems."
                  required
                />
                {showFieldError("bio") && (
                  <p className="mt-1 text-xs text-rose-400">
                    {showFieldError("bio")}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Section: Education Degree (from education_degree table) */}
          <div
            style={{
              background: "rgba(124, 58, 237, 0.05)",
              border: "1px solid rgba(124, 58, 237, 0.28)",
              borderRadius: 16,
              padding: "18px 20px",
            }}
          >
            <div
              className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-[#a78bfa]"
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span>🎓</span> Education &amp; Degree Qualification
                (education_degree)
              </div>
              <button
                type="button"
                className="btn-ghost"
                onClick={addEducation}
                style={{
                  fontSize: 12,
                  padding: "5px 12px",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  borderColor: "rgba(167, 139, 250, 0.4)",
                  color: "#a78bfa",
                }}
              >
                <span>➕</span> Add Education Degree
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {educationList.map((edu, index) => (
                <div
                  key={index}
                  style={{
                    background: "rgba(255, 255, 255, 0.03)",
                    border: "1px solid rgba(255, 255, 255, 0.12)",
                    borderRadius: 12,
                    padding: 16,
                    position: "relative",
                  }}
                >
                  {educationList.length > 1 && (
                    <div className="mb-3 flex items-center justify-between border-b border-white/[0.06] pb-2">
                      <span className="text-xs font-semibold text-violet-300">
                        Education #{index + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeEducation(index)}
                        style={{
                          background: "rgba(239, 68, 68, 0.15)",
                          border: "1px solid rgba(239, 68, 68, 0.3)",
                          color: "#ef4444",
                          borderRadius: 6,
                          fontSize: 11,
                          padding: "3px 8px",
                          cursor: "pointer",
                        }}
                      >
                        ✕ Remove
                      </button>
                    </div>
                  )}
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 14,
                    }}
                  >
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      <div>
                        <label
                          style={{
                            fontSize: 12,
                            color: "rgba(148, 163, 184, 0.9)",
                            display: "block",
                            marginBottom: 4,
                            fontWeight: 600,
                          }}
                        >
                          Degree Name *{" "}
                          {educationList.length > 1 ? `#${index + 1}` : ""}
                        </label>
                        <input
                          className="glass-input"
                          value={edu.degree || ""}
                          onChange={(e) => {
                            handleEducationChange(
                              index,
                              "degree",
                              e.target.value
                            );
                            if (index === 0)
                              handleChange("degree", e.target.value);
                            markTouched(`edu_${index}_degree`);
                          }}
                          onBlur={() => markTouched(`edu_${index}_degree`)}
                          placeholder="e.g. Bachelor of Technology (B.Tech)"
                          required
                        />
                        {showFieldError(`edu_${index}_degree`) && (
                          <p className="mt-1 text-xs text-rose-400">
                            {showFieldError(`edu_${index}_degree`)}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          style={{
                            fontSize: 12,
                            color: "rgba(148, 163, 184, 0.9)",
                            display: "block",
                            marginBottom: 4,
                            fontWeight: 600,
                          }}
                        >
                          Field of Study *
                        </label>
                        <input
                          className="glass-input"
                          value={edu.field_of_study || ""}
                          onChange={(e) => {
                            handleEducationChange(
                              index,
                              "field_of_study",
                              e.target.value
                            );
                            if (index === 0)
                              handleChange("field_of_study", e.target.value);
                            markTouched(`edu_${index}_field_of_study`);
                          }}
                          onBlur={() => markTouched(`edu_${index}_field_of_study`)}
                          placeholder="e.g. Computer Science & Engineering"
                          required
                        />
                        {showFieldError(`edu_${index}_field_of_study`) && (
                          <p className="mt-1 text-xs text-rose-400">
                            {showFieldError(`edu_${index}_field_of_study`)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <label
                        style={{
                          fontSize: 12,
                          color: "rgba(148, 163, 184, 0.9)",
                          display: "block",
                          marginBottom: 4,
                          fontWeight: 600,
                        }}
                      >
                        Institution / University Name *
                      </label>
                      <input
                        className="glass-input"
                        value={edu.institution || ""}
                        onChange={(e) => {
                          handleEducationChange(
                            index,
                            "institution",
                            e.target.value
                          );
                          if (index === 0)
                            handleChange("institution", e.target.value);
                          markTouched(`edu_${index}_institution`);
                        }}
                        onBlur={() => markTouched(`edu_${index}_institution`)}
                        placeholder="e.g. IIT Bombay"
                        required
                      />
                      {showFieldError(`edu_${index}_institution`) && (
                        <p className="mt-1 text-xs text-rose-400">
                          {showFieldError(`edu_${index}_institution`)}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      <div>
                        <label
                          style={{
                            fontSize: 12,
                            color: "rgba(148, 163, 184, 0.9)",
                            display: "block",
                            marginBottom: 4,
                            fontWeight: 600,
                          }}
                        >
                          Start Date (Month &amp; Year) *
                        </label>
                        <div className="grid grid-cols-[1.2fr_1fr] gap-2">
                          <select
                            className="glass-input"
                            style={{ colorScheme: "dark" }}
                            value={edu.start_month ?? ""}
                            onChange={(e) => {
                              const nextVal = e.target.value ? Number(e.target.value) : "";
                              handleEducationChange(index, "start_month", nextVal as any);
                              if (index === 0) handleChange("start_month", nextVal as any);
                            }}
                          >
                            <option value="">Month</option>
                            {MONTH_OPTIONS.map((m) => (
                              <option key={m.value} value={m.value}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                          <div className="relative">
                            <input
                              className="glass-input pr-9 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                              type="number"
                              min={1950}
                              max={2100}
                              step={1}
                              value={edu.start_year ?? ""}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const nextVal = raw === "" ? "" : Number(raw);
                                handleEducationChange(
                                  index,
                                  "start_year",
                                  nextVal as any
                                );
                                if (index === 0)
                                  handleChange(
                                    "start_year",
                                    nextVal as any
                                  );
                                markTouched(`edu_${index}_start_year`);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "ArrowUp") {
                                  e.preventDefault();
                                  stepEducationYear(index, "start_year", 1);
                                } else if (e.key === "ArrowDown") {
                                  e.preventDefault();
                                  stepEducationYear(index, "start_year", -1);
                                }
                              }}
                              onBlur={() => markTouched(`edu_${index}_start_year`)}
                              placeholder="2019"
                              required
                            />
                            <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 flex-col">
                              <button
                                type="button"
                                tabIndex={-1}
                                aria-label="Increase start year"
                                onClick={() => stepEducationYear(index, "start_year", 1)}
                                className="flex h-4 w-5 items-center justify-center rounded-t text-slate-400 transition hover:bg-white/10 hover:text-white"
                              >
                                <ChevronUp className="size-3" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                tabIndex={-1}
                                aria-label="Decrease start year"
                                onClick={() => stepEducationYear(index, "start_year", -1)}
                                className="flex h-4 w-5 items-center justify-center rounded-b text-slate-400 transition hover:bg-white/10 hover:text-white"
                              >
                                <ChevronDown className="size-3" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                        {showFieldError(`edu_${index}_start_year`) && (
                          <p className="mt-1 text-xs text-rose-400">
                            {showFieldError(`edu_${index}_start_year`)}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          style={{
                            fontSize: 12,
                            color: "rgba(148, 163, 184, 0.9)",
                            display: "block",
                            marginBottom: 4,
                            fontWeight: 600,
                          }}
                        >
                          End Date (Month &amp; Year) *
                        </label>
                        <div className="grid grid-cols-[1.2fr_1fr] gap-2">
                          <select
                            className="glass-input"
                            style={{ colorScheme: "dark" }}
                            value={edu.end_month ?? ""}
                            onChange={(e) => {
                              const nextVal = e.target.value ? Number(e.target.value) : "";
                              handleEducationChange(index, "end_month", nextVal as any);
                              if (index === 0) handleChange("end_month", nextVal as any);
                            }}
                          >
                            <option value="">Month</option>
                            {MONTH_OPTIONS.map((m) => (
                              <option key={m.value} value={m.value}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                          <div className="relative">
                            <input
                              className="glass-input pr-9 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                              type="number"
                              min={1950}
                              max={2100}
                              step={1}
                              value={edu.end_year ?? ""}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const nextVal = raw === "" ? "" : Number(raw);
                                handleEducationChange(
                                  index,
                                  "end_year",
                                  nextVal as any
                                );
                                if (index === 0)
                                  handleChange(
                                    "end_year",
                                    nextVal as any
                                  );
                                markTouched(`edu_${index}_end_year`);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "ArrowUp") {
                                  e.preventDefault();
                                  stepEducationYear(index, "end_year", 1);
                                } else if (e.key === "ArrowDown") {
                                  e.preventDefault();
                                  stepEducationYear(index, "end_year", -1);
                                }
                              }}
                              onBlur={() => markTouched(`edu_${index}_end_year`)}
                              placeholder="2023"
                              required
                            />
                            <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 flex-col">
                              <button
                                type="button"
                                tabIndex={-1}
                                aria-label="Increase end year"
                                onClick={() => stepEducationYear(index, "end_year", 1)}
                                className="flex h-4 w-5 items-center justify-center rounded-t text-slate-400 transition hover:bg-white/10 hover:text-white"
                              >
                                <ChevronUp className="size-3" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                tabIndex={-1}
                                aria-label="Decrease end year"
                                onClick={() => stepEducationYear(index, "end_year", -1)}
                                className="flex h-4 w-5 items-center justify-center rounded-b text-slate-400 transition hover:bg-white/10 hover:text-white"
                              >
                                <ChevronDown className="size-3" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                        {showFieldError(`edu_${index}_end_year`) && (
                          <p className="mt-1 text-xs text-rose-400">
                            {showFieldError(`edu_${index}_end_year`)}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Action Buttons */}
          <div
            className="mt-2.5 flex flex-col-reverse items-stretch justify-between gap-3 border-t border-white/[0.08] pt-4.5 sm:flex-row sm:items-center"
          >
            <button
              type="button"
              className="btn-ghost min-h-[44px] w-full px-5 py-2.5 text-[13px] sm:min-h-0 sm:w-auto"
              onClick={onClose}
            >
              Skip for Now
            </button>

            <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
              {showSuccess && (
                <div
                  className="fade-in flex items-center justify-center gap-1.5 text-[13px] font-bold text-[#10b981]"
                >
                  ✓ Profile Saved Successfully!
                </div>
              )}

              <button
                type="submit"
                className="btn-primary flex min-h-[44px] w-full items-center justify-center gap-2 px-6 py-2.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:transform-none disabled:hover:brightness-100 sm:min-h-0 sm:w-auto"
                disabled={isSaving || !validation.isValid}
              >
                {isSaving ? (
                  <>
                    <span
                      style={{
                        display: "inline-block",
                        width: 16,
                        height: 16,
                        border: "2px solid rgba(255,255,255,0.3)",
                        borderTopColor: "white",
                        borderRadius: "50%",
                        animation: "spin-slow 0.8s linear infinite",
                      }}
                    />
                    Saving Profile...
                  </>
                ) : (
                  "Save Profile Information →"
                )}
              </button>
            </div>
          </div>
        </form>
      </div>

      <ProfileAvatarPreviewModal
        isOpen={isAvatarPreviewOpen}
        onClose={() => setIsAvatarPreviewOpen(false)}
        avatarUrl={formData.avatar_url}
        name={formData.full_name}
      />
    </div>
  );
}

export default CompleteProfileModal;
