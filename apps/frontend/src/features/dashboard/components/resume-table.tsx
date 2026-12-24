"use client"

import {
  Check,
  CheckCircle2,
  ChevronUp,
  Download,
  Eye,
  FilePenLine,
  FileText,
  Loader2,
  Pencil,
  Pin,
  Save,
  Trash2,
  X,
} from "lucide-react"
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  memo,
} from "react"
import { toast } from "sonner"
import api from "@/lib/axios"
import { clearLatestAiAnalysisCache } from "@/services/aiAnalysisService"
import {
  clearResumeListCache,
  fetchUserResumesApi,
} from "@/services/resumeService"
import type { ExportSection } from "@/utils/resumeExport"
import {
  getVisibleSectionKeys,
  type ParsedResumeRecord,
} from "@/components/ParsedResumePreviewModal"
import { TemplateResumePreview } from "@/features/resume-templates/components/TemplateResumePreview"
import { mapParsedResumeToCVAurumDocument } from "@/features/resume-templates/adapter"
import type { ResumeDocument } from "@/features/resume-templates/engine/types/document"
import {
  DEFAULT_TEMPLATE_ID,
  appendAdditionalSectionToRecord,
  attachSectionOrderToRecord,
  buildOrderedSectionsFromRecord,
  computeMovedSectionOrder,
  stripSectionKeyFromRecord,
} from "@/utils/resumeStructuredHelpers"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  DatePicker,
  SearchInput,
  LoadingSpinner,
  EmptyState,
} from "@/components/common"

export interface WorkExperienceItem {
  company: string
  position: string
  duration: string
  location?: string
  description: string
}

export interface EducationItem {
  degree: string
  institution: string
  year: string
  gpa?: string
  details?: string
}

export interface ProjectItem {
  name: string
  description: string
  technologies: string
  url?: string
  duration?: string
}

export interface CertificationItem {
  name: string
  issuer?: string
  date?: string
  credential_url?: string
}

export interface ResumeSectionItem {
  title: string
  content: string
  isHeader?: boolean
  highlights?: string[]
}

export interface ResumeData {
  _id: string
  resume_title: string
  candidate_name?: string
  contact_info?: string
  personal_details?: {
    full_name?: string
    email?: string
    phone?: string
    location?: string
    linkedin?: string
    github?: string
    portfolio?: string
    other_links?: string[]
  }
  job_title?: string
  latest_company_name?: string
  total_experience?: number
  resume_summary?: string
  skills?: string[]
  work_experience?: WorkExperienceItem[]
  education?: EducationItem[]
  projects?: ProjectItem[]
  certifications?: CertificationItem[]
  achievements?: string[]
  resume_sections?: ResumeSectionItem[]
  parsed_data?: {
    personal_details?: ResumeData["personal_details"]
    contact_info?: string
    job_title?: string
    summary?: string
    skills?: string[]
    skill_categories?: Array<{ category?: string; items?: string[] }>
    work_experience?: WorkExperienceItem[]
    projects?: ProjectItem[]
    education?: EducationItem[]
    certifications?: CertificationItem[]
    achievements?: string[]
    additional_sections?: Array<{ title?: string; content?: string }>
    section_titles?: Record<string, string>
    section_order?: string[]
  } | null
  selected_template_id?: string
  is_parsed?: boolean
  job_description_raw?: string
  resume_raw_text?: string
  ats_score?: number
  is_pinned?: boolean
  file_name?: string
  createdAt?: string
  updatedAt?: string
}

const itemsPerPage = 4

const DEFAULT_RESUME_LABEL = "[Company Name] - [Job Title]"

function formatDashboardResumeTitle(resume: ResumeData): string {
  const rawTitle = (resume.resume_title || "").trim()
  if (!rawTitle) return DEFAULT_RESUME_LABEL

  const normalized = rawTitle.replace(/\[job\s*role\]/gi, "[Job Title]")
  const parts = normalized
    .split(/\s+-\s+/)
    .map((p) => p.trim())
    .filter(Boolean)

  // If the stored title is an auto-generated 3+ part title ("Candidate - Role - Company")
  // or still contains placeholder segments, display the clean "[Company Name] - [Job Title]" label.
  if (
    parts.length >= 3 ||
    /\[company\s*name\]/i.test(normalized) ||
    /\[job\s*title\]/i.test(normalized)
  ) {
    return DEFAULT_RESUME_LABEL
  }

  // If it's a single unedited file-like name or starts with the candidate name, show the default label.
  const candidateName = (
    resume.candidate_name ||
    resume.personal_details?.full_name ||
    resume.parsed_data?.personal_details?.full_name ||
    ""
  )
    .trim()
    .toLowerCase()
  const baseFileName = (resume.file_name || "")
    .replace(/\.[^/.]+$/, "")
    .trim()
    .toLowerCase()
  const lowerTitle = normalized.toLowerCase()

  if (
    parts.length < 2 ||
    (candidateName && parts[0].toLowerCase() === candidateName) ||
    (baseFileName && lowerTitle === baseFileName)
  ) {
    return DEFAULT_RESUME_LABEL
  }

  return normalized
}

function parseLocalDateBoundary(dateStr: string, endOfDay: boolean): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) return null
  const date = endOfDay
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59, 999)
    : new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 0, 0, 0, 0)
  return Number.isNaN(date.getTime()) ? null : date.getTime()
}

function getResumeSearchableText(resume: ResumeData): {
  fullText: string
  totalExp: number
} {
  const displayTitle = formatDashboardResumeTitle(resume)
  const workExp = [
    ...(Array.isArray(resume.work_experience) ? resume.work_experience : []),
    ...(Array.isArray(resume.parsed_data?.work_experience)
      ? resume.parsed_data.work_experience
      : []),
  ]
  const projects = [
    ...(Array.isArray(resume.projects) ? resume.projects : []),
    ...(Array.isArray(resume.parsed_data?.projects) ? resume.parsed_data.projects : []),
  ]
  const skillCategories = Array.isArray(resume.parsed_data?.skill_categories)
    ? resume.parsed_data.skill_categories.flatMap((c) => [
        c?.category || "",
        ...(Array.isArray(c?.items) ? c.items : []),
      ])
    : []
  const skills = [
    ...(Array.isArray(resume.skills) ? resume.skills : []),
    ...(Array.isArray(resume.parsed_data?.skills) ? resume.parsed_data.skills : []),
    ...skillCategories,
  ]
  const companies = [
    resume.latest_company_name || "",
    ...workExp.map((w) => w?.company || ""),
  ]
  const jobTitles = [
    resume.job_title || "",
    resume.parsed_data?.job_title || "",
    ...workExp.map((w) => w?.position || ""),
  ]
  const durations = workExp.map((w) => w?.duration || "")
  const projectTechs = projects.map((p) => p?.technologies || "")
  const totalExp =
    typeof resume.total_experience === "number" && Number.isFinite(resume.total_experience)
      ? Math.max(0, resume.total_experience)
      : 0

  const expLabels =
    totalExp === 0
      ? ["fresher", "entry level", "0 year", "0 years", "0 yr", "0 yrs"]
      : [
          `${totalExp} year`,
          `${totalExp} years`,
          `${totalExp} yr`,
          `${totalExp} yrs`,
          `${totalExp} year experience`,
          `${totalExp} years experience`,
          `${Math.floor(totalExp)} year`,
          `${Math.floor(totalExp)} years`,
          `${Math.floor(totalExp)} yr`,
          `${Math.floor(totalExp)} yrs`,
        ]

  const parts = [
    displayTitle,
    resume.resume_title || "",
    resume.candidate_name || "",
    resume.personal_details?.full_name || "",
    resume.parsed_data?.personal_details?.full_name || "",
    resume.file_name || "",
    ...jobTitles,
    ...companies,
    ...skills,
    ...projectTechs,
    ...durations,
    ...expLabels,
    resume.resume_summary || "",
    resume.parsed_data?.summary || "",
  ]

  return {
    fullText: parts.join(" ").toLowerCase(),
    totalExp,
  }
}

function matchesExperienceClause(
  clause: string,
  totalExp: number,
  fullText: string
): boolean | null {
  const trimmed = clause.trim().toLowerCase()
  if (!trimmed) return true

  // Fresher / entry level
  if (/^(?:fresher|freshers|entry\s*level|intern|trainee|no\s*experience|0\s*(?:year|years|yr|yrs)(?:\s*(?:of\s*)?(?:experience|exp))?)$/.test(trimmed)) {
    return totalExp === 0 || totalExp < 1 || fullText.includes("fresher")
  }

  // Exact or minimum numeric years: e.g. "2 years", "2 year experience", "2+ years", "1.5 yrs exp"
  const yearsMatch = /^(\d+(?:\.\d+)?)\s*(\+)?\s*(?:year|years|yr|yrs)(?:\s*(?:of\s*)?(?:experience|exp))?$/.exec(trimmed)
  if (yearsMatch) {
    const requested = Number(yearsMatch[1])
    const isPlus = Boolean(yearsMatch[2])
    if (isPlus) return totalExp >= requested
    if (requested === 0) return totalExp === 0
    return (
      totalExp === requested ||
      Math.floor(totalExp) === requested ||
      Math.round(totalExp) === requested ||
      fullText.includes(`${requested} year`) ||
      fullText.includes(`${requested} yr`)
    )
  }

  return null
}

function matchesResumeClause(
  rawClause: string,
  fullText: string,
  totalExp: number
): boolean {
  const clause = rawClause.trim().toLowerCase()
  if (!clause) return true

  // First check if the entire clause is an experience phrase
  const directExpMatch = matchesExperienceClause(clause, totalExp, fullText)
  if (directExpMatch !== null) return directExpMatch

  // Extract embedded experience expression if present (e.g. "react 2 years experience")
  let remainder = clause
  const embeddedFresher = /\b(?:fresher|freshers|entry\s*level)\b/i
  if (embeddedFresher.test(remainder)) {
    if (!(totalExp === 0 || totalExp < 1 || fullText.includes("fresher"))) {
      return false
    }
    remainder = remainder.replace(embeddedFresher, " ").trim()
  }

  const embeddedYears = /(\d+(?:\.\d+)?)\s*(\+)?\s*(?:year|years|yr|yrs)(?:\s*(?:of\s*)?(?:experience|exp))?/i
  const embeddedMatch = embeddedYears.exec(remainder)
  if (embeddedMatch) {
    const expOk = matchesExperienceClause(embeddedMatch[0], totalExp, fullText)
    if (!expOk) return false
    remainder = remainder.replace(embeddedYears, " ").trim()
  }

  if (!remainder) return true
  if (fullText.includes(remainder)) return true

  // Match all significant words in the remaining phrase (supports e.g. "react node frontend")
  const tokens = remainder
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t && t !== "experience" && t !== "exp" && t !== "with" && t !== "in" && t !== "of")

  if (tokens.length === 0) return true
  return tokens.every((token) => fullText.includes(token))
}

function matchesResumeSearch(resume: ResumeData, rawQuery: string): boolean {
  const trimmed = rawQuery.trim()
  if (!trimmed) return true

  const { fullText, totalExp } = getResumeSearchableText(resume)

  // Support combined searches separated by "+", ",", "&", or ";"
  const clauses = trimmed
    .split(/[+,&;]+/)
    .map((c) => c.trim())
    .filter(Boolean)

  if (clauses.length === 0) return true
  return clauses.every((clause) => matchesResumeClause(clause, fullText, totalExp))
}

function formatRelativeLastEdit(value?: string): { label: string; fullDateTime: string } {
  if (!value) {
    return { label: "Latest", fullDateTime: "Latest" }
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return { label: "Latest", fullDateTime: "Latest" }
  }
  const fullDateTime = `${date.toLocaleDateString()} · ${date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })}`
  const diffMs = Math.max(0, Date.now() - date.getTime())
  const diffMinutes = Math.floor(diffMs / 60_000)
  if (diffMinutes < 1) {
    return { label: "Just now", fullDateTime }
  }
  if (diffMinutes < 60) {
    return {
      label: diffMinutes === 1 ? "1 min ago" : `${diffMinutes} mins ago`,
      fullDateTime,
    }
  }
  const diffHours = Math.floor(diffMs / 3_600_000)
  if (diffHours < 24) {
    return {
      label: diffHours === 1 ? "1 hour ago" : `${diffHours} hours ago`,
      fullDateTime,
    }
  }
  const diffDays = Math.floor(diffMs / 86_400_000)
  if (diffDays < 30) {
    return {
      label: diffDays === 1 ? "1 day ago" : `${diffDays} days ago`,
      fullDateTime,
    }
  }
  const diffMonths = Math.floor(diffDays / 30)
  if (diffMonths < 12) {
    return {
      label: diffMonths === 1 ? "1 month ago" : `${diffMonths} months ago`,
      fullDateTime,
    }
  }
  const diffYears = Math.floor(diffDays / 365)
  return {
    label: diffYears === 1 ? "1 year ago" : `${diffYears} years ago`,
    fullDateTime,
  }
}

export function ResumeTable() {
  const [resumes, setResumes] = useState<ResumeData[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [customStartDate, setCustomStartDate] = useState("")
  const [customEndDate, setCustomEndDate] = useState("")
  const [currentPage, setCurrentPage] = useState(1)

  // Modals state
  const [activeModal, setActiveModal] = useState<{
    resume: ResumeData
    initialEditing: boolean
  } | null>(null)
  const [resumeToDelete, setResumeToDelete] = useState<ResumeData | null>(null)
  const [actionLoading, setActionLoading] = useState(false)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renamingValue, setRenamingValue] = useState("")
  const [savingRenameId, setSavingRenameId] = useState<string | null>(null)
  const [customRenamedIds, setCustomRenamedIds] = useState<Set<string>>(() => new Set())
  const [, setTimeTick] = useState(0)
  const cancellingRenameRef = useRef(false)

  const fetchResumes = async (force = false) => {
    try {
      setLoading(true)
      const list = await fetchUserResumesApi<ResumeData>({ force })
      const realResumes = list.filter((r) =>
        Boolean(
          r.is_parsed ||
            r.file_name?.trim() ||
            r.resume_raw_text?.trim() ||
            r.resume_summary?.trim() ||
            (r.resume_sections && r.resume_sections.length > 0) ||
            (r.work_experience && r.work_experience.length > 0) ||
            (r.skills && r.skills.length > 0) ||
            (r.education && r.education.length > 0) ||
            (r.projects && r.projects.length > 0) ||
            (r.certifications && r.certifications.length > 0) ||
            (r.achievements && r.achievements.length > 0)
        )
      )
      setResumes(realResumes)
    } catch (err) {
      console.error("Failed to fetch resumes:", err)
      setResumes([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const interval = window.setInterval(() => {
      setTimeTick((tick) => tick + 1)
    }, 30_000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    fetchResumes()
    const handleUpdated = () => {
      fetchResumes(true)
    }
    window.addEventListener("jobprep_resumes_updated", handleUpdated)
    window.addEventListener("ats-scans-updated", handleUpdated)
    return () => {
      window.removeEventListener("jobprep_resumes_updated", handleUpdated)
      window.removeEventListener("ats-scans-updated", handleUpdated)
    }
  }, [])

  const deferredSearchQuery = useDeferredValue(searchQuery)

  // Filtered resumes based on search query and custom date range
  const filteredResumes = useMemo(() => {
    const startMs = customStartDate ? parseLocalDateBoundary(customStartDate, false) : null
    const endMs = customEndDate ? parseLocalDateBoundary(customEndDate, true) : null

    return resumes.filter((r) => {
      if (startMs !== null || endMs !== null) {
        const rawDate = r.createdAt || r.updatedAt
        const itemMs = rawDate ? new Date(rawDate).getTime() : NaN
        if (Number.isNaN(itemMs)) return false
        if (startMs !== null && itemMs < startMs) return false
        if (endMs !== null && itemMs > endMs) return false
      }
      if (deferredSearchQuery.trim() && !matchesResumeSearch(r, deferredSearchQuery)) {
        return false
      }
      return true
    })
  }, [resumes, deferredSearchQuery, customStartDate, customEndDate])

  const totalPages = Math.ceil(filteredResumes.length / itemsPerPage)
  const page = Math.min(currentPage, Math.max(totalPages, 1))
  const startIndex = (page - 1) * itemsPerPage
  const visibleResumes = filteredResumes.slice(startIndex, startIndex + itemsPerPage)

  const notifyResumesUpdated = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("jobprep_resumes_updated"))
    }
  }

  const startInlineRename = (resume: ResumeData, currentDisplayTitle: string) => {
    cancellingRenameRef.current = false
    setRenamingId(resume._id)
    setRenamingValue(currentDisplayTitle)
  }

  const cancelInlineRename = () => {
    cancellingRenameRef.current = true
    setRenamingId(null)
    setRenamingValue("")
  }

  const commitInlineRename = async (resume: ResumeData, fallbackTitle: string) => {
    if (cancellingRenameRef.current) {
      cancellingRenameRef.current = false
      return
    }
    if (renamingId !== resume._id) return

    const nextTitle = renamingValue.trim()
    setRenamingId(null)

    if (!nextTitle || nextTitle === fallbackTitle) {
      return
    }

    setSavingRenameId(resume._id)
    try {
      const res = await api.put(`/resume/${resume._id}`, {
        resume_title: nextTitle,
        skipValidation: true,
      })
      if (res.data?.success && res.data.data) {
        setCustomRenamedIds((prev) => new Set(prev).add(resume._id))
        const updatedDoc = res.data.data as ResumeData
        setResumes((current) =>
          current.map((r) => (r._id === resume._id ? updatedDoc : r))
        )
        clearResumeListCache()
        clearLatestAiAnalysisCache()
        toast.success("Resume name updated")
      } else {
        toast.error(res.data?.message || "Failed to rename resume")
      }
    } catch {
      toast.error("Failed to rename resume")
    } finally {
      setSavingRenameId(null)
    }
  }

  // Toggle pin
  const handleTogglePin = async (resume: ResumeData) => {
    try {
      const res = await api.patch(`/resume/${resume._id}/pin`)
      if (res.data?.success && res.data.data) {
        setResumes((current) =>
          current
            .map((r) => (r._id === resume._id ? { ...r, is_pinned: res.data.data.is_pinned } : r))
            .sort((a, b) => {
              if (a.is_pinned && !b.is_pinned) return -1
              if (!a.is_pinned && b.is_pinned) return 1
              return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
            })
        )
        toast.success(
          res.data.data.is_pinned
            ? `Pinned "${resume.resume_title}"`
            : `Unpinned "${resume.resume_title}"`
        )
      }
    } catch {
      toast.error("Failed to update pin status")
    }
  }

  // Delete resume
  const confirmDelete = async () => {
    if (!resumeToDelete) return
    try {
      setActionLoading(true)
      const res = await api.delete(`/resume/${resumeToDelete._id}`)
      if (res.data?.success) {
        setResumes((current) => current.filter((r) => r._id !== resumeToDelete._id))
        notifyResumesUpdated()
        toast.success(`Deleted "${resumeToDelete.resume_title}"`)
        setResumeToDelete(null)
      } else {
        toast.error(res.data?.message || "Failed to delete resume")
      }
    } catch {
      toast.error("Failed to delete resume")
    } finally {
      setActionLoading(false)
    }
  }

  const exportResume = async (
    resume: ResumeData,
    format: "pdf" | "docx" | "txt" = "txt",
    templateDocOverride?: ResumeDocument | null
  ) => {
    const safeTitle = (resume.resume_title || "Resume").replace(/[^a-z0-9_-]+/gi, "_")
    const candidateHeading = resume.candidate_name || resume.resume_title || "Resume"

    if (format === "pdf") {
      try {
        const templateId = resume.selected_template_id || DEFAULT_TEMPLATE_ID
        const cvaDoc =
          templateDocOverride && templateDocOverride.metadata?.template === templateId
            ? templateDocOverride
            : mapParsedResumeToCVAurumDocument(
                resumeDataToParsedRecord(resume),
                templateId,
                resume.parsed_data?.section_order
              )
        const { exportTemplatePdf } = await import("@/features/resume-templates/pdfExport")
        await exportTemplatePdf(cvaDoc, safeTitle)
        toast.success(`Exported "${resume.resume_title}" as PDF`)
      } catch (err: any) {
        console.error("Dashboard template PDF export failed:", err)
        toast.error(err?.message || "Failed to generate PDF.")
      }
      return
    }

    if (format === "txt") {
      const lines: string[] = []
      lines.push("=".repeat(50))
      lines.push(candidateHeading)
      if (resume.job_title) lines.push(`Target Role: ${resume.job_title}`)
      if (resume.contact_info) lines.push(`Contact: ${resume.contact_info}`)
      if (resume.latest_company_name && resume.latest_company_name !== "N/A") {
        lines.push(`Company: ${resume.latest_company_name}`)
      }
      if (resume.total_experience) {
        lines.push(`Experience: ${resume.total_experience} years`)
      }
      lines.push("=".repeat(50), "")

      if (resume.resume_summary) {
        lines.push("--- PROFESSIONAL SUMMARY ---", resume.resume_summary, "")
      }
      if (resume.skills && resume.skills.length > 0) {
        lines.push("--- KEY SKILLS ---", resume.skills.join(", "), "")
      }
      if (resume.work_experience && resume.work_experience.length > 0) {
        lines.push("--- WORK EXPERIENCE ---")
        resume.work_experience.forEach((exp) => {
          lines.push(`${exp.position} - ${exp.company} (${exp.duration || "Present"})`)
          if (exp.description) lines.push(exp.description)
          lines.push("")
        })
      }
      if (resume.projects && resume.projects.length > 0) {
        lines.push("--- PROJECTS ---")
        resume.projects.forEach((proj) => {
          lines.push(proj.name)
          if (proj.technologies) lines.push(`Tech: ${proj.technologies}`)
          if (proj.description) lines.push(proj.description)
          lines.push("")
        })
      }
      if (resume.education && resume.education.length > 0) {
        lines.push("--- EDUCATION ---")
        resume.education.forEach((edu) => {
          lines.push(`${edu.degree} - ${edu.institution} (${edu.year || ""})`)
          if (edu.gpa) lines.push(`GPA/Score: ${edu.gpa}`)
          if (edu.details) lines.push(edu.details)
        })
        lines.push("")
      }
      if (resume.certifications && resume.certifications.length > 0) {
        lines.push("--- CERTIFICATIONS ---")
        resume.certifications.forEach((cert) => {
          lines.push([cert.name, cert.issuer, cert.date].filter(Boolean).join(" - "))
          if (cert.credential_url) lines.push(cert.credential_url)
        })
        lines.push("")
      }
      if (resume.achievements && resume.achievements.length > 0) {
        lines.push("--- ACHIEVEMENTS & AWARDS ---")
        resume.achievements.forEach((ach) => {
          lines.push(`• ${String(ach).replace(/^[•\-\*]\s*/, "")}`)
        })
        lines.push("")
      }
      if (
        (!resume.work_experience || resume.work_experience.length === 0) &&
        resume.resume_sections &&
        resume.resume_sections.length > 0
      ) {
        resume.resume_sections.forEach((sec) => {
          if (!sec.isHeader) {
            lines.push(`--- ${sec.title.toUpperCase()} ---`, sec.content, "")
          }
        })
      }

      const { triggerBlobDownload } = await import("@/utils/resumeExport")
      const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" })
      triggerBlobDownload(blob, `${safeTitle}.txt`)
      toast.success(`Exported "${resume.resume_title}" as TXT`)
      return
    }

    const exportSections: ExportSection[] = [
      {
        title: candidateHeading,
        isHeader: true,
        content: [resume.job_title, resume.contact_info].filter(Boolean).join("\n"),
      },
    ]
    if (resume.resume_summary) {
      exportSections.push({ title: "Professional Summary", content: resume.resume_summary })
    }
    if (resume.skills && resume.skills.length > 0) {
      exportSections.push({ title: "Key Skills", content: resume.skills.join(", ") })
    }
    if (resume.work_experience && resume.work_experience.length > 0) {
      exportSections.push({
        title: "Work Experience",
        content: resume.work_experience
          .map((exp) =>
            [
              `${exp.position}${exp.company ? ` · ${exp.company}` : ""}${exp.duration ? ` — ${exp.duration}` : ""}`,
              exp.description,
            ]
              .filter(Boolean)
              .join("\n")
          )
          .join("\n\n"),
      })
    }
    if (resume.projects && resume.projects.length > 0) {
      exportSections.push({
        title: "Projects",
        content: resume.projects
          .map((proj) =>
            [
              proj.name,
              proj.technologies ? `Tech: ${proj.technologies}` : "",
              proj.url ? `Link: ${proj.url}` : "",
              proj.description,
            ]
              .filter(Boolean)
              .join("\n")
          )
          .join("\n\n"),
      })
    }
    if (resume.education && resume.education.length > 0) {
      exportSections.push({
        title: "Education",
        content: resume.education
          .map((edu) =>
            [
              `${edu.degree}${edu.institution ? ` · ${edu.institution}` : ""}${
                edu.year || edu.gpa
                  ? ` — ${[edu.year, edu.gpa ? `GPA: ${edu.gpa}` : ""].filter(Boolean).join(" · ")}`
                  : ""
              }`,
              edu.details,
            ]
              .filter(Boolean)
              .join("\n")
          )
          .join("\n\n"),
      })
    }
    if (resume.certifications && resume.certifications.length > 0) {
      exportSections.push({
        title: "Certifications",
        content: resume.certifications
          .map((cert) =>
            [[cert.name, cert.issuer, cert.date].filter(Boolean).join(" · "), cert.credential_url]
              .filter(Boolean)
              .join("\n")
          )
          .join("\n\n"),
      })
    }
    if (resume.achievements && resume.achievements.length > 0) {
      exportSections.push({
        title: "Achievements & Awards",
        content: resume.achievements
          .map((ach) => `• ${String(ach).replace(/^[•\-\*]\s*/, "")}`)
          .join("\n"),
      })
    }
    if (
      (!resume.work_experience || resume.work_experience.length === 0) &&
      resume.resume_sections &&
      resume.resume_sections.length > 0
    ) {
      resume.resume_sections.forEach((sec) => {
        if (!sec.isHeader && sec.content?.trim()) {
          exportSections.push({ title: sec.title, content: sec.content })
        }
      })
    }

    if (format === "docx") {
      const { buildDocxBlob, triggerBlobDownload } = await import("@/utils/resumeExport")
      const blob = buildDocxBlob(exportSections)
      triggerBlobDownload(blob, `${safeTitle}.docx`)
      toast.success(`Exported "${resume.resume_title}" as DOCX`)
      return
    }

    const { buildPdfBlob, triggerBlobDownload } = await import("@/utils/resumeExport")
    const blob = buildPdfBlob(exportSections)
    triggerBlobDownload(blob, `${safeTitle}.pdf`)
    toast.success(`Exported "${resume.resume_title}" as PDF`)
  }

  return (
    <>
      <section
        aria-labelledby="dashboard-resumes-heading"
        className="flex min-h-[395px] flex-col rounded-2xl border border-white/10 bg-linear-to-br from-violet-300/10 via-slate-900/60 to-cyan-300/5 p-5 sm:p-6"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2
              className="text-xl font-bold tracking-tight text-white"
              id="dashboard-resumes-heading"
            >
              Resumes
            </h2>
         
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {/* Custom Date Filter */}
            <div className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 py-1 sm:flex-nowrap">
              <label className="whitespace-nowrap text-[11px] font-medium text-slate-400">
                From:
              </label>
              <DatePicker
                value={customStartDate}
                maxDate={customEndDate || undefined}
                onChange={(val) => {
                  if (val && customEndDate && val > customEndDate) {
                    toast.error("Start date must be on or before end date.")
                    return
                  }
                  setCustomStartDate(val)
                  setCurrentPage(1)
                }}
                aria-label="Filter resumes from date"
                placeholder="Start date"
                allowClear
                style={{
                  padding: "3px 8px",
                  fontSize: 11,
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: 6,
                  color: "white",
                }}
              />
              <label className="whitespace-nowrap text-[11px] font-medium text-slate-400">
                To:
              </label>
              <DatePicker
                value={customEndDate}
                minDate={customStartDate || undefined}
                onChange={(val) => {
                  if (val && customStartDate && val < customStartDate) {
                    toast.error("End date must be on or after start date.")
                    return
                  }
                  setCustomEndDate(val)
                  setCurrentPage(1)
                }}
                align="end"
                aria-label="Filter resumes to date"
                placeholder="End date"
                allowClear
                style={{
                  padding: "3px 8px",
                  fontSize: 11,
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: 6,
                  color: "white",
                }}
              />
              {(customStartDate || customEndDate) && (
                <button
                  type="button"
                  aria-label="Clear custom date filter"
                  onClick={() => {
                    setCustomStartDate("")
                    setCustomEndDate("")
                    setCurrentPage(1)
                  }}
                  className="ml-0.5 rounded-md p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              )}
            </div>

            {/* Search input */}
            <div className="w-full sm:w-64">
              <SearchInput
                placeholder="Search skill, role, company, exp..."
                value={searchQuery}
                onChange={(val) => {
                  setSearchQuery(val)
                  setCurrentPage(1)
                }}
              />
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-x-auto">
          {loading ? (
            <LoadingSpinner
              text="Loading your saved resumes..."
              minHeight={224}
            />
          ) : (
            <table className="w-full min-w-[540px] border-collapse text-left">
              <thead>
                <tr className="border-b border-white/10 text-[13px] font-semibold text-slate-200/80">
                  <th className="w-full px-3 py-3">Resume Name</th>
                  <th className="w-px whitespace-nowrap px-3 py-3 text-center">ATS Score</th>
                  <th className="w-px whitespace-nowrap px-3 py-3 text-right">Created</th>
                  <th className="w-px whitespace-nowrap px-3 py-3 text-right">
                    Last edit <span aria-hidden="true">↓</span>
                  </th>
                  <th className="w-px whitespace-nowrap px-3 py-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleResumes.map((resume) => {
                  const displayTitle = customRenamedIds.has(resume._id)
                    ? resume.resume_title || DEFAULT_RESUME_LABEL
                    : formatDashboardResumeTitle(resume)
                  const isRenamingThis = renamingId === resume._id
                  const isSavingThisRename = savingRenameId === resume._id
                  const createdDate = resume.createdAt
                    ? new Date(resume.createdAt).toLocaleDateString()
                    : "Recent"
                  const { label: updatedRelativeLabel, fullDateTime: updatedFullDateTime } =
                    formatRelativeLastEdit(resume.updatedAt)

                  return (
                    <tr
                      className="border-b border-white/5 transition-colors hover:bg-white/[0.03]"
                      key={resume._id}
                    >
                      <td className="px-3 py-3.5 text-[13px] font-medium text-white">
                        {isRenamingThis ? (
                          <div className="flex max-w-[240px] items-center gap-1.5 sm:max-w-[300px]">
                            <FileText
                              aria-hidden="true"
                              className="size-4 shrink-0 text-slate-300/80"
                            />
                            <input
                              aria-label="Edit resume name"
                              autoFocus
                              className="min-w-0 flex-1 rounded-md border border-violet-400/60 bg-[#0d0c24] px-2 py-1 text-xs font-medium text-white outline-none focus:ring-1 focus:ring-violet-400"
                              onBlur={() => void commitInlineRename(resume, displayTitle)}
                              onChange={(e) => setRenamingValue(e.target.value)}
                              onFocus={(e) => e.currentTarget.select()}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault()
                                  void commitInlineRename(resume, displayTitle)
                                } else if (e.key === "Escape") {
                                  e.preventDefault()
                                  cancelInlineRename()
                                }
                              }}
                              type="text"
                              value={renamingValue}
                            />
                            <button
                              aria-label="Save resume name"
                              className="shrink-0 rounded-md p-1 text-emerald-400 transition hover:bg-emerald-500/15"
                              onClick={() => void commitInlineRename(resume, displayTitle)}
                              onMouseDown={(e) => e.preventDefault()}
                              type="button"
                            >
                              <Check aria-hidden="true" className="size-3.5" />
                            </button>
                            <button
                              aria-label="Cancel rename"
                              className="shrink-0 rounded-md p-1 text-slate-400 transition hover:bg-white/10 hover:text-rose-300"
                              onClick={cancelInlineRename}
                              onMouseDown={(e) => e.preventDefault()}
                              type="button"
                            >
                              <X aria-hidden="true" className="size-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="group/name flex max-w-[190px] items-center gap-1.5 sm:max-w-[245px]">
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <div className="flex min-w-0 flex-1 cursor-default items-center gap-2 text-left text-violet-300">
                                    <FileText
                                      aria-hidden="true"
                                      className="size-4 shrink-0 text-slate-300/80"
                                    />
                                    <span className="min-w-0 flex-1 truncate">
                                      {displayTitle}
                                    </span>
                                    {resume.is_pinned && (
                                      <Pin className="size-3 shrink-0 fill-amber-400 text-amber-400" />
                                    )}
                                  </div>
                                }
                              />
                              <TooltipContent side="top" sideOffset={6}>
                                {displayTitle}
                              </TooltipContent>
                            </Tooltip>

                            {isSavingThisRename ? (
                              <Loader2
                                aria-hidden="true"
                                className="size-3.5 shrink-0 animate-spin text-cyan-300"
                              />
                            ) : (
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <button
                                      aria-label={`Rename ${displayTitle}`}
                                      className="shrink-0 rounded-md p-1 text-slate-400 opacity-0 transition group-hover/name:opacity-100 hover:bg-white/10 hover:text-cyan-300 focus:opacity-100"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        startInlineRename(resume, displayTitle)
                                      }}
                                      type="button"
                                    >
                                      <Pencil aria-hidden="true" className="size-3.5" />
                                    </button>
                                  }
                                />
                                <TooltipContent side="top" sideOffset={6}>
                                  Rename resume
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 text-center">
                        {typeof resume.ats_score === "number" && resume.ats_score > 0 ? (
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-xs font-bold ${
                              resume.ats_score >= 80
                                ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                                : resume.ats_score >= 60
                                  ? "border-amber-400/30 bg-amber-400/10 text-amber-300"
                                  : "border-rose-400/30 bg-rose-400/10 text-rose-300"
                            }`}
                          >
                            {resume.ats_score}%
                          </span>
                        ) : (
                          <span className="font-mono text-xs text-slate-500">—</span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs text-slate-400">
                        {createdDate}
                      </td>

                      <td
                        className="whitespace-nowrap px-3 py-3.5 text-right text-xs text-slate-400"
                        title={updatedFullDateTime}
                      >
                        {updatedRelativeLabel}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5">
                        <div className="flex items-center justify-center gap-1">
                          {/* Edit Button */}
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  aria-label={`Edit ${resume.resume_title}`}
                                  className="text-slate-300 hover:text-cyan-300"
                                  onClick={() =>
                                    setActiveModal({
                                      resume: { ...resume, resume_title: displayTitle },
                                      initialEditing: true,
                                    })
                                  }
                                  size="icon-xs"
                                  variant="ghost"
                                >
                                  <FilePenLine aria-hidden="true" className="size-3.5" />
                                </Button>
                              }
                            />
                            <TooltipContent side="top" sideOffset={6}>
                              Edit resume details
                            </TooltipContent>
                          </Tooltip>

                          {/* Download Button */}
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  aria-label={`Download ${resume.resume_title}`}
                                  className="text-slate-300 hover:text-sky-300"
                                  onClick={() => exportResume(resume, "txt")}
                                  size="icon-xs"
                                  variant="ghost"
                                >
                                  <Download aria-hidden="true" className="size-3.5" />
                                </Button>
                              }
                            />
                            <TooltipContent side="top" sideOffset={6}>
                              Download resume
                            </TooltipContent>
                          </Tooltip>

                          {/* Pin Button */}
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  aria-label={
                                    resume.is_pinned
                                      ? `Unpin ${resume.resume_title}`
                                      : `Pin ${resume.resume_title}`
                                  }
                                  className={
                                    resume.is_pinned
                                      ? "text-amber-400 hover:text-amber-300"
                                      : "text-slate-300 hover:text-amber-300"
                                  }
                                  onClick={() => handleTogglePin(resume)}
                                  size="icon-xs"
                                  variant="ghost"
                                >
                                  <Pin
                                    aria-hidden="true"
                                    className={`size-3.5 ${resume.is_pinned ? "fill-current" : ""}`}
                                  />
                                </Button>
                              }
                            />
                            <TooltipContent side="top" sideOffset={6}>
                              {resume.is_pinned ? "Unpin resume" : "Pin resume to top"}
                            </TooltipContent>
                          </Tooltip>

                          {/* Delete Button */}
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  aria-label={`Delete ${resume.resume_title}`}
                                  className="text-slate-300 hover:text-red-400"
                                  onClick={() => setResumeToDelete(resume)}
                                  size="icon-xs"
                                  variant="ghost"
                                >
                                  <Trash2 aria-hidden="true" className="size-3.5" />
                                </Button>
                              }
                            />
                            <TooltipContent side="top" sideOffset={6}>
                              Delete resume
                            </TooltipContent>
                          </Tooltip>
                        </div>
                      </td>
                    </tr>
                  )
                })}

                {visibleResumes.length === 0 && (
                  <tr>
                    <td className="py-8 text-center" colSpan={5}>
                      <EmptyState
                        icon={<FileText aria-hidden="true" className="size-6 text-violet-300" />}
                        title={
                          searchQuery || customStartDate || customEndDate
                            ? "No matching resumes found"
                            : "No resumes saved yet"
                        }
                        description={
                          searchQuery || customStartDate || customEndDate
                            ? "Try adjusting or clearing your search or custom date filter."
                            : "Your analyzed and saved resumes will appear here automatically."
                        }
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>

        {totalPages > 1 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
            <p className="text-xs text-slate-400/70">
              Showing{" "}
              <span className="font-semibold text-white">{startIndex + 1}</span>{" "}
              to{" "}
              <span className="font-semibold text-white">
                {Math.min(startIndex + itemsPerPage, filteredResumes.length)}
              </span>{" "}
              of <span className="font-semibold text-white">{filteredResumes.length}</span>{" "}
              resumes
            </p>
            <nav aria-label="Resume pages" className="flex items-center gap-1.5">
              <Button
                className="border-white/10 bg-white/[0.03] text-slate-200 hover:bg-white/10"
                disabled={page === 1}
                onClick={() => setCurrentPage((current) => current - 1)}
                size="sm"
                variant="outline"
              >
                ← Prev
              </Button>
              {Array.from({ length: totalPages }, (_, index) => index + 1).map(
                (pageNumber) => (
                  <Button
                    aria-current={pageNumber === page ? "page" : undefined}
                    aria-label={`Page ${pageNumber}`}
                    className={
                      pageNumber === page
                        ? "border-0 bg-linear-to-r from-violet-600 to-cyan-500 text-white shadow-md shadow-violet-500/20"
                        : "border-white/10 bg-white/[0.03] text-slate-200 hover:bg-white/10"
                    }
                    key={pageNumber}
                    onClick={() => setCurrentPage(pageNumber)}
                    size="icon"
                    variant="outline"
                  >
                    {pageNumber}
                  </Button>
                )
              )}
              <Button
                className="border-white/10 bg-white/[0.03] text-slate-200 hover:bg-white/10"
                disabled={page === totalPages}
                onClick={() => setCurrentPage((current) => current + 1)}
                size="sm"
                variant="outline"
              >
                Next →
              </Button>
            </nav>
          </div>
        )}
      </section>

      {/* ========================================================
          RESUME PREVIEW & EDIT MODAL
      ======================================================== */}
      {activeModal && (
        <ResumePreviewEditModal
          key={`${activeModal.resume._id}-${activeModal.initialEditing ? "edit" : "view"}`}
          initialData={activeModal.resume}
          initialEditing={activeModal.initialEditing}
          onClose={() => setActiveModal(null)}
          onExport={exportResume}
          onSaved={(updatedResume, isAutoSave) => {
            setResumes((current) =>
              current.map((r) => (r._id === updatedResume._id ? updatedResume : r))
            )
            setActiveModal((prev) =>
              prev ? { ...prev, resume: updatedResume } : null
            )
            if (!isAutoSave) {
              notifyResumesUpdated()
              toast.success(`Resume "${updatedResume.resume_title}" updated successfully!`)
            }
          }}
        />
      )}

      {/* ========================================================
          DELETE CONFIRMATION MODAL
      ======================================================== */}
      {resumeToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07071a]/80 p-4 backdrop-blur-md"
          onClick={(event) => {
            if (event.target === event.currentTarget && !actionLoading) setResumeToDelete(null)
          }}
        >
          <section
            aria-labelledby="delete-resume-title"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-red-500/25 bg-[#0f0e26] p-6 shadow-2xl shadow-black/60"
            role="alertdialog"
          >
            <h2
              className="text-lg font-bold text-white flex items-center gap-2"
              id="delete-resume-title"
            >
              <Trash2 className="size-5 text-red-400" /> Delete resume?
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              Are you sure you want to delete{" "}
              <span className="font-semibold text-violet-300">
                “{resumeToDelete.resume_title}”
              </span>
              ? This resume will be permanently removed from your account.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button
                className="border-white/10 text-slate-200"
                disabled={actionLoading}
                onClick={() => setResumeToDelete(null)}
                variant="outline"
              >
                Cancel
              </Button>
              <Button
                className="bg-red-500 text-white hover:bg-red-600 font-semibold"
                disabled={actionLoading}
                onClick={confirmDelete}
              >
                {actionLoading ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <>
                    <Trash2 className="mr-1.5 size-4" />
                    Delete resume
                  </>
                )}
              </Button>
            </div>
          </section>
        </div>
      )}
    </>
  )
}

// ========================================================================
// UNIFIED RESUME PREVIEW & EDIT MODAL
// ========================================================================
interface ResumePreviewEditModalProps {
  initialData: ResumeData
  initialEditing: boolean
  onClose: () => void
  onSaved: (resume: ResumeData, isAutoSave?: boolean) => void
  onExport: (
    resume: ResumeData,
    format: "pdf" | "docx" | "txt",
    templateDocOverride?: ResumeDocument | null
  ) => void
}

const EXPORT_FORMAT_OPTIONS = [
  {
    id: "pdf" as const,
    label: "PDF Document",
    ext: ".pdf",
    desc: "Print-ready PDF document",
    badgeClass: "bg-rose-500/20 text-rose-300 border-rose-400/30",
    extClass: "text-rose-400",
  },
  {
    id: "docx" as const,
    label: "Microsoft Word",
    ext: ".docx",
    desc: "Editable DOCX file for Word",
    badgeClass: "bg-sky-500/20 text-sky-300 border-sky-400/30",
    extClass: "text-sky-400",
  },
  {
    id: "txt" as const,
    label: "Plain Text",
    ext: ".txt",
    desc: "Clean text file for ATS",
    badgeClass: "bg-violet-500/20 text-violet-300 border-violet-400/30",
    extClass: "text-violet-400",
  },
]

function resumeDataToParsedRecord(data: ResumeData): ParsedResumeRecord {
  const pd = data.parsed_data || undefined
  return {
    _id: data._id,
    selected_template_id: data.selected_template_id || "",
    resume_title: data.resume_title,
    file_name: data.file_name,
    candidate_name: data.candidate_name || data.personal_details?.full_name || "",
    job_title: data.job_title || pd?.job_title || "",
    contact_info: data.contact_info || pd?.contact_info || "",
    personal_details: data.personal_details || pd?.personal_details,
    resume_summary: data.resume_summary || pd?.summary || "",
    skills: data.skills && data.skills.length > 0 ? data.skills : pd?.skills || [],
    work_experience:
      data.work_experience && data.work_experience.length > 0
        ? data.work_experience
        : pd?.work_experience || [],
    projects:
      data.projects && data.projects.length > 0 ? data.projects : pd?.projects || [],
    education:
      data.education && data.education.length > 0 ? data.education : pd?.education || [],
    certifications:
      data.certifications && data.certifications.length > 0
        ? data.certifications
        : pd?.certifications || [],
    achievements:
      data.achievements && data.achievements.length > 0
        ? data.achievements
        : pd?.achievements || [],
    resume_sections: data.resume_sections || [],
    parsed_data: pd
      ? {
          ...pd,
          personal_details: pd.personal_details || data.personal_details,
          contact_info: pd.contact_info || data.contact_info,
          job_title: pd.job_title || data.job_title,
          summary: pd.summary ?? data.resume_summary,
          skills: pd.skills || data.skills,
        }
      : {
          personal_details: data.personal_details,
          contact_info: data.contact_info,
          job_title: data.job_title,
          summary: data.resume_summary,
          skills: data.skills,
        },
  }
}

function applyParsedRecordToResumeData(
  base: ResumeData,
  record: ParsedResumeRecord,
  nextTitle?: string
): ResumeData {
  const pd = record.parsed_data || undefined
  return {
    ...base,
    resume_title: (nextTitle ?? record.resume_title ?? base.resume_title) || "Untitled Resume",
    selected_template_id:
      record.selected_template_id ?? base.selected_template_id ?? "",
    candidate_name:
      record.candidate_name ?? record.personal_details?.full_name ?? base.candidate_name,
    job_title: record.job_title ?? pd?.job_title ?? base.job_title,
    contact_info: record.contact_info ?? pd?.contact_info ?? base.contact_info,
    personal_details: record.personal_details ?? pd?.personal_details ?? base.personal_details,
    resume_summary: record.resume_summary ?? pd?.summary ?? "",
    skills: record.skills ?? pd?.skills ?? [],
    work_experience: (record.work_experience ?? pd?.work_experience ?? []) as WorkExperienceItem[],
    projects: (record.projects ?? pd?.projects ?? []) as ProjectItem[],
    education: (record.education ?? pd?.education ?? []) as EducationItem[],
    certifications: (record.certifications ?? pd?.certifications ?? []) as CertificationItem[],
    achievements: record.achievements ?? pd?.achievements ?? [],
    resume_sections: (record.resume_sections ?? base.resume_sections ?? []) as ResumeSectionItem[],
    parsed_data: pd
      ? ({
          ...pd,
          skill_categories: pd.skill_categories,
          additional_sections: pd.additional_sections,
        } as ResumeData["parsed_data"])
      : base.parsed_data,
  }
}

const ResumePreviewEditModal = memo(function ResumePreviewEditModal({
  initialData,
  initialEditing,
  onClose,
  onSaved,
  onExport,
}: ResumePreviewEditModalProps) {
  const initialRecord = useMemo(
    () => resumeDataToParsedRecord(initialData),
    [initialData]
  )
  const [isEditing, setIsEditing] = useState(initialEditing)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [dbSaveState, setDbSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle")
  const [formError, setFormError] = useState("")
  const [exportFormat, setExportFormat] = useState<"pdf" | "docx" | "txt">("pdf")
  const [formatMenuOpen, setFormatMenuOpen] = useState(false)
  const [resumeTitle, setResumeTitle] = useState(initialData.resume_title || "")
  const [draftRecord, setDraftRecord] = useState<ParsedResumeRecord>(initialRecord)
  const [sectionOrder, setSectionOrder] = useState<string[]>(() =>
    getVisibleSectionKeys(initialRecord, initialRecord.parsed_data?.section_order)
  )

  const draftRecordRef = useRef<ParsedResumeRecord>(draftRecord)
  const sectionOrderRef = useRef<string[]>(sectionOrder)
  const resumeTitleRef = useRef<string>(resumeTitle)
  const activeTemplateDocRef = useRef<ResumeDocument | null>(null)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hasUnsavedChangesRef = useRef<boolean>(false)
  const persistChangesRef = useRef<(isAutoSave?: boolean, skipBlur?: boolean) => Promise<ResumeData | null>>(
    async () => null
  )

  useEffect(() => {
    draftRecordRef.current = draftRecord
    sectionOrderRef.current = sectionOrder
    resumeTitleRef.current = resumeTitle
  }, [draftRecord, sectionOrder, resumeTitle])

  const persistChanges = useCallback(
    async (isAutoSave = false, skipBlur = false): Promise<ResumeData | null> => {
      if (
        !skipBlur &&
        typeof document !== "undefined" &&
        document.activeElement instanceof HTMLElement
      ) {
        document.activeElement.blur()
        await new Promise((r) => setTimeout(r, 0))
      }

      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current)
        saveTimerRef.current = null
      }

      const trimmedTitle =
        resumeTitleRef.current.trim() || initialData.resume_title || "Untitled Resume"
      const latestRecord = draftRecordRef.current

      if (!isAutoSave) setSubmitting(true)
      setDbSaveState("saving")
      setFormError("")

      try {
        const orderedSections = buildOrderedSectionsFromRecord(
          latestRecord,
          sectionOrderRef.current
        )
        const payload: Record<string, unknown> = {
          resume_title: trimmedTitle,
          candidate_name:
            latestRecord.candidate_name ?? latestRecord.personal_details?.full_name ?? "",
          job_title: latestRecord.job_title ?? latestRecord.parsed_data?.job_title ?? "",
          contact_info:
            latestRecord.contact_info ?? latestRecord.parsed_data?.contact_info ?? "",
          personal_details:
            latestRecord.personal_details ?? latestRecord.parsed_data?.personal_details,
          resume_summary:
            latestRecord.resume_summary ?? latestRecord.parsed_data?.summary ?? "",
          skills: latestRecord.skills ?? latestRecord.parsed_data?.skills ?? [],
          work_experience:
            latestRecord.work_experience ?? latestRecord.parsed_data?.work_experience ?? [],
          education: latestRecord.education ?? latestRecord.parsed_data?.education ?? [],
          projects: latestRecord.projects ?? latestRecord.parsed_data?.projects ?? [],
          certifications:
            latestRecord.certifications ?? latestRecord.parsed_data?.certifications ?? [],
          achievements:
            latestRecord.achievements ?? latestRecord.parsed_data?.achievements ?? [],
          resume_sections:
            orderedSections.length > 0 ? orderedSections : latestRecord.resume_sections,
          parsed_data: latestRecord.parsed_data,
          selected_template_id:
            latestRecord.selected_template_id || initialData.selected_template_id || "",
          skipValidation: true,
        }

        const res = await api.put(`/resume/${initialData._id}`, payload)
        if (res.data?.success && res.data.data) {
          if (draftRecordRef.current === latestRecord) {
            hasUnsavedChangesRef.current = false
            setHasUnsavedChanges(false)
          }
          setDbSaveState("saved")
          clearResumeListCache()
          clearLatestAiAnalysisCache()
          onSaved(res.data.data, isAutoSave)
          return res.data.data
        }
        setDbSaveState("error")
        setFormError(res.data?.message || "Failed to save resume.")
        return null
      } catch (err: any) {
        const msg =
          err.response?.data?.message || err.message || "An error occurred while saving."
        setDbSaveState("error")
        setFormError(msg)
        toast.error(msg)
        return null
      } finally {
        if (!isAutoSave) setSubmitting(false)
      }
    },
    [initialData._id, initialData.resume_title, initialData.selected_template_id, onSaved]
  )

  useEffect(() => {
    persistChangesRef.current = persistChanges
  }, [persistChanges])

  const scheduleAutoSave = useCallback(() => {
    hasUnsavedChangesRef.current = true
    setHasUnsavedChanges(true)
    setFormError("")
    setDbSaveState("saving")

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
    }
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null
      void persistChangesRef.current(true, true)
    }, 500)
  }, [])

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current)
        saveTimerRef.current = null
      }
      if (hasUnsavedChangesRef.current) {
        void persistChangesRef.current(true, true)
      }
    }
  }, [])

  const handleClose = async () => {
    if (submitting) return
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
      await new Promise((r) => setTimeout(r, 0))
    }
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
    if (hasUnsavedChangesRef.current) {
      await persistChanges(true, true)
    }
    onClose()
  }

  const handleStructuredResumeChange = useCallback(
    (updated: ParsedResumeRecord) => {
      const nextOrder = getVisibleSectionKeys(updated, sectionOrderRef.current)
      draftRecordRef.current = updated
      sectionOrderRef.current = nextOrder
      setDraftRecord(updated)
      setSectionOrder(nextOrder)
      scheduleAutoSave()
    },
    [scheduleAutoSave]
  )

  const handleMoveStructuredSection = useCallback(
    (sectionKey: string, direction: "up" | "down") => {
      const currentRecord = draftRecordRef.current
      const nextOrder = computeMovedSectionOrder(
        currentRecord,
        sectionOrderRef.current,
        sectionKey,
        direction
      )
      if (!nextOrder) return
      const nextRecord = attachSectionOrderToRecord(currentRecord, nextOrder)
      draftRecordRef.current = nextRecord
      sectionOrderRef.current = nextOrder
      setSectionOrder(nextOrder)
      setDraftRecord(nextRecord)
      scheduleAutoSave()
    },
    [scheduleAutoSave]
  )

  const handleRemoveStructuredSection = useCallback(
    (sectionKey: string, sectionTitle: string) => {
      const currentRecord = draftRecordRef.current
      if (!confirm(`Remove "${sectionTitle}" section?`)) return
      const stripped = stripSectionKeyFromRecord(currentRecord, sectionKey)
      const nextOrder = getVisibleSectionKeys(
        stripped,
        sectionOrderRef.current.filter((k) => k !== sectionKey)
      )
      const nextRecord = attachSectionOrderToRecord(stripped, nextOrder)
      draftRecordRef.current = nextRecord
      sectionOrderRef.current = nextOrder
      setSectionOrder(nextOrder)
      setDraftRecord(nextRecord)
      scheduleAutoSave()
      toast.info(`Removed "${sectionTitle}" section.`)
    },
    [scheduleAutoSave]
  )

  const handleAddSection = useCallback(() => {
    const currentRecord = draftRecordRef.current
    const appended = appendAdditionalSectionToRecord(currentRecord)
    const nextOrder = getVisibleSectionKeys(appended, sectionOrderRef.current)
    const nextRecord = attachSectionOrderToRecord(appended, nextOrder)
    draftRecordRef.current = nextRecord
    sectionOrderRef.current = nextOrder
    setSectionOrder(nextOrder)
    setDraftRecord(nextRecord)
    scheduleAutoSave()
    toast.info("Added new section to your resume.")
  }, [scheduleAutoSave])

  const handleSaveAndExport = async () => {
    if (isEditing || hasUnsavedChanges || hasUnsavedChangesRef.current) {
      const saved = await persistChanges(false, false)
      if (!saved) return
      setIsEditing(false)
      onExport(saved, exportFormat, activeTemplateDocRef.current)
      return
    }
    const currentDraft = applyParsedRecordToResumeData(
      initialData,
      draftRecordRef.current,
      resumeTitle.trim()
    )
    onExport(currentDraft, exportFormat, activeTemplateDocRef.current)
  }

  const activeTemplateId =
    draftRecord.selected_template_id ||
    initialData.selected_template_id ||
    DEFAULT_TEMPLATE_ID

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#07071a]/80 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) void handleClose()
      }}
    >
      <section
        aria-labelledby="resume-modal-title"
        aria-modal="true"
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#12112b] shadow-2xl shadow-black/70"
        role="dialog"
      >
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <FileText aria-hidden="true" className="size-4 shrink-0 text-slate-300" />
            {isEditing ? (
              <div className="w-full max-w-sm">
                <input
                  aria-label="Resume title"
                  type="text"
                  value={resumeTitle}
                  onChange={(e) => {
                    const nextVal = e.target.value
                    resumeTitleRef.current = nextVal
                    setResumeTitle(nextVal)
                    scheduleAutoSave()
                  }}
                  placeholder="Untitled Resume"
                  className="w-full rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-sm font-bold text-white outline-none transition focus:border-violet-400"
                />
              </div>
            ) : (
              <h2
                className="truncate text-sm font-bold text-white sm:text-base"
                id="resume-modal-title"
              >
                {resumeTitle || initialData.resume_title || "Untitled Resume"}
              </h2>
            )}
            {dbSaveState === "saving" && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
                <Loader2 className="h-2.5 w-2.5 animate-spin" />
                Saving...
              </span>
            )}
            {dbSaveState === "saved" && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                <CheckCircle2 className="h-2.5 w-2.5" />
                Saved
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={async () => {
                setFormatMenuOpen(false)
                if (isEditing && hasUnsavedChangesRef.current) {
                  await persistChanges(true, false)
                }
                setIsEditing((prev) => !prev)
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition ${
                isEditing
                  ? "border-violet-400/40 bg-violet-600/35 text-violet-100 hover:bg-violet-600/45"
                  : "border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/10"
              }`}
            >
              {isEditing ? (
                <>
                  <Eye aria-hidden="true" className="size-3.5" />
                  Switch to View Mode
                </>
              ) : (
                <>
                  <FilePenLine aria-hidden="true" className="size-3.5" />
                  Enable Editing
                </>
              )}
            </button>
            <Button
              aria-label="Close resume modal"
              className="text-slate-300 hover:text-white"
              disabled={submitting}
              onClick={() => void handleClose()}
              size="icon-sm"
              variant="ghost"
            >
              <X aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </div>

    

        {formError && (
          <div className="mx-6 mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            {formError}
          </div>
        )}

        {/* Scrollable Template Document Container (View & Inline Edit in Selected Template) */}
        <div className="custom-scrollbar flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          <TemplateResumePreview
            resume={draftRecord}
            templateId={activeTemplateId}
            sectionOrder={sectionOrder}
            editable={isEditing}
            hideTemplateMeta
            disableValidation
            onResumeChange={handleStructuredResumeChange}
            onDocChange={(doc) => {
              activeTemplateDocRef.current = doc
            }}
            onMoveSection={handleMoveStructuredSection}
            onRemoveSection={handleRemoveStructuredSection}
          />

          {isEditing && (
            <button
              type="button"
              onClick={handleAddSection}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                padding: "12px 18px",
                borderRadius: 10,
                border: "1px dashed rgba(124, 58, 237, 0.45)",
                background: "rgba(124, 58, 237, 0.05)",
                color: "#c4b5fd",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.2s ease",
                marginTop: 14,
                marginBottom: 8,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "rgba(124, 58, 237, 0.14)"
                e.currentTarget.style.borderColor = "rgba(124, 58, 237, 0.75)"
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "rgba(124, 58, 237, 0.05)"
                e.currentTarget.style.borderColor = "rgba(124, 58, 237, 0.45)"
              }}
            >
              <span style={{ fontSize: 16 }}>+</span>
              <span>Add New Resume Section</span>
            </button>
          )}
        </div>

        {/* Footer with Upward Export Format Selector + Save & Export + Close + Save Changes */}
        <div className="flex flex-col items-stretch justify-between gap-3 border-t border-white/10 px-4 py-4 sm:flex-row sm:flex-wrap sm:items-center sm:px-6">
          <div className="relative flex flex-wrap items-center gap-2.5">
            {formatMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setFormatMenuOpen(false)}
                />
                <div className="absolute bottom-[calc(100%+10px)] left-0 z-20 w-64 rounded-2xl border border-violet-500/35 bg-[#12112b] p-2 shadow-2xl shadow-black/80">
                  <div className="px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Select Export Format
                  </div>
                  <div className="space-y-1">
                    {EXPORT_FORMAT_OPTIONS.map((opt) => {
                      const isSelected = exportFormat === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setExportFormat(opt.id)
                            setFormatMenuOpen(false)
                          }}
                          className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition ${
                            isSelected
                              ? "border-violet-500/40 bg-violet-500/20"
                              : "border-transparent hover:bg-white/[0.05]"
                          }`}
                        >
                          <span
                            className={`flex size-8 shrink-0 items-center justify-center rounded-lg border ${opt.badgeClass}`}
                          >
                            <FileText aria-hidden="true" className="size-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                              {opt.label}
                              <span className={`font-mono text-[10px] ${opt.extClass}`}>
                                {opt.ext}
                              </span>
                            </span>
                            <span className="block truncate text-[10px] text-slate-400">
                              {opt.desc}
                            </span>
                          </span>
                          {isSelected && (
                            <Check
                              aria-hidden="true"
                              className="size-3.5 shrink-0 text-emerald-400"
                            />
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={() => setFormatMenuOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
            >
              <FileText aria-hidden="true" className="size-3.5 text-slate-300" />
              <span className="font-mono">{exportFormat.toUpperCase()}</span>
              <ChevronUp
                aria-hidden="true"
                className={`size-3.5 text-slate-400 transition-transform ${
                  formatMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={handleSaveAndExport}
              className="inline-flex items-center gap-2 rounded-xl bg-linear-to-r from-violet-600 to-cyan-500 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-violet-500/25 transition hover:brightness-110 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
              ) : (
                <Save aria-hidden="true" className="size-3.5" />
              )}
              <span>
                {submitting
                  ? "Saving..."
                  : `Save & Export (${exportFormat.toUpperCase()})`}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              className="border-white/15 bg-white/[0.04] text-slate-200 hover:bg-white/10"
              disabled={submitting}
              onClick={() => void handleClose()}
              variant="outline"
            >
              Close
            </Button>
          </div>
        </div>
      </section>
    </div>
  )
})
