import type { UserProfile, Education } from "@/types";
import { STORAGE_KEYS, CUSTOM_EVENTS } from "@/constants";
import { getCachedUser } from "@/services/userService";
import { isJwtTokenValid } from "@/lib/token";

/**
 * Safely retrieve the stored user ID from local storage.
 */
export function getStoredUserId(): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.USER);
    if (!raw) return "";
    const parsed = JSON.parse(raw);
    return parsed?.id || parsed?._id || "";
  } catch {
    return "";
  }
}

/**
 * Safely retrieve a valid auth token from local storage.
 */
export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
    if (!token || !isJwtTokenValid(token)) return null;
    return token;
  } catch {
    return null;
  }
}

/**
 * Safely retrieve the parsed user object from local storage.
 */
export function getStoredUser<T = Record<string, unknown>>(): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.USER);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Parse the live user profile from the in-memory MongoDB cache merged with
 * minimal session metadata from localStorage.
 */
export function parseStoredUser(): UserProfile {
  try {
    const cached = getCachedUser() as Record<string, any> | null;
    const raw = typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEYS.USER) : null;
    const sessionStub = raw ? JSON.parse(raw) : {};
    const u = { ...sessionStub, ...(cached || {}) };
    if (!u || Object.keys(u).length === 0) return {};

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
      fullName: u.fullName || u.full_name || "",
      email: u.email || "",
      role: u.role || "user",
      avatar_url: u.avatarUrl || u.avatar_url || "",
      avatarUrl: u.avatarUrl || u.avatar_url || "",
      professional_title: u.professionalTitle || u.professional_title || "",
      professionalTitle: u.professionalTitle || u.professional_title || "",
      phone_no: u.phoneNo || u.phone_no || "",
      phoneNo: u.phoneNo || u.phone_no || "",
      location: u.location || "",
      portfolio_url: u.portfolioUrl || u.portfolio_url || "",
      portfolioUrl: u.portfolioUrl || u.portfolio_url || "",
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
      hasActiveSubscription: Boolean(u.hasActiveSubscription || u.isSubscribed || u.plan),
      isSubscribed: Boolean(u.hasActiveSubscription || u.isSubscribed || u.plan),
      plan: u.plan || "",
      planId: u.planId || "",
    };
  } catch {
    return {};
  }
}

/**
 * Checks whether the user has unlocked AI Analysis (either active subscription or analysis flag).
 */
export function getIsAnalysisUnlocked(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const userId = getStoredUserId();
    if (userId) {
      return (
        localStorage.getItem(`${STORAGE_KEYS.ANALYSIS_UNLOCKED}_${userId}`) === "true" ||
        Boolean(localStorage.getItem(`${STORAGE_KEYS.LATEST_ANALYSIS}_${userId}`)) ||
        localStorage.getItem(STORAGE_KEYS.ANALYSIS_UNLOCKED) === "true" ||
        Boolean(localStorage.getItem(STORAGE_KEYS.LATEST_ANALYSIS))
      );
    }
    return (
      localStorage.getItem(STORAGE_KEYS.ANALYSIS_UNLOCKED) === "true" ||
      Boolean(localStorage.getItem(STORAGE_KEYS.LATEST_ANALYSIS))
    );
  } catch {
    return false;
  }
}

/**
 * Subscribes to user profile update events across browser tabs and local window events.
 */
export function subscribeToUserChanges(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onChange);
  window.addEventListener(CUSTOM_EVENTS.USER_UPDATED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CUSTOM_EVENTS.USER_UPDATED, onChange);
  };
}

/**
 * Subscribes to analysis unlocked state changes.
 */
export function subscribeToUnlockedState(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onChange);
  window.addEventListener(CUSTOM_EVENTS.JOBPREP_UNLOCKED, onChange);
  window.addEventListener("jobprep_step_changed", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CUSTOM_EVENTS.JOBPREP_UNLOCKED, onChange);
    window.removeEventListener("jobprep_step_changed", onChange);
  };
}

const WORKFLOW_LOCAL_KEYS = [
  STORAGE_KEYS.JOB_DESCRIPTION,
  STORAGE_KEYS.RESUME_META,
  STORAGE_KEYS.RESUME_ID,
  STORAGE_KEYS.PARSED_RESUME,
  STORAGE_KEYS.LATEST_ANALYSIS,
  STORAGE_KEYS.ANALYSIS_UNLOCKED,
  STORAGE_KEYS.EDITOR_UNLOCKED,
  STORAGE_KEYS.ATS_UNLOCKED,
  STORAGE_KEYS.APPLIED_SUGGESTIONS,
  "jobprep_applied_analysis_id",
  "jobprep_analysis_preview_sections",
  "jobprep_analysis_preview_parsed_resume",
  "jobprep_final_analysis_id",
  "jobprep_final_resume_sections",
  "jobprep_final_resume_text",
  "jobprep_final_resume_updated_at",
  "jobprep_editor_parsed_resume",
  "jobprep_editor_section_order",
  "jobprep_editor_tailored_suggestions",
  "jobprep_editor_suggestion_statuses",
  "jobprep_latest_ats_result",
  "jobprep_uploaded_resume_name",
  "jobprep_active_step",
  "jobprep_interview_prep_jd",
] as const;

const WORKFLOW_SESSION_KEYS = [
  "jobprep_uploaded_resume_data",
  "jobprep_uploaded_resume_name",
  "jobprep_uploaded_resume_type",
] as const;

/**
 * Clears all Job & Resume workflow state from browser storage and locks gated routes.
 */
export function clearJobPrepWorkflowStorage(explicitUserId?: string): void {
  if (typeof window === "undefined") return;
  const uid = explicitUserId || getStoredUserId();

  try {
    for (const key of WORKFLOW_LOCAL_KEYS) {
      localStorage.removeItem(key);
      if (uid) localStorage.removeItem(`${key}_${uid}`);
    }
    localStorage.removeItem("jobprep_needs_ats_scan");
  } catch (err) {
    console.warn("Could not clear workflow localStorage:", err);
  }

  try {
    for (const key of WORKFLOW_SESSION_KEYS) {
      sessionStorage.removeItem(key);
      if (uid) sessionStorage.removeItem(`${key}_${uid}`);
    }
  } catch (err) {
    console.warn("Could not clear workflow sessionStorage:", err);
  }

  window.dispatchEvent(new Event(CUSTOM_EVENTS.JOBPREP_UNLOCKED));
  window.dispatchEvent(new Event("jobprep_step_changed"));
  window.dispatchEvent(new Event("jobprep_jd_changed"));
  window.dispatchEvent(new Event("storage"));
}
