"use client"

import {
  Check,
  ChevronUp,
  Download,
  Eye,
  FilePenLine,
  FileText,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Pin,
  Save,
  Trash2,
  X,
} from "lucide-react"
import { useEffect, useRef, useState, useMemo, useDeferredValue, memo } from "react"
import { toast } from "sonner"
import api from "@/lib/axios"
import { fetchUserResumesApi } from "@/services/resumeService"
import type { ExportSection } from "@/utils/resumeExport"
import { validateModalResumeFields } from "@/utils/resumeValidation"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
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
    skill_categories?: Array<{ category?: string; items?: string[] }>
    additional_sections?: Array<{ title?: string; content?: string }>
  } | null
  job_description_raw?: string
  resume_raw_text?: string
  ats_score?: number
  is_pinned?: boolean
  file_name?: string
  createdAt?: string
  updatedAt?: string
}

const itemsPerPage = 4

export function ResumeTable() {
  const [resumes, setResumes] = useState<ResumeData[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [currentPage, setCurrentPage] = useState(1)

  // Modals state
  const [activeModal, setActiveModal] = useState<{
    resume: ResumeData
    initialEditing: boolean
  } | null>(null)
  const [resumeToDelete, setResumeToDelete] = useState<ResumeData | null>(null)
  const [actionLoading, setActionLoading] = useState(false)

  const fetchResumes = async () => {
    try {
      setLoading(true)
      const list = await fetchUserResumesApi<ResumeData>()
      setResumes(list)
    } catch (err) {
      console.error("Failed to fetch resumes:", err)
      setResumes([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchResumes()
    const handleUpdated = () => {
      fetchResumes()
    }
    window.addEventListener("jobprep_resumes_updated", handleUpdated)
    return () => {
      window.removeEventListener("jobprep_resumes_updated", handleUpdated)
    }
  }, [])

  const deferredSearchQuery = useDeferredValue(searchQuery)

  // Filtered resumes based on search query
  const filteredResumes = useMemo(() => {
    if (!deferredSearchQuery.trim()) return resumes
    const query = deferredSearchQuery.toLowerCase().trim()
    return resumes.filter((r) => {
      const title = (r.resume_title || "").toLowerCase()
      const job = (r.job_title || "").toLowerCase()
      const candidate = (r.candidate_name || "").toLowerCase()
      const company = (r.latest_company_name || "").toLowerCase()
      const skillsStr = (r.skills || []).join(" ").toLowerCase()
      return (
        title.includes(query) ||
        job.includes(query) ||
        candidate.includes(query) ||
        company.includes(query) ||
        skillsStr.includes(query)
      )
    })
  }, [resumes, deferredSearchQuery])

  const totalPages = Math.ceil(filteredResumes.length / itemsPerPage)
  const page = Math.min(currentPage, Math.max(totalPages, 1))
  const startIndex = (page - 1) * itemsPerPage
  const visibleResumes = filteredResumes.slice(startIndex, startIndex + itemsPerPage)

  const notifyResumesUpdated = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("jobprep_resumes_updated"))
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
    format: "pdf" | "docx" | "txt" = "txt"
  ) => {
    const safeTitle = (resume.resume_title || "Resume").replace(/[^a-z0-9_-]+/gi, "_")
    const candidateHeading = resume.candidate_name || resume.resume_title || "Resume"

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

          <div className="flex w-full items-center gap-2 sm:w-auto">
            {/* Search input */}
            <div className="w-full sm:w-50">
              <SearchInput
                placeholder="Search resumes..."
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
                  <th className="w-px whitespace-nowrap px-3 py-3 text-right">Created</th>
                  <th className="w-px whitespace-nowrap px-3 py-3 text-right">
                    Last edit <span aria-hidden="true">↓</span>
                  </th>
                  <th className="w-px whitespace-nowrap px-3 py-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleResumes.map((resume) => {
                  const createdDate = resume.createdAt
                    ? new Date(resume.createdAt).toLocaleDateString()
                    : "Recent"
                  const updatedDate = resume.updatedAt
                    ? new Date(resume.updatedAt).toLocaleDateString()
                    : "Latest"

                  return (
                    <tr
                      className="border-b border-white/5 transition-colors hover:bg-white/[0.03]"
                      key={resume._id}
                    >
                      <td className="px-3 py-3.5 text-[13px] font-medium text-white">
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <button
                                className="flex max-w-full items-center gap-2 text-left text-violet-300 hover:text-violet-200 hover:underline"
                                onClick={() => setActiveModal({ resume, initialEditing: false })}
                                type="button"
                              >
                                <FileText
                                  aria-hidden="true"
                                  className="size-4 shrink-0 text-slate-300/80"
                                />
                                <span className="truncate">{resume.resume_title || "Untitled Resume"}</span>
                                {resume.is_pinned && (
                                  <Pin className="size-3 shrink-0 fill-amber-400 text-amber-400" />
                                )}
                              </button>
                            }
                          />
                          <TooltipContent side="top" sideOffset={6}>
                            {`Preview ${resume.resume_title || "Untitled Resume"}`}
                          </TooltipContent>
                        </Tooltip>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs text-slate-400">
                        {createdDate}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 text-right text-xs text-slate-400">
                        {updatedDate}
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
                                  onClick={() => setActiveModal({ resume, initialEditing: true })}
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
                    <td className="py-8 text-center" colSpan={4}>
                      <EmptyState
                        icon={<FileText aria-hidden="true" className="size-6 text-violet-300" />}
                        title={searchQuery ? "No matching resumes found" : "No resumes saved yet"}
                        description={
                          searchQuery
                            ? `Try clearing your search term "${searchQuery}"`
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
          onSaved={(updatedResume) => {
            setResumes((current) =>
              current.map((r) => (r._id === updatedResume._id ? updatedResume : r))
            )
            setActiveModal((prev) =>
              prev ? { ...prev, resume: updatedResume } : null
            )
            notifyResumesUpdated()
            toast.success(`Resume "${updatedResume.resume_title}" updated successfully!`)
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
  onSaved: (resume: ResumeData) => void
  onExport: (resume: ResumeData, format: "pdf" | "docx" | "txt") => void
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

const inlineDocInputClass =
  "w-full rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 -mx-1.5 text-white outline-none transition hover:border-dashed hover:border-violet-400/40 focus:border-dashed focus:border-violet-400/60 focus:bg-white/[0.02]"

function AutoResizeTextarea({
  value,
  onChange,
  placeholder,
  title,
  className,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  title?: string
  className?: string
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${el.scrollHeight}px`
  }, [value])

  return (
    <textarea
      ref={ref}
      rows={1}
      title={title}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`${className || ""} overflow-hidden resize-none`}
    />
  )
}

function renderContactItem(part: string, idx: number) {
  const trimmed = part.trim()
  if (!trimmed) return null
  const isEmail = /@/.test(trimmed)
  const isPhone = /\+?\d[\d\s()-]{6,}/.test(trimmed) && !/@/.test(trimmed) && !/^https?:/i.test(trimmed)
  const isUrl = /^https?:\/\//i.test(trimmed) || /linkedin\.com|github\.com/i.test(trimmed)
  const Icon = isEmail ? Mail : isPhone ? Phone : isUrl ? Globe : MapPin
  const iconColor = isEmail
    ? "text-violet-400"
    : isPhone
    ? "text-rose-400"
    : isUrl
    ? "text-cyan-400"
    : "text-amber-400"

  return (
    <span key={idx} className="inline-flex items-center gap-1.5 text-xs text-slate-300">
      <Icon aria-hidden="true" className={`size-3.5 shrink-0 ${iconColor}`} />
      <span>{trimmed}</span>
    </span>
  )
}

const ResumePreviewEditModal = memo(function ResumePreviewEditModal({
  initialData,
  initialEditing,
  onClose,
  onSaved,
  onExport,
}: ResumePreviewEditModalProps) {
  const [isEditing, setIsEditing] = useState(initialEditing)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState("")
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [exportFormat, setExportFormat] = useState<"pdf" | "docx" | "txt">("pdf")
  const [formatMenuOpen, setFormatMenuOpen] = useState(false)

  // Editable resume fields
  const [resumeTitle, setResumeTitle] = useState(initialData.resume_title || "")
  const [candidateName, setCandidateName] = useState(initialData.candidate_name || "")
  const [contactInfo, setContactInfo] = useState(initialData.contact_info || "")
  const [jobTitle, setJobTitle] = useState(initialData.job_title || "")
  const [summary, setSummary] = useState(initialData.resume_summary || "")
  const [skillsText, setSkillsText] = useState((initialData.skills || []).join(", "))

  const [workExperiences, setWorkExperiences] = useState<WorkExperienceItem[]>(
    initialData.work_experience && initialData.work_experience.length > 0
      ? initialData.work_experience
      : []
  )
  const [educations, setEducations] = useState<EducationItem[]>(
    initialData.education && initialData.education.length > 0 ? initialData.education : []
  )
  const [projects, setProjects] = useState<ProjectItem[]>(
    initialData.projects && initialData.projects.length > 0 ? initialData.projects : []
  )
  const [certifications, setCertifications] = useState<CertificationItem[]>(
    initialData.certifications && initialData.certifications.length > 0
      ? initialData.certifications
      : []
  )
  const [achievementsText, setAchievementsText] = useState(
    (initialData.achievements || []).join("\n")
  )
  const [resumeSections, setResumeSections] = useState<ResumeSectionItem[]>(
    initialData.resume_sections && initialData.resume_sections.length > 0
      ? initialData.resume_sections
      : []
  )

  const markDirty = (clearFieldKey?: string) => {
    if (!hasUnsavedChanges) setHasUnsavedChanges(true)
    if (formError) setFormError("")
    if (clearFieldKey && fieldErrors[clearFieldKey]) {
      setFieldErrors((prev) => {
        const next = { ...prev }
        delete next[clearFieldKey]
        return next
      })
    }
  }

  const buildDraftResume = (): ResumeData => {
    const skillsArray = skillsText
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean)

    const achievementsArray = achievementsText
      .split(/\r?\n/)
      .map((a) => a.replace(/^[•\-\*]\s*/, "").trim())
      .filter(Boolean)

    return {
      ...initialData,
      resume_title: resumeTitle.trim() || initialData.resume_title || "Untitled Resume",
      candidate_name: candidateName.trim(),
      contact_info: contactInfo.trim(),
      job_title: jobTitle.trim(),
      resume_summary: summary.trim(),
      skills: skillsArray,
      work_experience: workExperiences.filter((w) => w.company.trim() || w.position.trim()),
      education: educations.filter((edu) => edu.degree.trim() || edu.institution.trim()),
      projects: projects.filter((p) => p.name.trim()),
      certifications: certifications.filter((c) => c.name.trim()),
      achievements: achievementsArray,
      resume_sections: resumeSections.filter((s) => s.title.trim() || s.content.trim()),
    }
  }

  const persistChanges = async (): Promise<ResumeData | null> => {
    const validation = validateModalResumeFields({
      resumeTitle,
      candidateName,
      jobTitle,
      contactInfo,
      contactParts,
      summary,
      skillsText,
      workExperiences,
      educations,
      projects,
      certifications,
      achievementsText,
      resumeSections,
    })

    if (!validation.isValid) {
      setFieldErrors(validation.fieldErrors)
      setFormError(validation.errors[0].message)
      toast.error(validation.errors[0].message)
      return null
    }

    setFieldErrors({})
    setSubmitting(true)
    setFormError("")

    try {
      const draft = buildDraftResume()
      const payload: Record<string, unknown> = {
        resume_title: draft.resume_title,
        candidate_name: draft.candidate_name,
        contact_info: draft.contact_info,
        job_title: draft.job_title || "",
        latest_company_name: draft.latest_company_name,
        total_experience: draft.total_experience,
        resume_summary: draft.resume_summary,
        skills: draft.skills,
        work_experience: draft.work_experience,
        education: draft.education,
        projects: draft.projects,
        certifications: draft.certifications,
        achievements: draft.achievements,
      }

      if ((draft.work_experience?.length || 0) === 0 && draft.resume_sections?.length) {
        payload.resume_sections = draft.resume_sections
      }

      const res = await api.put(`/resume/${initialData._id}`, payload)
      if (res.data?.success && res.data.data) {
        setHasUnsavedChanges(false)
        setFieldErrors({})
        onSaved(res.data.data)
        return res.data.data
      }
      setFormError(res.data?.message || "Failed to save resume.")
      return null
    } catch (err: any) {
      const msg =
        err.response?.data?.message || err.message || "An error occurred while saving."
      setFormError(msg)
      toast.error(msg)
      return null
    } finally {
      setSubmitting(false)
    }
  }

  const handleSaveAndExport = async () => {
    if (isEditing || hasUnsavedChanges) {
      const saved = await persistChanges()
      if (!saved) return
      setIsEditing(false)
      onExport(saved, exportFormat)
      return
    }
    onExport(buildDraftResume(), exportFormat)
  }

  const currentSkills = skillsText
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean)

  const currentAchievements = achievementsText
    .split(/\r?\n/)
    .map((a) => a.replace(/^[•\-\*]\s*/, "").trim())
    .filter(Boolean)

  const contactParts = contactInfo
    ? contactInfo
        .split(/\s*[·|]\s*/)
        .map((s) => s.trim())
        .filter(Boolean)
    : []

  const knownStructuredTitles = new Set([
    "professional summary",
    "summary",
    "work experience",
    "skills",
    "key skills",
    "technical skills",
    "projects",
    "education",
    "certifications",
    "achievements & awards",
    "achievements",
  ])

  const extraSections = resumeSections.filter((sec) => {
    if (sec.isHeader || (!sec.title?.trim() && !sec.content?.trim())) return false
    if (workExperiences.length === 0) return true
    const lowerTitle = (sec.title || "").trim().toLowerCase()
    return !knownStructuredTitles.has(lowerTitle)
  })

  const showFallbackSections = extraSections.length > 0

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#07071a]/80 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose()
      }}
    >
      <section
        aria-labelledby="resume-modal-title"
        aria-modal="true"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#12112b] shadow-2xl shadow-black/70"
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
                    setResumeTitle(e.target.value)
                    markDirty("resumeTitle")
                  }}
                  placeholder="Untitled Resume"
                  className={`w-full rounded-lg border bg-white/[0.04] px-3 py-1.5 text-sm font-bold text-white outline-none transition focus:border-violet-400 ${
                    fieldErrors.resumeTitle ? "border-rose-500/70" : "border-white/15"
                  }`}
                />
                {fieldErrors.resumeTitle && (
                  <p className="mt-1 text-[11px] text-rose-300">{fieldErrors.resumeTitle}</p>
                )}
              </div>
            ) : (
              <h2
                className="truncate text-sm font-bold text-white sm:text-base"
                id="resume-modal-title"
              >
                {resumeTitle || initialData.resume_title || "Untitled Resume"}
              </h2>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setFormatMenuOpen(false)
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
              onClick={onClose}
              size="icon-sm"
              variant="ghost"
            >
              <X aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </div>

        {/* Mode Indicator Banner */}
        <div className="flex justify-center px-6 pt-4">
          {isEditing ? (
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-500/15 px-4 py-1.5 text-center text-xs text-violet-200">
              <FilePenLine aria-hidden="true" className="size-3.5 shrink-0 text-violet-300" />
              <span>
                Edit Mode Enabled: Click any text directly inside the resume to edit inline
              </span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-center text-xs text-emerald-300">
              <Eye aria-hidden="true" className="size-3.5 shrink-0 text-emerald-400" />
              <span>
                View-Only Mode: Previewing resume. Click &quot;Enable Editing&quot; to make changes.
              </span>
            </div>
          )}
        </div>

        {formError && (
          <div className="mx-6 mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            {formError}
          </div>
        )}

        {/* Scrollable Document Container (Unified View & Seamless Inline Edit UI) */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          <div className="space-y-6 rounded-2xl border border-white/10 bg-[#0d0c24] p-4 sm:p-8">
            {/* Candidate Header Block */}
            <div>
              {isEditing ? (
                <div className="space-y-1">
                  <input
                    aria-label="Candidate name"
                    title="Click to edit Candidate Name"
                    type="text"
                    value={candidateName}
                    onChange={(e) => {
                      setCandidateName(e.target.value)
                      markDirty("candidateName")
                    }}
                    placeholder="Candidate Name"
                    className={`${inlineDocInputClass} text-2xl font-extrabold tracking-tight ${
                      fieldErrors.candidateName ? "border-rose-500/60 bg-rose-500/5" : ""
                    }`}
                  />
                  {fieldErrors.candidateName && (
                    <p className="text-[11px] text-rose-300">{fieldErrors.candidateName}</p>
                  )}
                  <input
                    aria-label="Professional title"
                    title="Click to edit Professional Title"
                    type="text"
                    value={jobTitle}
                    onChange={(e) => {
                      setJobTitle(e.target.value)
                      markDirty("jobTitle")
                    }}
                    placeholder="Target Role (e.g. Senior Data Analyst)"
                    className={`${inlineDocInputClass} text-sm font-semibold text-violet-400 ${
                      fieldErrors.jobTitle ? "border-rose-500/60 bg-rose-500/5" : ""
                    }`}
                  />
                  {fieldErrors.jobTitle && (
                    <p className="text-[11px] text-rose-300">{fieldErrors.jobTitle}</p>
                  )}
                  {contactParts.length > 0 ? (
                    <div className="mt-2 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                        {contactParts.map((part, idx) => {
                          const isEmail = /@/.test(part)
                          const isPhone = /\+?\d[\d\s()-]{6,}/.test(part) && !/@/.test(part)
                          const Icon = isEmail ? Mail : isPhone ? Phone : MapPin
                          const iconColor = isEmail
                            ? "text-violet-400"
                            : isPhone
                            ? "text-rose-400"
                            : "text-amber-400"
                          const errKey = `contactPart.${idx}`
                          return (
                            <div key={idx} className="inline-flex flex-col">
                              <div className="inline-flex items-center gap-1.5">
                                <Icon aria-hidden="true" className={`size-3.5 shrink-0 ${iconColor}`} />
                                <input
                                  type="text"
                                  value={part}
                                  onChange={(e) => {
                                    const next = [...contactParts]
                                    next[idx] = e.target.value
                                    setContactInfo(next.filter(Boolean).join(" · "))
                                    markDirty(errKey)
                                  }}
                                  style={{ width: `${Math.max(part.length + 2, 12)}ch` }}
                                  className={`max-w-full rounded border bg-transparent px-1 py-0.5 text-xs text-slate-300 outline-none hover:border-dashed hover:border-violet-400/40 focus:border-dashed focus:border-violet-400/60 ${
                                    fieldErrors[errKey] ? "border-rose-500/70" : "border-transparent"
                                  }`}
                                />
                              </div>
                              {fieldErrors[errKey] && (
                                <span className="text-[10px] text-rose-300">{fieldErrors[errKey]}</span>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2">
                      <div className="flex items-center gap-1.5">
                        <Mail aria-hidden="true" className="size-3.5 shrink-0 text-violet-400" />
                        <input
                          aria-label="Contact info"
                          title="Click to add Contact Info"
                          type="text"
                          value={contactInfo}
                          onChange={(e) => {
                            setContactInfo(e.target.value)
                            markDirty("contactInfo")
                          }}
                          placeholder="email@domain.com · +91 98765 43210 · City, Country"
                          className={`${inlineDocInputClass} text-xs text-slate-300 ${
                            fieldErrors.contactInfo ? "border-rose-500/60" : ""
                          }`}
                        />
                      </div>
                      {fieldErrors.contactInfo && (
                        <p className="mt-1 text-[11px] text-rose-300">{fieldErrors.contactInfo}</p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <h3 className="text-2xl font-extrabold tracking-tight text-white">
                    {candidateName || resumeTitle || "Untitled Resume"}
                  </h3>
                  {jobTitle && (
                    <p className="mt-1 text-sm font-semibold text-violet-400">
                      {jobTitle}
                    </p>
                  )}
                  {contactParts.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5">
                      {contactParts.map((part, idx) => renderContactItem(part, idx))}
                    </div>
                  )}
                </>
              )}
            </div>

            <hr className="border-white/10" />

            {/* Professional Summary */}
            {summary && (
              <div>
                <h4 className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-violet-400">
                  Professional Summary
                </h4>
                {isEditing ? (
                  <div>
                    <AutoResizeTextarea
                      title="Click to edit Professional Summary"
                      value={summary}
                      onChange={(val) => {
                        setSummary(val)
                        markDirty("summary")
                      }}
                      placeholder="Write your professional summary..."
                      className={`${inlineDocInputClass} text-sm leading-relaxed text-slate-300 ${
                        fieldErrors.summary ? "border-rose-500/60" : ""
                      }`}
                    />
                    {fieldErrors.summary && (
                      <p className="mt-1 text-[11px] text-rose-300">{fieldErrors.summary}</p>
                    )}
                  </div>
                ) : (
                  <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">
                    {summary}
                  </p>
                )}
              </div>
            )}

            {/* Work Experience */}
            {workExperiences.length > 0 && (
              <div>
                <h4 className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-violet-400">
                  Work Experience
                </h4>
                <div className="space-y-3">
                  {workExperiences.map((exp, idx) => (
                    <div
                      key={idx}
                      className={
                        isEditing
                          ? "rounded-xl border border-transparent p-2.5 -mx-2.5 transition hover:border-dashed hover:border-violet-400/35 focus-within:border-dashed focus-within:border-violet-400/50 focus-within:bg-white/[0.015]"
                          : "space-y-1"
                      }
                    >
                      {isEditing ? (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-slate-400">•</span>
                            <input
                              type="text"
                              placeholder="Role"
                              value={exp.position}
                              onChange={(e) => {
                                const updated = [...workExperiences]
                                updated[idx] = { ...updated[idx], position: e.target.value }
                                setWorkExperiences(updated)
                                markDirty(`work.${idx}.position`)
                              }}
                              style={{ width: `${Math.max((exp.position || "Role").length + 1, 10)}ch` }}
                              className={`max-w-full rounded border bg-transparent px-1 py-0.5 text-sm font-semibold text-white outline-none hover:border-dashed hover:border-violet-400/40 focus:border-dashed focus:border-violet-400/60 ${
                                fieldErrors[`work.${idx}.position`] ? "border-rose-500/70" : "border-transparent"
                              }`}
                            />
                            <span className="text-slate-400">—</span>
                            <input
                              type="text"
                              placeholder="Company"
                              value={exp.company}
                              onChange={(e) => {
                                const updated = [...workExperiences]
                                updated[idx] = { ...updated[idx], company: e.target.value }
                                setWorkExperiences(updated)
                                markDirty(`work.${idx}.company`)
                              }}
                              style={{ width: `${Math.max((exp.company || "Company").length + 1, 10)}ch` }}
                              className={`max-w-full rounded border bg-transparent px-1 py-0.5 text-sm font-medium text-violet-300 outline-none hover:border-dashed hover:border-violet-400/40 focus:border-dashed focus:border-violet-400/60 ${
                                fieldErrors[`work.${idx}.company`] ? "border-rose-500/70" : "border-transparent"
                              }`}
                            />
                            <input
                              type="text"
                              placeholder="(Duration)"
                              value={exp.duration}
                              onChange={(e) => {
                                const updated = [...workExperiences]
                                updated[idx] = { ...updated[idx], duration: e.target.value }
                                setWorkExperiences(updated)
                                markDirty(`work.${idx}.duration`)
                              }}
                              style={{ width: `${Math.max((exp.duration || "(Duration)").length + 2, 12)}ch` }}
                              className={`max-w-full rounded border bg-transparent px-1 py-0.5 font-mono text-xs text-slate-400 outline-none hover:border-dashed hover:border-violet-400/40 focus:border-dashed focus:border-violet-400/60 ${
                                fieldErrors[`work.${idx}.duration`] ? "border-rose-500/70" : "border-transparent"
                              }`}
                            />
                          </div>
                          {(fieldErrors[`work.${idx}.position`] ||
                            fieldErrors[`work.${idx}.company`] ||
                            fieldErrors[`work.${idx}.duration`]) && (
                            <p className="text-[11px] text-rose-300">
                              {[
                                fieldErrors[`work.${idx}.position`],
                                fieldErrors[`work.${idx}.company`],
                                fieldErrors[`work.${idx}.duration`],
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          )}
                          <AutoResizeTextarea
                            placeholder="- Achievements and responsibilities..."
                            value={exp.description}
                            onChange={(val) => {
                              const updated = [...workExperiences]
                              updated[idx] = { ...updated[idx], description: val }
                              setWorkExperiences(updated)
                              markDirty(`work.${idx}.description`)
                            }}
                            className={`${inlineDocInputClass} text-xs leading-relaxed text-slate-300 ${
                              fieldErrors[`work.${idx}.description`] ? "border-rose-500/60" : ""
                            }`}
                          />
                          {fieldErrors[`work.${idx}.description`] && (
                            <p className="text-[11px] text-rose-300">{fieldErrors[`work.${idx}.description`]}</p>
                          )}
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <p className="text-sm font-semibold text-white">
                              {exp.position}
                              {exp.company && (
                                <span className="font-medium text-violet-300">
                                  {" "}
                                  · {exp.company}
                                </span>
                              )}
                            </p>
                            {exp.duration && (
                              <span className="font-mono text-xs text-slate-400">
                                {exp.duration}
                              </span>
                            )}
                          </div>
                          {exp.description && (
                            <p className="whitespace-pre-line text-xs leading-relaxed text-slate-300">
                              {exp.description}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Technical / Key Skills */}
            {currentSkills.length > 0 && (
              <div>
                <h4 className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-violet-400">
                  Technical Skills
                </h4>
                {isEditing ? (
                  <div>
                    <input
                      type="text"
                      title="Click to edit Skills"
                      value={skillsText}
                      onChange={(e) => {
                        setSkillsText(e.target.value)
                        markDirty("skillsText")
                      }}
                      placeholder="SQL, Python, Power BI, Excel..."
                      className={`${inlineDocInputClass} text-xs text-cyan-200 ${
                        fieldErrors.skillsText ? "border-rose-500/60" : ""
                      }`}
                    />
                    {fieldErrors.skillsText && (
                      <p className="mt-1 text-[11px] text-rose-300">{fieldErrors.skillsText}</p>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {currentSkills.map((skill, idx) => (
                      <span
                        key={idx}
                        className="rounded-md border border-cyan-400/20 bg-cyan-400/10 px-2.5 py-1 text-xs font-medium text-cyan-200"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Projects */}
            {projects.length > 0 && (
              <div>
                <h4 className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-violet-400">
                  Projects
                </h4>
                <div className="space-y-3">
                  {projects.map((proj, idx) => (
                    <div
                      key={idx}
                      className={
                        isEditing
                          ? "space-y-1 rounded-xl border border-transparent p-2.5 -mx-2.5 transition hover:border-dashed hover:border-violet-400/35 focus-within:border-dashed focus-within:border-violet-400/50 focus-within:bg-white/[0.015]"
                          : "space-y-1"
                      }
                    >
                      {isEditing ? (
                        <>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              placeholder="Project Name"
                              value={proj.name}
                              onChange={(e) => {
                                const updated = [...projects]
                                updated[idx] = { ...updated[idx], name: e.target.value }
                                setProjects(updated)
                                markDirty(`project.${idx}.name`)
                              }}
                              className={`${inlineDocInputClass} text-sm font-semibold ${
                                fieldErrors[`project.${idx}.name`] ? "border-rose-500/60" : ""
                              }`}
                            />
                            <input
                              type="text"
                              placeholder="Technologies"
                              value={proj.technologies}
                              onChange={(e) => {
                                const updated = [...projects]
                                updated[idx] = { ...updated[idx], technologies: e.target.value }
                                setProjects(updated)
                                markDirty()
                              }}
                              className={`${inlineDocInputClass} text-xs text-cyan-300`}
                            />
                            <input
                              type="url"
                              placeholder="Project URL (https://...)"
                              value={proj.url || ""}
                              onChange={(e) => {
                                const updated = [...projects]
                                updated[idx] = { ...updated[idx], url: e.target.value }
                                setProjects(updated)
                                markDirty(`project.${idx}.url`)
                              }}
                              className={`${inlineDocInputClass} text-xs text-cyan-300 ${
                                fieldErrors[`project.${idx}.url`] ? "border-rose-500/60" : ""
                              }`}
                            />
                          </div>
                          {(fieldErrors[`project.${idx}.name`] || fieldErrors[`project.${idx}.url`]) && (
                            <p className="text-[11px] text-rose-300">
                              {[fieldErrors[`project.${idx}.name`], fieldErrors[`project.${idx}.url`]]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          )}
                          <AutoResizeTextarea
                            placeholder="Project description..."
                            value={proj.description}
                            onChange={(val) => {
                              const updated = [...projects]
                              updated[idx] = { ...updated[idx], description: val }
                              setProjects(updated)
                              markDirty()
                            }}
                            className={`${inlineDocInputClass} text-xs leading-relaxed text-slate-300`}
                          />
                        </>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-baseline gap-2">
                            <p className="text-sm font-semibold text-white">{proj.name}</p>
                            {proj.url && (
                              <a
                                href={/^https?:\/\//i.test(proj.url) ? proj.url : `https://${proj.url}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-cyan-300 hover:underline break-all"
                              >
                                {proj.url}
                              </a>
                            )}
                          </div>
                          {proj.technologies && (
                            <p className="text-xs text-cyan-300">
                              Tech: {proj.technologies}
                            </p>
                          )}
                          {proj.description && (
                            <p className="whitespace-pre-line text-xs leading-relaxed text-slate-300">
                              {proj.description}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Education */}
            {educations.length > 0 && (
              <div>
                <h4 className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-violet-400">
                  Education
                </h4>
                <div className="space-y-2">
                  {educations.map((edu, idx) =>
                    isEditing ? (
                      <div key={idx} className="space-y-1 rounded-xl border border-transparent p-1.5 -mx-1.5 transition hover:border-dashed hover:border-violet-400/35 focus-within:border-dashed focus-within:border-violet-400/50">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            placeholder="Degree"
                            value={edu.degree}
                            onChange={(e) => {
                              const updated = [...educations]
                              updated[idx] = { ...updated[idx], degree: e.target.value }
                              setEducations(updated)
                              markDirty(`education.${idx}.degree`)
                            }}
                            className={`${inlineDocInputClass} text-sm font-semibold ${
                              fieldErrors[`education.${idx}.degree`] ? "border-rose-500/60" : ""
                            }`}
                          />
                          <input
                            type="text"
                            placeholder="Institution"
                            value={edu.institution}
                            onChange={(e) => {
                              const updated = [...educations]
                              updated[idx] = { ...updated[idx], institution: e.target.value }
                              setEducations(updated)
                              markDirty(`education.${idx}.institution`)
                            }}
                            className={`${inlineDocInputClass} text-xs text-slate-300 ${
                              fieldErrors[`education.${idx}.institution`] ? "border-rose-500/60" : ""
                            }`}
                          />
                          <input
                            type="text"
                            placeholder="Year"
                            value={edu.year}
                            onChange={(e) => {
                              const updated = [...educations]
                              updated[idx] = { ...updated[idx], year: e.target.value }
                              setEducations(updated)
                              markDirty(`education.${idx}.year`)
                            }}
                            className={`${inlineDocInputClass} max-w-[100px] font-mono text-xs text-slate-300 ${
                              fieldErrors[`education.${idx}.year`] ? "border-rose-500/60" : ""
                            }`}
                          />
                        </div>
                        {(fieldErrors[`education.${idx}.degree`] ||
                          fieldErrors[`education.${idx}.institution`] ||
                          fieldErrors[`education.${idx}.year`] ||
                          fieldErrors[`education.${idx}.gpa`]) && (
                          <p className="text-[11px] text-rose-300">
                            {[
                              fieldErrors[`education.${idx}.degree`],
                              fieldErrors[`education.${idx}.institution`],
                              fieldErrors[`education.${idx}.year`],
                              fieldErrors[`education.${idx}.gpa`],
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div
                        key={idx}
                        className="flex flex-wrap items-baseline justify-between gap-2"
                      >
                        <div>
                          <p className="text-sm font-semibold text-white">{edu.degree}</p>
                          {edu.institution && (
                            <p className="text-xs text-slate-400">{edu.institution}</p>
                          )}
                        </div>
                        {edu.year && (
                          <span className="font-mono text-xs text-slate-400">
                            {edu.year}
                          </span>
                        )}
                      </div>
                    )
                  )}
                </div>
              </div>
            )}

            {/* Certifications */}
            {certifications.length > 0 && (
              <div>
                <h4 className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-violet-400">
                  Certifications
                </h4>
                <div className="space-y-2">
                  {certifications.map((cert, idx) =>
                    isEditing ? (
                      <div key={idx} className="space-y-1 rounded-xl border border-transparent p-1.5 -mx-1.5 transition hover:border-dashed hover:border-violet-400/35 focus-within:border-dashed focus-within:border-violet-400/50">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            placeholder="Certification Name"
                            value={cert.name}
                            onChange={(e) => {
                              const updated = [...certifications]
                              updated[idx] = { ...updated[idx], name: e.target.value }
                              setCertifications(updated)
                              markDirty(`cert.${idx}.name`)
                            }}
                            className={`${inlineDocInputClass} text-sm font-semibold ${
                              fieldErrors[`cert.${idx}.name`] ? "border-rose-500/60" : ""
                            }`}
                          />
                          <input
                            type="text"
                            placeholder="Issuer"
                            value={cert.issuer || ""}
                            onChange={(e) => {
                              const updated = [...certifications]
                              updated[idx] = { ...updated[idx], issuer: e.target.value }
                              setCertifications(updated)
                              markDirty()
                            }}
                            className={`${inlineDocInputClass} text-xs text-slate-300`}
                          />
                          <input
                            type="text"
                            placeholder="Date"
                            value={cert.date || ""}
                            onChange={(e) => {
                              const updated = [...certifications]
                              updated[idx] = { ...updated[idx], date: e.target.value }
                              setCertifications(updated)
                              markDirty(`cert.${idx}.date`)
                            }}
                            className={`${inlineDocInputClass} max-w-[120px] font-mono text-xs text-slate-300 ${
                              fieldErrors[`cert.${idx}.date`] ? "border-rose-500/60" : ""
                            }`}
                          />
                          <input
                            type="url"
                            placeholder="Credential URL (https://...)"
                            value={cert.credential_url || ""}
                            onChange={(e) => {
                              const updated = [...certifications]
                              updated[idx] = { ...updated[idx], credential_url: e.target.value }
                              setCertifications(updated)
                              markDirty(`cert.${idx}.credential_url`)
                            }}
                            className={`${inlineDocInputClass} text-xs text-cyan-300 ${
                              fieldErrors[`cert.${idx}.credential_url`] ? "border-rose-500/60" : ""
                            }`}
                          />
                        </div>
                        {(fieldErrors[`cert.${idx}.name`] ||
                          fieldErrors[`cert.${idx}.date`] ||
                          fieldErrors[`cert.${idx}.credential_url`]) && (
                          <p className="text-[11px] text-rose-300">
                            {[
                              fieldErrors[`cert.${idx}.name`],
                              fieldErrors[`cert.${idx}.date`],
                              fieldErrors[`cert.${idx}.credential_url`],
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div
                        key={idx}
                        className="flex flex-wrap items-baseline justify-between gap-2"
                      >
                        <div>
                          <p className="text-sm font-semibold text-white">
                            {cert.name}
                            {cert.issuer && (
                              <span className="font-normal text-slate-300">
                                {" "}
                                · {cert.issuer}
                              </span>
                            )}
                          </p>
                          {cert.credential_url && (
                            <a
                              href={/^https?:\/\//i.test(cert.credential_url) ? cert.credential_url : `https://${cert.credential_url}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-cyan-300 hover:underline break-all"
                            >
                              {cert.credential_url}
                            </a>
                          )}
                        </div>
                        {cert.date && (
                          <span className="font-mono text-xs text-slate-400">
                            {cert.date}
                          </span>
                        )}
                      </div>
                    )
                  )}
                </div>
              </div>
            )}

            {/* Achievements & Awards */}
            {(currentAchievements.length > 0 || isEditing && achievementsText.length > 0) && (
              <div>
                <h4 className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-violet-400">
                  Achievements &amp; Awards
                </h4>
                {isEditing ? (
                  <AutoResizeTextarea
                    title="Click to edit Achievements (one per line)"
                    value={achievementsText}
                    onChange={(val) => {
                      setAchievementsText(val)
                      markDirty()
                    }}
                    placeholder="One achievement per line..."
                    className={`${inlineDocInputClass} text-xs leading-relaxed text-slate-300`}
                  />
                ) : (
                  <ul className="space-y-1 text-xs leading-relaxed text-slate-300">
                    {currentAchievements.map((ach, idx) => (
                      <li key={idx}>• {ach}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Additional / Fallback Resume Sections */}
            {showFallbackSections && (
              <div className="space-y-4">
                {extraSections.map((sec, extraIdx) => {
                  const idx = resumeSections.indexOf(sec)
                  return (
                    <div
                      key={extraIdx}
                      className={
                        isEditing
                          ? "rounded-xl border border-transparent p-2 -mx-2 transition hover:border-dashed hover:border-violet-400/35 focus-within:border-dashed focus-within:border-violet-400/50 focus-within:bg-white/[0.015]"
                          : "space-y-1.5"
                      }
                    >
                      {isEditing && idx !== -1 ? (
                        <>
                          <input
                            type="text"
                            value={sec.title}
                            onChange={(e) => {
                              const updated = [...resumeSections]
                              updated[idx] = { ...updated[idx], title: e.target.value }
                              setResumeSections(updated)
                              markDirty(`section.${idx}.title`)
                            }}
                            className={`${inlineDocInputClass} text-[11px] font-bold uppercase tracking-[0.14em] text-violet-400 ${
                              fieldErrors[`section.${idx}.title`] ? "border-rose-500/60" : ""
                            }`}
                          />
                          {fieldErrors[`section.${idx}.title`] && (
                            <p className="text-[11px] text-rose-300">{fieldErrors[`section.${idx}.title`]}</p>
                          )}
                          <AutoResizeTextarea
                            value={sec.content}
                            onChange={(val) => {
                              const updated = [...resumeSections]
                              updated[idx] = { ...updated[idx], content: val }
                              setResumeSections(updated)
                              markDirty()
                            }}
                            className={`${inlineDocInputClass} text-xs leading-relaxed text-slate-300`}
                          />
                        </>
                      ) : (
                        <>
                          <h4 className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-violet-400">
                            {sec.title}
                          </h4>
                          <p className="whitespace-pre-line text-xs leading-relaxed text-slate-300">
                            {sec.content}
                          </p>
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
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
              onClick={onClose}
              variant="outline"
            >
              Close
            </Button>

            {isEditing && (
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  const saved = await persistChanges()
                  if (saved) setIsEditing(false)
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-linear-to-r from-cyan-500 to-sky-500 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-cyan-500/25 transition hover:brightness-110 disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                ) : (
                  <Save aria-hidden="true" className="size-3.5" />
                )}
                <span>Save Changes</span>
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  )
})
