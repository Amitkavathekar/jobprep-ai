"use client"

import {
  Camera,
  Plus,
  Save,
  Trash2,
} from "lucide-react"
import { Suspense, useEffect, useMemo, useRef, useState } from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { toast } from "sonner"

import type { Education, UserProfile } from "@/types"
import {
  fetchCurrentUserApi,
  getCachedUser,
  updateUserProfileApi,
} from "@/services/userService"

const SecurityPasswordSection = dynamic(
  () => import("./components/SecurityPasswordSection").then((m) => m.SecurityPasswordSection),
  { ssr: false }
)

const DangerZoneSection = dynamic(
  () => import("./components/DangerZoneSection").then((m) => m.DangerZoneSection),
  { ssr: false }
)

const ProfileAvatarPreviewModal = dynamic(
  () => import("./components/ProfileAvatarPreviewModal").then((m) => m.ProfileAvatarPreviewModal),
  { ssr: false }
)

type ProfileTab = "general" | "security" | "danger"
type StoredUser = Record<string, unknown>

const inputClassName =
  "w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-violet-400 focus:ring-2 focus:ring-violet-400/20 disabled:cursor-not-allowed disabled:opacity-60"
const labelClassName = "mb-1.5 block text-sm font-medium text-slate-300"
const panelClassName =
  "rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 sm:p-7"

function isRecord(value: unknown): value is StoredUser {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function getString(value: unknown) {
  return typeof value === "string" ? value : ""
}

function getNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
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
] as const

function normalizeEducation(value: unknown): Education[] {
  if (!Array.isArray(value)) return []

  return value.filter(isRecord).map((item) => ({
    degree: getString(item.degree),
    field_of_study: getString(item.field_of_study),
    institution: getString(item.institution),
    start_month: getNumber(item.start_month) ?? "",
    start_year: getNumber(item.start_year) ?? "",
    end_month: getNumber(item.end_month) ?? "",
    end_year: getNumber(item.end_year) ?? "",
  }))
}

function toProfile(value: StoredUser): UserProfile {
  const educationList = normalizeEducation(value.educationList)
  const degree = getString(value.degree)
  const fieldOfStudy = getString(value.field_of_study)
  const institution = getString(value.institution)

  if (
    educationList.length === 0 &&
    (degree ||
      fieldOfStudy ||
      institution ||
      value.start_month ||
      value.start_year ||
      value.end_month ||
      value.end_year)
  ) {
    educationList.push({
      degree,
      field_of_study: fieldOfStudy,
      institution,
      start_month: getNumber(value.start_month) ?? "",
      start_year: getNumber(value.start_year) ?? "",
      end_month: getNumber(value.end_month) ?? "",
      end_year: getNumber(value.end_year) ?? "",
    })
  }

  return {
    id: getString(value.id || value._id) || undefined,
    full_name: getString(value.fullName || value.full_name),
    email: getString(value.email),
    role: getString(value.role),
    avatar_url: getString(value.avatar_url || value.avatarUrl),
    professional_title: getString(
      value.professional_title || value.professionalTitle
    ),
    phone_no: getString(value.phone_no || value.phoneNo),
    location: getString(value.location),
    portfolio_url: getString(value.portfolio_url || value.portfolioUrl),
    github: getString(value.github),
    linkedin: getString(value.linkedin),
    bio: getString(value.bio),
    language: getString(value.language) || "en",
    timezone: getString(value.timezone) || "Asia/Kolkata",
    is_2fa_enabled:
      typeof value.is_2fa_enabled === "boolean"
        ? value.is_2fa_enabled
        : false,
    hasPassword:
      typeof value.hasPassword === "boolean"
        ? value.hasPassword
        : undefined,
    educationList,
    degree,
    field_of_study: fieldOfStudy,
    institution,
    start_month: getNumber(value.start_month),
    start_year: getNumber(value.start_year),
    end_month: getNumber(value.end_month),
    end_year: getNumber(value.end_year),
    updated_at: getString(value.updated_at || value.updatedAt),
  }
}

function getInitials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "U"
  )
}

function parseProfileTab(value: string | null): ProfileTab {
  if (value === "security" || value === "danger") return value
  return "general"
}

export default function ProfilePage({
  section,
}: {
  section?: ProfileTab
}) {
  return (
    <Suspense fallback={null}>
      <ProfilePageContent section={section} />
    </Suspense>
  )
}

function ProfilePageContent({ section }: { section?: ProfileTab }) {
  const searchParams = useSearchParams()
  const activeTab = section ?? parseProfileTab(searchParams.get("tab"))
  const [liveUser, setLiveUser] = useState<StoredUser>(() => {
    const cached = getCachedUser()
    return isRecord(cached) ? cached : {}
  })

  useEffect(() => {
    let mounted = true
    const syncFromMemory = () => {
      const cached = getCachedUser()
      if (mounted && isRecord(cached)) {
        setLiveUser(cached)
      }
    }

    fetchCurrentUserApi()
      .then((user) => {
        if (mounted && isRecord(user)) {
          setLiveUser(user)
        }
      })
      .catch(() => { })

    window.addEventListener("user-profile-updated", syncFromMemory)
    return () => {
      mounted = false
      window.removeEventListener("user-profile-updated", syncFromMemory)
    }
  }, [])

  const profile = useMemo(() => toProfile(liveUser), [liveUser])

  return (
    <ProfileSettings
      key={profile.id || profile.email || "signed-in-profile"}
      profile={profile}
      activeTab={activeTab}
    />
  )
}

function ProfileSettings({
  profile,
  activeTab,
}: {
  profile: UserProfile
  activeTab: ProfileTab
}) {
  const [form, setForm] = useState<UserProfile>(profile)
  const [saveMessage, setSaveMessage] = useState("")
  const [saveError, setSaveError] = useState("")
  const [isAvatarPreviewOpen, setIsAvatarPreviewOpen] = useState(false)
  const hasEditedRef = useRef(false)

  useEffect(() => {
    if (!hasEditedRef.current) {
      setForm(profile)
    }
  }, [profile])

  const updateField = <K extends keyof UserProfile>(
    key: K,
    value: UserProfile[K]
  ) => {
    hasEditedRef.current = true
    setForm((current) => ({ ...current, [key]: value }))
    setSaveMessage("")
    setSaveError("")
  }

  const updateEducation = <K extends keyof Education>(
    index: number,
    key: K,
    value: Education[K]
  ) => {
    const educationList = [...(form.educationList ?? [])]
    educationList[index] = { ...educationList[index], [key]: value }
    updateField("educationList", educationList)
  }

  const isValidHttpUrl = (value: string) => {
    try {
      const parsed = new URL(value.trim())
      return parsed.protocol === "http:" || parsed.protocol === "https:"
    } catch {
      return false
    }
  }

  const saveProfile = async () => {
    const trimmedFullName = (form.full_name || "").trim()
    if (!trimmedFullName || trimmedFullName.length < 2 || trimmedFullName.length > 50) {
      const msg = "Full name must be between 2 and 50 characters."
      setSaveError(msg)
      toast.error(msg)
      return
    }
    if (!/^[A-Za-z]+(?:\s+[A-Za-z]+)*$/.test(trimmedFullName)) {
      const msg = "Full name can only contain letters and spaces."
      setSaveError(msg)
      toast.error(msg)
      return
    }

    const trimmedPhone = (form.phone_no || "").trim()
    if (trimmedPhone) {
      const digits = trimmedPhone.replace(/\D/g, "")
      if (!/^\+?[\d\s\-()]+$/.test(trimmedPhone) || digits.length < 10 || digits.length > 15) {
        const msg = "Please enter a valid phone number (10 to 15 digits)."
        setSaveError(msg)
        toast.error(msg)
        return
      }
    }

    if (form.portfolio_url?.trim() && !isValidHttpUrl(form.portfolio_url)) {
      const msg = "Portfolio URL must be a valid URL starting with http:// or https://."
      setSaveError(msg)
      toast.error(msg)
      return
    }
    if (form.github?.trim() && !isValidHttpUrl(form.github)) {
      const msg = "GitHub URL must be a valid URL starting with http:// or https://."
      setSaveError(msg)
      toast.error(msg)
      return
    }
    if (form.linkedin?.trim() && !isValidHttpUrl(form.linkedin)) {
      const msg = "LinkedIn URL must be a valid URL starting with http:// or https://."
      setSaveError(msg)
      toast.error(msg)
      return
    }

    for (let i = 0; i < (form.educationList || []).length; i++) {
      const edu = form.educationList![i]
      const hasStartYear = edu.start_year !== ""
      const hasEndYear = edu.end_year !== ""
      if (hasStartYear && hasEndYear) {
        const sYear = Number(edu.start_year)
        const eYear = Number(edu.end_year)
        const sMonth = Number(edu.start_month) || 1
        const eMonth = Number(edu.end_month) || 12
        if (eYear < sYear || (eYear === sYear && eMonth < sMonth)) {
          const msg = `Education ${i + 1}: End date must be on or after start date.`
          setSaveError(msg)
          toast.error(msg)
          return
        }
      }
    }

    try {
      const firstEducation = form.educationList?.[0]
      const updatedProfile: UserProfile = {
        ...form,
        full_name: trimmedFullName,
        fullName: trimmedFullName,
        degree: firstEducation?.degree || "",
        field_of_study: firstEducation?.field_of_study || "",
        institution: firstEducation?.institution || "",
        start_month:
          typeof firstEducation?.start_month === "number"
            ? firstEducation.start_month
            : undefined,
        start_year:
          typeof firstEducation?.start_year === "number"
            ? firstEducation.start_year
            : undefined,
        end_month:
          typeof firstEducation?.end_month === "number"
            ? firstEducation.end_month
            : undefined,
        end_year:
          typeof firstEducation?.end_year === "number"
            ? firstEducation.end_year
            : undefined,
        updated_at: new Date().toISOString(),
      }

      const saved = await updateUserProfileApi(updatedProfile)

      hasEditedRef.current = false
      setForm(isRecord(saved) ? toProfile(saved) : updatedProfile)
      setSaveError("")
      setSaveMessage("Your profile changes have been saved.")
      toast.success("Your profile changes have been saved.")
    } catch (error) {
      console.error("Unable to save the user's profile.", error)
      setSaveMessage("")
      const msg = "We couldn't save your profile. Please check your connection and try again."
      setSaveError(msg)
      toast.error(msg)
    }
  }

  const handleAvatarUpload = (file?: File) => {
    if (!file) return
    setSaveMessage("")
    setSaveError("")

    if (!file.type.startsWith("image/")) {
      setSaveError("Choose an image file for your profile photo.")
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setSaveError("The profile photo must be smaller than 2 MB.")
      return
    }

    const reader = new FileReader()
    reader.onerror = () => setSaveError("We couldn't read that image file.")
    reader.onload = () => {
      if (typeof reader.result === "string") {
        updateField("avatar_url", reader.result)
      } else {
        setSaveError("We couldn't read that image file.")
      }
    }
    reader.readAsDataURL(file)
  }

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 pb-10 xl:max-w-7xl 2xl:max-w-screen-2xl">
      <header>
        {activeTab === "security" ? (
          <>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Security &amp; <span className="text-yellow-300">Password</span>
            </h1>

          </>
        ) : activeTab === "danger" ? (
          <>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Danger <span className="text-red-400">Zone</span>
            </h1>

          </>
        ) : (
          <>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Profile <span className="text-violet-300">Settings</span>
            </h1>

          </>
        )}
      </header>

      <div className="min-w-0 space-y-5">
        {activeTab === "general" && (
          <>
            <section className={`${panelClassName} flex flex-wrap items-center gap-5`}>
              <button
                type="button"
                onClick={() => setIsAvatarPreviewOpen(true)}
                aria-label="Preview profile picture"
                title="Click to view profile picture"
                className="flex size-20 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-white/15 bg-gradient-to-br from-violet-600 to-cyan-500 text-2xl font-bold text-white transition hover:scale-105 hover:border-violet-400/70 focus:outline-none"
              >
                {form.avatar_url ? (
                  // The avatar may be a data URL created by the image picker.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={form.avatar_url}
                    alt={form.full_name || "Profile photo"}
                    className="size-full object-cover"
                  />
                ) : (
                  getInitials(form.full_name || "")
                )}
              </button>
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold text-white">Profile photo</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Use a clear image. JPG, PNG, or WEBP, up to 2 MB.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-sm font-medium text-violet-200 hover:bg-violet-500/20">
                    <Camera aria-hidden="true" className="size-4" />
                    Upload photo
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(event) => {
                        handleAvatarUpload(event.target.files?.[0])
                        event.target.value = ""
                      }}
                    />
                  </label>
                  {form.avatar_url && (
                    <button
                      type="button"
                      onClick={() => updateField("avatar_url", "")}
                      className="rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-300 hover:bg-white/[0.05]"
                    >
                      Remove photo
                    </button>
                  )}
                </div>
              </div>
            </section>

            <section className={panelClassName}>
              <h2 className="mb-5 text-base font-semibold text-white">
                Personal & professional information
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClassName} htmlFor="full-name">
                    Full name
                  </label>
                  <input
                    id="full-name"
                    className={inputClassName}
                    value={form.full_name || ""}
                    maxLength={50}
                    onChange={(event) => {
                      const sanitized = event.target.value.replace(/[^A-Za-z\s]/g, "")
                      updateField("full_name", sanitized)
                    }}
                    placeholder="Enter your full name"
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor="email">
                    Email address
                  </label>
                  <input
                    id="email"
                    type="email"
                    className={inputClassName}
                    value={form.email || ""}
                    disabled
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor="phone">
                    Phone number
                  </label>
                  <input
                    id="phone"
                    className={inputClassName}
                    value={form.phone_no || ""}
                    onChange={(event) =>
                      updateField("phone_no", event.target.value)
                    }
                    placeholder="+91 98765 43210"
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor="location">
                    Location
                  </label>
                  <input
                    id="location"
                    className={inputClassName}
                    value={form.location || ""}
                    onChange={(event) =>
                      updateField("location", event.target.value)
                    }
                    placeholder="City, Country"
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor="portfolio">
                    Portfolio URL
                  </label>
                  <input
                    id="portfolio"
                    type="url"
                    className={inputClassName}
                    value={form.portfolio_url || ""}
                    onChange={(event) =>
                      updateField("portfolio_url", event.target.value)
                    }
                    placeholder="https://your-portfolio.com"
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor="github">
                    GitHub profile
                  </label>
                  <input
                    id="github"
                    type="url"
                    className={inputClassName}
                    value={form.github || ""}
                    onChange={(event) =>
                      updateField("github", event.target.value)
                    }
                    placeholder="https://github.com/username"
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor="linkedin">
                    LinkedIn profile
                  </label>
                  <input
                    id="linkedin"
                    type="url"
                    className={inputClassName}
                    value={form.linkedin || ""}
                    onChange={(event) =>
                      updateField("linkedin", event.target.value)
                    }
                    placeholder="https://linkedin.com/in/username"
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor="title">
                    Professional title
                  </label>
                  <input
                    id="title"
                    className={inputClassName}
                    value={form.professional_title || ""}
                    onChange={(event) =>
                      updateField("professional_title", event.target.value)
                    }
                    placeholder="e.g. Frontend Developer"
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor="language">
                    Preferred language
                  </label>
                  <select
                    id="language"
                    className={inputClassName}
                    value={form.language || "en"}
                    onChange={(event) =>
                      updateField("language", event.target.value)
                    }
                  >
                    <option value="en">English</option>
                    <option value="hi">Hindi</option>
                    <option value="mr">Marathi</option>
                  </select>
                </div>
                <div>
                  <label className={labelClassName} htmlFor="timezone">
                    Time zone
                  </label>
                  <select
                    id="timezone"
                    className={inputClassName}
                    value={form.timezone || "Asia/Kolkata"}
                    onChange={(event) =>
                      updateField("timezone", event.target.value)
                    }
                  >
                    <option value="Asia/Kolkata">India (Asia/Kolkata)</option>
                    <option value="UTC">UTC</option>
                    <option value="America/New_York">
                      Eastern Time (America/New_York)
                    </option>
                    <option value="Europe/London">
                      United Kingdom (Europe/London)
                    </option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClassName} htmlFor="bio">
                    Professional bio
                  </label>
                  <textarea
                    id="bio"
                    rows={4}
                    maxLength={1000}
                    className={inputClassName}
                    value={form.bio || ""}
                    onChange={(event) =>
                      updateField("bio", event.target.value)
                    }
                    placeholder="Summarize your experience, strengths, and career goals."
                  />
                  <p className="mt-1 text-right text-xs text-slate-500">
                    {(form.bio || "").length}/1000
                  </p>
                </div>
              </div>
            </section>

            <section className={panelClassName}>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Education & qualifications
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Add your education history to your candidate profile.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateField("educationList", [
                      ...(form.educationList || []),
                      {
                        degree: "",
                        field_of_study: "",
                        institution: "",
                        start_month: "",
                        start_year: "",
                        end_month: "",
                        end_year: "",
                      },
                    ])
                  }
                  className="inline-flex items-center gap-2 rounded-lg border border-violet-400/30 px-3 py-2 text-sm font-medium text-violet-200 hover:bg-violet-500/10"
                >
                  <Plus aria-hidden="true" className="size-4" />
                  Add education
                </button>
              </div>

              <div className="space-y-4">
                {(form.educationList || []).map((education, index) => (
                  <div
                    key={`education-${index}`}
                    className="relative rounded-xl border border-white/[0.08] bg-black/10 p-4"
                  >
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <h3 className="font-medium text-slate-200">
                        Education {index + 1}
                      </h3>
                      <button
                        type="button"
                        aria-label={`Remove education ${index + 1}`}
                        onClick={() =>
                          updateField(
                            "educationList",
                            (form.educationList || []).filter(
                              (_, itemIndex) => itemIndex !== index
                            )
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-rose-300 hover:bg-rose-500/10"
                      >
                        <Trash2 aria-hidden="true" className="size-3.5" />
                        Remove
                      </button>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          className={labelClassName}
                          htmlFor={`degree-${index}`}
                        >
                          Degree
                        </label>
                        <input
                          id={`degree-${index}`}
                          className={inputClassName}
                          value={education.degree}
                          onChange={(event) =>
                            updateEducation(index, "degree", event.target.value)
                          }
                          placeholder="Bachelor of Technology"
                        />
                      </div>
                      <div>
                        <label
                          className={labelClassName}
                          htmlFor={`field-${index}`}
                        >
                          Field of study
                        </label>
                        <input
                          id={`field-${index}`}
                          className={inputClassName}
                          value={education.field_of_study}
                          onChange={(event) =>
                            updateEducation(
                              index,
                              "field_of_study",
                              event.target.value
                            )
                          }
                          placeholder="Computer Science"
                        />
                      </div>
                      <div>
                        <label
                          className={labelClassName}
                          htmlFor={`institution-${index}`}
                        >
                          Institution
                        </label>
                        <input
                          id={`institution-${index}`}
                          className={inputClassName}
                          value={education.institution}
                          onChange={(event) =>
                            updateEducation(
                              index,
                              "institution",
                              event.target.value
                            )
                          }
                          placeholder="University name"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            className={labelClassName}
                            htmlFor={`start-month-${index}`}
                          >
                            Start Date (Month &amp; Year)
                          </label>
                          <div className="grid grid-cols-[1.2fr_1fr] gap-2">
                            <select
                              id={`start-month-${index}`}
                              style={{ colorScheme: "dark" }}
                              className={inputClassName}
                              value={education.start_month ?? ""}
                              onChange={(event) =>
                                updateEducation(
                                  index,
                                  "start_month",
                                  event.target.value
                                    ? Number(event.target.value)
                                    : ""
                                )
                              }
                            >
                              <option value="">Month</option>
                              {MONTH_OPTIONS.map((m) => (
                                <option key={m.value} value={m.value}>
                                  {m.label}
                                </option>
                              ))}
                            </select>
                            <input
                              id={`start-year-${index}`}
                              aria-label="Start year value"
                              type="number"
                              min={1950}
                              max={2100}
                              step={1}
                              style={{ colorScheme: "dark" }}
                              className={inputClassName}
                              value={education.start_year}
                              onChange={(event) =>
                                updateEducation(
                                  index,
                                  "start_year",
                                  event.target.value
                                    ? Number(event.target.value)
                                    : ""
                                )
                              }
                              placeholder="2019"
                            />
                          </div>
                        </div>
                        <div>
                          <label
                            className={labelClassName}
                            htmlFor={`end-month-${index}`}
                          >
                            End Date (Month &amp; Year)
                          </label>
                          <div className="grid grid-cols-[1.2fr_1fr] gap-2">
                            <select
                              id={`end-month-${index}`}
                              style={{ colorScheme: "dark" }}
                              className={inputClassName}
                              value={education.end_month ?? ""}
                              onChange={(event) =>
                                updateEducation(
                                  index,
                                  "end_month",
                                  event.target.value
                                    ? Number(event.target.value)
                                    : ""
                                )
                              }
                            >
                              <option value="">Month</option>
                              {MONTH_OPTIONS.map((m) => (
                                <option key={m.value} value={m.value}>
                                  {m.label}
                                </option>
                              ))}
                            </select>
                            <input
                              id={`end-year-${index}`}
                              aria-label="End year value"
                              type="number"
                              min={1950}
                              max={2100}
                              step={1}
                              style={{ colorScheme: "dark" }}
                              className={inputClassName}
                              value={education.end_year}
                              onChange={(event) =>
                                updateEducation(
                                  index,
                                  "end_year",
                                  event.target.value
                                    ? Number(event.target.value)
                                    : ""
                                )
                              }
                              placeholder="2023"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
                {(form.educationList || []).length === 0 && (
                  <p className="rounded-lg border border-dashed border-white/10 px-4 py-6 text-center text-sm text-slate-400">
                    No education added yet.
                  </p>
                )}
              </div>

              <div className="mt-6 border-t border-white/[0.08] pt-5">
                {saveError && (
                  <p role="alert" className="mb-3 text-sm text-rose-300">
                    {saveError}
                  </p>
                )}
                {saveMessage && (
                  <p role="status" className="mb-3 text-sm text-emerald-300">
                    {saveMessage}
                  </p>
                )}
                <button
                  type="button"
                  onClick={saveProfile}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500 min-[481px]:w-auto sm:min-h-0"
                >
                  <Save aria-hidden="true" className="size-4" />
                  Save profile changes
                </button>
              </div>
            </section>
          </>
        )}

        {activeTab === "security" && (
          <SecurityPasswordSection
            hasPassword={profile.hasPassword}
            inputClassName={inputClassName}
            labelClassName={labelClassName}
            panelClassName={panelClassName}
          />
        )}

        {activeTab === "danger" && (
          <DangerZoneSection
            userId={profile.id}
            panelClassName={panelClassName}
          />
        )}
      </div>

      {isAvatarPreviewOpen && (
        <ProfileAvatarPreviewModal
          isOpen={isAvatarPreviewOpen}
          onClose={() => setIsAvatarPreviewOpen(false)}
          avatarUrl={form.avatar_url}
          name={form.full_name}
        />
      )}
    </main>
  )
}
