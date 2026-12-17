"use client"

import type { ReactNode } from "react"
import { Award, ExternalLink, FileText, Globe, Mail, MapPin, Phone, Trophy, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { TemplateResumePreview } from "@/features/resume-templates/components/TemplateResumePreview"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

export interface ParsedResumeRecord {
  _id?: string
  selected_template_id?: string
  resume_title?: string
  file_name?: string
  candidate_name?: string
  job_title?: string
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
  resume_summary?: string
  skills?: string[]
  work_experience?: Array<{
    position?: string
    company?: string
    duration?: string
    location?: string
    description?: string
  }>
  projects?: Array<{
    name?: string
    technologies?: string
    url?: string
    duration?: string
    description?: string
  }>
  education?: Array<{
    degree?: string
    institution?: string
    year?: string
    gpa?: string
    details?: string
  }>
  certifications?: Array<{
    name?: string
    issuer?: string
    date?: string
    credential_url?: string
  }>
  achievements?: string[]
  resume_sections?: Array<{
    title?: string
    isHeader?: boolean
    content?: string
  }>
  parsed_data?: {
    personal_details?: ParsedResumeRecord["personal_details"]
    contact_info?: string
    job_title?: string
    summary?: string
    skills?: string[]
    skill_categories?: Array<{ category?: string; items?: string[] }>
    work_experience?: ParsedResumeRecord["work_experience"]
    projects?: ParsedResumeRecord["projects"]
    education?: ParsedResumeRecord["education"]
    certifications?: ParsedResumeRecord["certifications"]
    achievements?: string[]
    additional_sections?: Array<{ title?: string; content?: string }>
    section_titles?: Record<string, string>
    section_order?: string[]
  } | null
}

interface ParsedResumePreviewModalProps {
  resume: ParsedResumeRecord
  onClose: () => void
}

export interface ParsedResumePreviewContentProps {
  resume: ParsedResumeRecord
  highlightTerms?: string[]
  editable?: boolean
  showSectionControls?: boolean
  sectionOrder?: string[]
  onMoveSection?: (sectionKey: string, direction: "up" | "down") => void
  onRemoveSection?: (sectionKey: string, sectionTitle: string) => void
  onResumeChange?: (updated: ParsedResumeRecord) => void
}

function renderHighlightedText(text: string, highlightTerms?: string[]) {
  if (!text) return null
  if (!highlightTerms || highlightTerms.length === 0) return text

  const valid = highlightTerms
    .filter((h) => typeof h === "string" && h.trim().length > 1)
    .map((h) => h.trim())
    .sort((a, b) => b.length - a.length)
  if (valid.length === 0) return text

  const escaped = valid.map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  const regex = new RegExp(`(${escaped.join("|")})`, "gi")
  const parts = text.split(regex)

  return parts.map((part, idx) =>
    valid.some((h) => h.toLowerCase() === part.toLowerCase()) ? (
      <mark
        key={idx}
        style={{
          background: "rgba(124,58,237,0.35)",
          color: "#c4b5fd",
          borderRadius: 4,
          padding: "1px 4px",
          fontWeight: 600,
          border: "1px solid rgba(124,58,237,0.4)",
        }}
      >
        {part}
      </mark>
    ) : (
      <span key={idx}>{part}</span>
    )
  )
}

interface ContactChipEntry {
  value: string
  fieldKey: string
}

function renderContactChip(
  entry: ContactChipEntry,
  idx: number,
  canEdit: boolean,
  onSave?: (nextVal: string) => void
) {
  const trimmed = entry.value.trim()
  if (!trimmed) return null
  const isEmail = /@/.test(trimmed)
  const isPhone = /\+?\d[\d\s()-]{6,}/.test(trimmed) && !/@/.test(trimmed) && !/^https?:/i.test(trimmed)
  const isUrl = /^https?:\/\//i.test(trimmed) || /linkedin\.com|github\.com|www\./i.test(trimmed)
  const Icon = isEmail ? Mail : isPhone ? Phone : isUrl ? Globe : MapPin
  const iconColor = isEmail
    ? "text-violet-400"
    : isPhone
    ? "text-rose-400"
    : isUrl
    ? "text-cyan-400"
    : "text-amber-400"

  const href = isEmail
    ? `mailto:${trimmed}`
    : isUrl
    ? /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`
    : null

  return (
    <span key={`${entry.fieldKey}-${idx}`} className="inline-flex items-center gap-1.5 text-xs text-slate-300">
      <Icon aria-hidden="true" className={`size-3.5 shrink-0 ${iconColor}`} />
      {canEdit ? (
        <>
          <span
            contentEditable
            suppressContentEditableWarning
            onBlur={(e) => {
              const val = (e.currentTarget.textContent || "").trim()
              if (val !== trimmed) {
                onSave?.(val)
              }
            }}
            className={`editable-text break-all px-1 ${href ? "text-cyan-300 underline decoration-cyan-400/40" : ""}`}
          >
            {trimmed}
          </span>
          {href && (
            <a
              href={href}
              target={isEmail ? undefined : "_blank"}
              rel={isEmail ? undefined : "noopener noreferrer"}
              aria-label={`Open ${trimmed}`}
              title={`Open ${trimmed}`}
              className="text-cyan-400/80 transition hover:text-cyan-300"
            >
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
          )}
        </>
      ) : href ? (
        <a
          href={href}
          target={isEmail ? undefined : "_blank"}
          rel={isEmail ? undefined : "noopener noreferrer"}
          className="hover:text-violet-300 hover:underline break-all"
        >
          {trimmed}
        </a>
      ) : (
        <span>{trimmed}</span>
      )}
    </span>
  )
}

function formatPreviewDescription(text?: string): string {
  if (!text) return ""
  return text
    .replace(/([^\n])\s+([•▪▫‣●◦]\s+)/g, "$1\n$2")
    .trim()
}

function isRenderedInStructuredSection(
  titleLower: string,
  hasSummary: boolean,
  hasWorkExp: boolean,
  hasSkills: boolean,
  hasProjects: boolean,
  hasEducation: boolean,
  hasCerts: boolean,
  hasAchievements: boolean
): boolean {
  if (titleLower === "professional summary" || titleLower === "summary") return hasSummary
  if (titleLower === "work experience") return hasWorkExp
  if (titleLower === "skills" || titleLower === "key skills" || titleLower === "technical skills") {
    return hasSkills
  }
  if (titleLower === "projects") return hasProjects
  if (titleLower === "education") return hasEducation
  if (titleLower === "certifications") return hasCerts
  if (titleLower === "achievements & awards" || titleLower === "achievements") return hasAchievements
  return false
}

export function filterNonDuplicateExtras<T extends { title?: string; content?: string }>(
  resume: ParsedResumeRecord,
  extras: T[]
): T[] {
  if (!extras || extras.length === 0) return []
  const pd = resume.parsed_data
  const norm = (v: unknown) =>
    String(v || "")
      .replace(/^[•\-*▪▫‣●◦>\s]+/, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()

  const summary = resume.resume_summary || pd?.summary || ""
  const workExp =
    (resume.work_experience && resume.work_experience.length > 0
      ? resume.work_experience
      : pd?.work_experience) || []
  const projects =
    (resume.projects && resume.projects.length > 0 ? resume.projects : pd?.projects) || []
  const education =
    (resume.education && resume.education.length > 0 ? resume.education : pd?.education) || []
  const certifications =
    (resume.certifications && resume.certifications.length > 0
      ? resume.certifications
      : pd?.certifications) || []
  const achievements =
    (resume.achievements && resume.achievements.length > 0
      ? resume.achievements
      : pd?.achievements) || []

  const corpus = norm(
    [
      summary,
      ...workExp.flatMap((w) => [w.position, w.company, w.duration, w.location, w.description]),
      ...projects.flatMap((p) => [p.name, p.technologies, p.duration, p.description]),
      ...education.flatMap((e) => [e.degree, e.institution, e.year, e.gpa, e.details]),
      ...certifications.flatMap((c) => [c.name, c.issuer, c.date]),
      ...achievements,
    ]
      .filter(Boolean)
      .join("\n")
  )

  const structuredSubTitles = new Set(
    [
      ...education.flatMap((e) => [e.degree, e.institution]),
      ...projects.map((p) => p.name),
      ...workExp.flatMap((w) => [w.position, w.company]),
      ...certifications.map((c) => c.name),
    ]
      .map((s) => norm(s))
      .filter((s) => s.length >= 4)
  )

  return extras.filter((sec) => {
    const titleNorm = norm(sec.title)
    const content = (sec.content || "").trim()
    if (!titleNorm || !content) return false

    const lines = content
      .split(/\r?\n/)
      .map(norm)
      .filter((l) => l.length >= 10)

    if (structuredSubTitles.has(titleNorm) && lines.some((l) => corpus.includes(l))) {
      return false
    }

    if (lines.length > 0 && corpus) {
      const overlap = lines.filter((l) => corpus.includes(l)).length
      if (overlap >= 2 && overlap / lines.length >= 0.3) {
        return false
      }
    }
    return true
  })
}

export function getVisibleSectionKeys(
  resume: ParsedResumeRecord,
  customOrder?: string[]
): string[] {
  const pd = resume.parsed_data
  const summary = resume.resume_summary || pd?.summary || ""
  const workExp =
    (resume.work_experience && resume.work_experience.length > 0
      ? resume.work_experience
      : pd?.work_experience) || []
  const skillCategories = pd?.skill_categories || []
  const skills =
    (resume.skills && resume.skills.length > 0 ? resume.skills : pd?.skills) || []
  const projects =
    (resume.projects && resume.projects.length > 0 ? resume.projects : pd?.projects) || []
  const education =
    (resume.education && resume.education.length > 0 ? resume.education : pd?.education) || []
  const certifications =
    (resume.certifications && resume.certifications.length > 0
      ? resume.certifications
      : pd?.certifications) || []
  const achievements =
    (resume.achievements && resume.achievements.length > 0
      ? resume.achievements
      : pd?.achievements) || []
  const additionalSections = filterNonDuplicateExtras(resume, pd?.additional_sections || [])
  const fallbackSections = filterNonDuplicateExtras(
    resume,
    (resume.resume_sections || []).filter((sec) => {
      if (sec.isHeader || !sec.content?.trim()) return false
      const t = (sec.title || "").trim().toLowerCase()
      if (
        isRenderedInStructuredSection(
          t,
          Boolean(summary),
          workExp.length > 0,
          skillCategories.length > 0 || skills.length > 0,
          projects.length > 0,
          education.length > 0,
          certifications.length > 0,
          achievements.length > 0
        )
      ) {
        return false
      }
      if (additionalSections.some((a) => (a.title || "").trim().toLowerCase() === t)) {
        return false
      }
      return true
    })
  )

  const available: string[] = []
  if (summary) available.push("summary")
  if (workExp.length > 0) available.push("experience")
  if (skillCategories.length > 0 || skills.length > 0) available.push("skills")
  if (projects.length > 0) available.push("projects")
  if (education.length > 0) available.push("education")
  if (certifications.length > 0) available.push("certifications")
  if (achievements.length > 0) available.push("achievements")
  const extraList = [...additionalSections, ...fallbackSections]
  extraList.forEach((_, idx) => available.push(`extra:${idx}`))

  if (!customOrder || customOrder.length === 0) {
    return available
  }

  const availableSet = new Set(available)
  const ordered = customOrder.filter((k) => availableSet.has(k))
  for (const k of available) {
    if (!ordered.includes(k)) ordered.push(k)
  }
  return ordered
}

export function ParsedResumePreviewContent({
  resume,
  highlightTerms,
  editable = false,
  showSectionControls = false,
  sectionOrder,
  onMoveSection,
  onRemoveSection,
  onResumeChange,
}: ParsedResumePreviewContentProps) {
  const pd = resume.parsed_data
  const sectionTitles = pd?.section_titles || {}
  const personal = resume.personal_details || pd?.personal_details
  const candidateName =
    resume.candidate_name ||
    personal?.full_name ||
    resume.resume_title ||
    resume.file_name ||
    "Resume Preview"
  const jobTitle = resume.job_title || pd?.job_title || ""

  const contactEntries: ContactChipEntry[] = []
  const seenContactValues = new Set<string>()
  const pushContactEntry = (val: string | undefined, fieldKey: string) => {
    const clean = (val || "").trim()
    if (clean && !seenContactValues.has(clean)) {
      seenContactValues.add(clean)
      contactEntries.push({ value: clean, fieldKey })
    }
  }
  if (personal) {
    pushContactEntry(personal.email, "email")
    pushContactEntry(personal.phone, "phone")
    pushContactEntry(personal.location, "location")
    pushContactEntry(personal.linkedin, "linkedin")
    pushContactEntry(personal.github, "github")
    pushContactEntry(personal.portfolio, "portfolio")
    ;(personal.other_links || []).forEach((lnk, i) => pushContactEntry(lnk, `other:${i}`))
  }
  if (contactEntries.length === 0 && (resume.contact_info || pd?.contact_info)) {
    const raw = (resume.contact_info || pd?.contact_info || "").split(/\s*[·|]\s*/)
    raw.forEach((part, idx) => pushContactEntry(part, `raw:${idx}`))
  }

  const handleContactEntryEdit = (entry: ContactChipEntry, nextValue: string) => {
    const trimmed = nextValue.trim()
    updateResume((prev) => {
      const prevPersonal = { ...(prev.personal_details || prev.parsed_data?.personal_details || {}) }
      if (
        entry.fieldKey === "email" ||
        entry.fieldKey === "phone" ||
        entry.fieldKey === "location" ||
        entry.fieldKey === "linkedin" ||
        entry.fieldKey === "github" ||
        entry.fieldKey === "portfolio"
      ) {
        prevPersonal[entry.fieldKey] = trimmed
      } else if (entry.fieldKey.startsWith("other:")) {
        const otherIdx = Number(entry.fieldKey.slice(6))
        const nextOthers = [...(prevPersonal.other_links || [])]
        if (trimmed) {
          nextOthers[otherIdx] = trimmed
        } else {
          nextOthers.splice(otherIdx, 1)
        }
        prevPersonal.other_links = nextOthers.filter(Boolean)
      }

      let nextContactInfo = prev.contact_info || prev.parsed_data?.contact_info || ""
      if (entry.fieldKey.startsWith("raw:")) {
        const rawIdx = Number(entry.fieldKey.slice(4))
        const parts = nextContactInfo.split(/\s*[·|]\s*/).map((p) => p.trim()).filter(Boolean)
        if (trimmed) {
          parts[rawIdx] = trimmed
        } else {
          parts.splice(rawIdx, 1)
        }
        nextContactInfo = parts.filter(Boolean).join(" · ")
      } else {
        nextContactInfo = [
          prevPersonal.email,
          prevPersonal.phone,
          prevPersonal.location,
          prevPersonal.linkedin,
          prevPersonal.github,
          prevPersonal.portfolio,
          ...(prevPersonal.other_links || []),
        ]
          .map((v) => (v || "").trim())
          .filter(Boolean)
          .join(" · ")
      }

      return {
        ...prev,
        contact_info: nextContactInfo,
        personal_details: prevPersonal,
        parsed_data: prev.parsed_data
          ? {
              ...prev.parsed_data,
              contact_info: nextContactInfo,
              personal_details: prevPersonal,
            }
          : prev.parsed_data,
      }
    })
  }

  const summary = resume.resume_summary || pd?.summary || ""
  const workExp =
    (resume.work_experience && resume.work_experience.length > 0
      ? resume.work_experience
      : pd?.work_experience) || []
  const skillCategories = pd?.skill_categories || []
  const skills =
    (resume.skills && resume.skills.length > 0 ? resume.skills : pd?.skills) || []
  const projects =
    (resume.projects && resume.projects.length > 0 ? resume.projects : pd?.projects) || []
  const education =
    (resume.education && resume.education.length > 0 ? resume.education : pd?.education) || []
  const certifications =
    (resume.certifications && resume.certifications.length > 0
      ? resume.certifications
      : pd?.certifications) || []
  const achievements =
    (resume.achievements && resume.achievements.length > 0
      ? resume.achievements
      : pd?.achievements) || []
  const additionalSections = filterNonDuplicateExtras(resume, pd?.additional_sections || [])

  const fallbackSections = filterNonDuplicateExtras(
    resume,
    (resume.resume_sections || []).filter((sec) => {
      if (sec.isHeader || !sec.content?.trim()) return false
      const t = (sec.title || "").trim().toLowerCase()
      if (
        isRenderedInStructuredSection(
          t,
          Boolean(summary),
          workExp.length > 0,
          skillCategories.length > 0 || skills.length > 0,
          projects.length > 0,
          education.length > 0,
          certifications.length > 0,
          achievements.length > 0
        )
      ) {
        return false
      }
      if (additionalSections.some((a) => (a.title || "").trim().toLowerCase() === t)) {
        return false
      }
      return true
    })
  )

  const extraSections = [...additionalSections, ...fallbackSections]
  const orderedKeys = getVisibleSectionKeys(resume, sectionOrder)

  const canEdit = Boolean(editable && (!highlightTerms || highlightTerms.length === 0))
  const editClass = canEdit ? " editable-text" : ""
  const hl = (text: string) => renderHighlightedText(text, highlightTerms)

  const updateResume = (updater: (draft: ParsedResumeRecord) => ParsedResumeRecord) => {
    if (!onResumeChange) return
    onResumeChange(updater(resume))
  }

  const updateSectionTitle = (key: string, nextTitle: string) => {
    const trimmed = nextTitle.trim()
    if (!trimmed) return
    updateResume((prev) => ({
      ...prev,
      parsed_data: {
        ...(prev.parsed_data || {}),
        section_titles: {
          ...(prev.parsed_data?.section_titles || {}),
          [key]: trimmed,
        },
      },
    }))
  }

  const renderSectionHeader = (
    key: string,
    defaultTitle: string,
    idxInOrder: number,
    options?: { icon?: ReactNode; marginBottom?: string; onTitleBlur?: (val: string) => void }
  ) => {
    const displayTitle = sectionTitles[key] || defaultTitle
    const isFirst = idxInOrder === 0
    const isLast = idxInOrder === orderedKeys.length - 1
    const mb = options?.marginBottom || "mb-2.5"

    const headingEl = (
      <h4
        className={`${showSectionControls ? "" : mb + " "}flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-violet-400${editClass}`}
        contentEditable={canEdit}
        suppressContentEditableWarning
        onBlur={(e) => {
          if (!canEdit) return
          const val = (e.currentTarget.textContent || "").trim()
          if (val && val !== displayTitle) {
            if (options?.onTitleBlur) {
              options.onTitleBlur(val)
            } else {
              updateSectionTitle(key, val)
            }
          }
        }}
      >
        {options?.icon}
        {displayTitle}
      </h4>
    )

    if (!showSectionControls) return headingEl

    return (
      <div className={`${mb} flex items-center justify-between gap-2`}>
        {headingEl}
        <div className="inline-flex shrink-0 items-center gap-1.5">
          <Tooltip disabled={isFirst}>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Move Section Up"
                  disabled={isFirst}
                  onClick={() => onMoveSection?.(key, "up")}
                  style={{
                    width: 26,
                    height: 26,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 6,
                    fontSize: 12,
                    border: "1px solid rgba(255, 255, 255, 0.12)",
                    background: "rgba(255, 255, 255, 0.03)",
                    color: isFirst ? "rgba(148, 163, 184, 0.2)" : "rgba(226, 232, 240, 0.8)",
                    cursor: isFirst ? "not-allowed" : "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  ↑
                </button>
              }
            />
            <TooltipContent side="top" sideOffset={6}>
              Move Section Up
            </TooltipContent>
          </Tooltip>
          <Tooltip disabled={isLast}>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Move Section Down"
                  disabled={isLast}
                  onClick={() => onMoveSection?.(key, "down")}
                  style={{
                    width: 26,
                    height: 26,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 6,
                    fontSize: 12,
                    border: "1px solid rgba(255, 255, 255, 0.12)",
                    background: "rgba(255, 255, 255, 0.03)",
                    color: isLast ? "rgba(148, 163, 184, 0.2)" : "rgba(226, 232, 240, 0.8)",
                    cursor: isLast ? "not-allowed" : "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  ↓
                </button>
              }
            />
            <TooltipContent side="top" sideOffset={6}>
              Move Section Down
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Remove Section"
                  onClick={() => onRemoveSection?.(key, displayTitle)}
                  style={{
                    width: 26,
                    height: 26,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 6,
                    fontSize: 12,
                    border: "1px solid rgba(239, 68, 68, 0.35)",
                    background: "rgba(239, 68, 68, 0.08)",
                    color: "rgba(248, 113, 113, 0.95)",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  ✕
                </button>
              }
            />
            <TooltipContent side="top" sideOffset={6}>
              Remove Section
            </TooltipContent>
          </Tooltip>
        </div>
      </div>
    )
  }

  const renderSectionByKey = (key: string, idxInOrder: number) => {
    if (key === "summary" && summary) {
      return (
        <div key={key}>
          {renderSectionHeader(key, "Professional Summary", idxInOrder, { marginBottom: "mb-2" })}
          <p
            className={`whitespace-pre-line text-sm leading-relaxed text-slate-300${editClass}`}
            contentEditable={canEdit}
            suppressContentEditableWarning
            onBlur={(e) => {
              if (!canEdit) return
              const val = (e.currentTarget.textContent || "").trim()
              if (val !== summary) {
                updateResume((prev) => ({
                  ...prev,
                  resume_summary: val,
                  parsed_data: prev.parsed_data ? { ...prev.parsed_data, summary: val } : prev.parsed_data,
                }))
              }
            }}
          >
            {hl(summary)}
          </p>
        </div>
      )
    }

    if (key === "experience" && workExp.length > 0) {
      return (
        <div key={key}>
          {renderSectionHeader(key, "Work Experience", idxInOrder)}
          <div className="space-y-4">
            {workExp.map((exp, idx) => (
              <div key={idx} className="space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold text-white">
                    <span
                      className={editClass.trim()}
                      contentEditable={canEdit}
                      suppressContentEditableWarning
                      onBlur={(e) => {
                        if (!canEdit) return
                        const val = (e.currentTarget.textContent || "").trim()
                        if (val !== (exp.position || "")) {
                          updateResume((prev) => {
                            const nextExp = workExp.map((item, j) =>
                              j === idx ? { ...item, position: val } : item
                            )
                            return {
                              ...prev,
                              work_experience: nextExp,
                              parsed_data: prev.parsed_data
                                ? { ...prev.parsed_data, work_experience: nextExp }
                                : prev.parsed_data,
                            }
                          })
                        }
                      }}
                    >
                      {exp.position ? hl(exp.position) : null}
                    </span>
                    {exp.company && (
                      <span className="font-medium text-violet-300">
                        {exp.position ? " · " : ""}
                        <span
                          className={editClass.trim()}
                          contentEditable={canEdit}
                          suppressContentEditableWarning
                          onBlur={(e) => {
                            if (!canEdit) return
                            const val = (e.currentTarget.textContent || "").trim()
                            if (val !== (exp.company || "")) {
                              updateResume((prev) => {
                                const nextExp = workExp.map((item, j) =>
                                  j === idx ? { ...item, company: val } : item
                                )
                                return {
                                  ...prev,
                                  work_experience: nextExp,
                                  parsed_data: prev.parsed_data
                                    ? { ...prev.parsed_data, work_experience: nextExp }
                                    : prev.parsed_data,
                                }
                              })
                            }
                          }}
                        >
                          {exp.company}
                        </span>
                      </span>
                    )}
                  </p>
                  {(exp.duration || exp.location) && (
                    <span className="font-mono text-xs text-slate-400">
                      {[exp.duration, exp.location].filter(Boolean).join(" | ")}
                    </span>
                  )}
                </div>
                {exp.description && (
                  <p
                    className={`whitespace-pre-line break-words text-xs leading-relaxed text-slate-300${editClass}`}
                    contentEditable={canEdit}
                    suppressContentEditableWarning
                    onBlur={(e) => {
                      if (!canEdit) return
                      const val = (e.currentTarget.textContent || "").trim()
                      if (val !== exp.description) {
                        updateResume((prev) => {
                          const nextExp = workExp.map((item, j) =>
                            j === idx ? { ...item, description: val } : item
                          )
                          return {
                            ...prev,
                            work_experience: nextExp,
                            parsed_data: prev.parsed_data
                              ? { ...prev.parsed_data, work_experience: nextExp }
                              : prev.parsed_data,
                          }
                        })
                      }
                    }}
                  >
                    {hl(formatPreviewDescription(exp.description))}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )
    }

    if (key === "skills" && (skillCategories.length > 0 || skills.length > 0)) {
      return (
        <div key={key}>
          {renderSectionHeader(key, "Skills", idxInOrder)}
          {skillCategories.length > 0 ? (
            <div className="space-y-2">
              {skillCategories.map((cat, idx) => (
                <div key={idx} className="text-xs leading-relaxed">
                  {cat.category && (
                    <span className="font-semibold text-white">{cat.category}: </span>
                  )}
                  <span
                    className={`text-cyan-200${editClass}`}
                    contentEditable={canEdit}
                    suppressContentEditableWarning
                    onBlur={(e) => {
                      if (!canEdit) return
                      const val = (e.currentTarget.textContent || "").trim()
                      const nextItems = val
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean)
                      updateResume((prev) => {
                        const nextCats = skillCategories.map((c, j) =>
                          j === idx ? { ...c, items: nextItems } : c
                        )
                        const mergedSkills = Array.from(
                          new Set(nextCats.flatMap((c) => c.items || []))
                        )
                        return {
                          ...prev,
                          skills: mergedSkills,
                          parsed_data: prev.parsed_data
                            ? {
                                ...prev.parsed_data,
                                skill_categories: nextCats,
                                skills: mergedSkills,
                              }
                            : prev.parsed_data,
                        }
                      })
                    }}
                  >
                    {hl((cat.items || []).join(", "))}
                  </span>
                </div>
              ))}
            </div>
          ) : canEdit ? (
            <p
              className={`text-xs leading-relaxed text-cyan-200${editClass}`}
              contentEditable={canEdit}
              suppressContentEditableWarning
              onBlur={(e) => {
                const val = (e.currentTarget.textContent || "").trim()
                const nextSkills = val
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean)
                updateResume((prev) => ({
                  ...prev,
                  skills: nextSkills,
                  parsed_data: prev.parsed_data
                    ? { ...prev.parsed_data, skills: nextSkills }
                    : prev.parsed_data,
                }))
              }}
            >
              {skills.join(", ")}
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {skills.map((skill, idx) => (
                <span
                  key={idx}
                  className="rounded-md border border-cyan-400/20 bg-cyan-400/10 px-2.5 py-1 text-xs font-medium text-cyan-200"
                >
                  {hl(skill)}
                </span>
              ))}
            </div>
          )}
        </div>
      )
    }

    if (key === "projects" && projects.length > 0) {
      return (
        <div key={key}>
          {renderSectionHeader(key, "Projects", idxInOrder)}
          <div className="space-y-3.5">
            {projects.map((proj, idx) => (
              <div key={idx} className="space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold text-white">
                    <span
                      className={editClass.trim()}
                      contentEditable={canEdit}
                      suppressContentEditableWarning
                      onBlur={(e) => {
                        if (!canEdit) return
                        const val = (e.currentTarget.textContent || "").trim()
                        if (val !== (proj.name || "")) {
                          updateResume((prev) => {
                            const nextProj = projects.map((p, j) =>
                              j === idx ? { ...p, name: val } : p
                            )
                            return {
                              ...prev,
                              projects: nextProj,
                              parsed_data: prev.parsed_data
                                ? { ...prev.parsed_data, projects: nextProj }
                                : prev.parsed_data,
                            }
                          })
                        }
                      }}
                    >
                      {proj.name ? hl(proj.name) : null}
                    </span>
                    {proj.url &&
                      (canEdit ? (
                        <span className="ml-2 inline-flex items-center gap-1 text-xs font-normal text-cyan-300">
                          <a
                            href={
                              /^https?:\/\//i.test(proj.url)
                                ? proj.url
                                : `https://${proj.url}`
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${proj.url}`}
                            title="Open project link"
                            className="text-cyan-400 hover:text-cyan-200"
                          >
                            <ExternalLink className="size-3" aria-hidden="true" />
                          </a>
                          <span
                            className="editable-text break-all px-1"
                            contentEditable
                            suppressContentEditableWarning
                            onBlur={(e) => {
                              const val = (e.currentTarget.textContent || "").trim()
                              if (val !== (proj.url || "")) {
                                updateResume((prev) => {
                                  const nextProj = projects.map((p, j) =>
                                    j === idx ? { ...p, url: val } : p
                                  )
                                  return {
                                    ...prev,
                                    projects: nextProj,
                                    parsed_data: prev.parsed_data
                                      ? { ...prev.parsed_data, projects: nextProj }
                                      : prev.parsed_data,
                                  }
                                })
                              }
                            }}
                          >
                            {proj.url}
                          </span>
                        </span>
                      ) : (
                        <a
                          href={
                            /^https?:\/\//i.test(proj.url)
                              ? proj.url
                              : `https://${proj.url}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-2 inline-flex items-center gap-1 text-xs font-normal text-cyan-300 hover:underline"
                        >
                          <ExternalLink className="size-3" />
                          Link
                        </a>
                      ))}
                  </p>
                  {proj.duration && (
                    <span className="font-mono text-xs text-slate-400">
                      {proj.duration}
                    </span>
                  )}
                </div>
                {proj.technologies && (
                  <p className="text-xs text-cyan-300">
                    Technologies:{" "}
                    <span
                      className={editClass.trim()}
                      contentEditable={canEdit}
                      suppressContentEditableWarning
                      onBlur={(e) => {
                        if (!canEdit) return
                        const val = (e.currentTarget.textContent || "").trim()
                        if (val !== (proj.technologies || "")) {
                          updateResume((prev) => {
                            const nextProj = projects.map((p, j) =>
                              j === idx ? { ...p, technologies: val } : p
                            )
                            return {
                              ...prev,
                              projects: nextProj,
                              parsed_data: prev.parsed_data
                                ? { ...prev.parsed_data, projects: nextProj }
                                : prev.parsed_data,
                            }
                          })
                        }
                      }}
                    >
                      {hl(proj.technologies)}
                    </span>
                  </p>
                )}
                {proj.description && (
                  <p
                    className={`whitespace-pre-line break-words text-xs leading-relaxed text-slate-300${editClass}`}
                    contentEditable={canEdit}
                    suppressContentEditableWarning
                    onBlur={(e) => {
                      if (!canEdit) return
                      const val = (e.currentTarget.textContent || "").trim()
                      if (val !== proj.description) {
                        updateResume((prev) => {
                          const nextProj = projects.map((p, j) =>
                            j === idx ? { ...p, description: val } : p
                          )
                          return {
                            ...prev,
                            projects: nextProj,
                            parsed_data: prev.parsed_data
                              ? { ...prev.parsed_data, projects: nextProj }
                              : prev.parsed_data,
                          }
                        })
                      }
                    }}
                  >
                    {hl(formatPreviewDescription(proj.description))}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )
    }

    if (key === "education" && education.length > 0) {
      return (
        <div key={key}>
          {renderSectionHeader(key, "Education", idxInOrder)}
          <div className="space-y-2.5">
            {education.map((edu, idx) => (
              <div key={idx} className="space-y-0.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <p
                      className={`text-sm font-semibold text-white${editClass}`}
                      contentEditable={canEdit}
                      suppressContentEditableWarning
                      onBlur={(e) => {
                        if (!canEdit) return
                        const val = (e.currentTarget.textContent || "").trim()
                        if (val !== (edu.degree || "")) {
                          updateResume((prev) => {
                            const nextEdu = education.map((item, j) =>
                              j === idx ? { ...item, degree: val } : item
                            )
                            return {
                              ...prev,
                              education: nextEdu,
                              parsed_data: prev.parsed_data
                                ? { ...prev.parsed_data, education: nextEdu }
                                : prev.parsed_data,
                            }
                          })
                        }
                      }}
                    >
                      {edu.degree}
                    </p>
                    {edu.institution && (
                      <p
                        className={`text-xs text-slate-300${editClass}`}
                        contentEditable={canEdit}
                        suppressContentEditableWarning
                        onBlur={(e) => {
                          if (!canEdit) return
                          const val = (e.currentTarget.textContent || "").trim()
                          if (val !== (edu.institution || "")) {
                            updateResume((prev) => {
                              const nextEdu = education.map((item, j) =>
                                j === idx ? { ...item, institution: val } : item
                              )
                              return {
                                ...prev,
                                education: nextEdu,
                                parsed_data: prev.parsed_data
                                  ? { ...prev.parsed_data, education: nextEdu }
                                  : prev.parsed_data,
                              }
                            })
                          }
                        }}
                      >
                        {edu.institution}
                      </p>
                    )}
                  </div>
                  {(edu.year || edu.gpa) && (
                    <span className="font-mono text-xs text-slate-400">
                      {[edu.year, edu.gpa ? `GPA: ${edu.gpa}` : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )}
                </div>
                {edu.details && (
                  <p
                    className={`whitespace-pre-line text-xs text-slate-300${editClass}`}
                    contentEditable={canEdit}
                    suppressContentEditableWarning
                    onBlur={(e) => {
                      if (!canEdit) return
                      const val = (e.currentTarget.textContent || "").trim()
                      if (val !== (edu.details || "")) {
                        updateResume((prev) => {
                          const nextEdu = education.map((item, j) =>
                            j === idx ? { ...item, details: val } : item
                          )
                          return {
                            ...prev,
                            education: nextEdu,
                            parsed_data: prev.parsed_data
                              ? { ...prev.parsed_data, education: nextEdu }
                              : prev.parsed_data,
                          }
                        })
                      }
                    }}
                  >
                    {hl(edu.details)}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )
    }

    if (key === "certifications" && certifications.length > 0) {
      return (
        <div key={key}>
          {renderSectionHeader(key, "Certifications", idxInOrder, {
            icon: <Award className="size-3.5" />,
          })}
          <div className="space-y-2">
            {certifications.map((cert, idx) => (
              <div
                key={idx}
                className="flex flex-wrap items-baseline justify-between gap-2"
              >
                <div>
                  <p className="text-xs font-semibold text-white">
                    <span
                      className={editClass.trim()}
                      contentEditable={canEdit}
                      suppressContentEditableWarning
                      onBlur={(e) => {
                        if (!canEdit) return
                        const val = (e.currentTarget.textContent || "").trim()
                        if (val !== (cert.name || "")) {
                          updateResume((prev) => {
                            const nextCerts = certifications.map((c, j) =>
                              j === idx ? { ...c, name: val } : c
                            )
                            return {
                              ...prev,
                              certifications: nextCerts,
                              parsed_data: prev.parsed_data
                                ? { ...prev.parsed_data, certifications: nextCerts }
                                : prev.parsed_data,
                            }
                          })
                        }
                      }}
                    >
                      {cert.name ? hl(cert.name) : null}
                    </span>
                    {cert.issuer && (
                      <span className="font-normal text-slate-300">
                        {" "}
                        · {cert.issuer}
                      </span>
                    )}
                  </p>
                  {cert.credential_url &&
                    (canEdit ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-cyan-300">
                        <a
                          href={
                            /^https?:\/\//i.test(cert.credential_url)
                              ? cert.credential_url
                              : `https://${cert.credential_url}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${cert.credential_url}`}
                          title="Open credential link"
                          className="text-cyan-400 hover:text-cyan-200"
                        >
                          <ExternalLink className="size-3" aria-hidden="true" />
                        </a>
                        <span
                          className="editable-text break-all px-1"
                          contentEditable
                          suppressContentEditableWarning
                          onBlur={(e) => {
                            const val = (e.currentTarget.textContent || "").trim()
                            if (val !== (cert.credential_url || "")) {
                              updateResume((prev) => {
                                const nextCerts = certifications.map((c, j) =>
                                  j === idx ? { ...c, credential_url: val } : c
                                )
                                return {
                                  ...prev,
                                  certifications: nextCerts,
                                  parsed_data: prev.parsed_data
                                    ? { ...prev.parsed_data, certifications: nextCerts }
                                    : prev.parsed_data,
                                }
                              })
                            }
                          }}
                        >
                          {cert.credential_url}
                        </span>
                      </span>
                    ) : (
                      <a
                        href={
                          /^https?:\/\//i.test(cert.credential_url)
                            ? cert.credential_url
                            : `https://${cert.credential_url}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-cyan-300 hover:underline"
                      >
                        {cert.credential_url}
                      </a>
                    ))}
                </div>
                {cert.date && (
                  <span className="font-mono text-xs text-slate-400">
                    {cert.date}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )
    }

    if (key === "achievements" && achievements.length > 0) {
      return (
        <div key={key}>
          {renderSectionHeader(key, "Achievements & Awards", idxInOrder, {
            icon: <Trophy className="size-3.5" />,
          })}
          <ul className="space-y-1 text-xs leading-relaxed text-slate-300">
            {achievements.map((item, idx) => (
              <li
                key={idx}
                className={editClass.trim()}
                contentEditable={canEdit}
                suppressContentEditableWarning
                onBlur={(e) => {
                  if (!canEdit) return
                  const val = (e.currentTarget.textContent || "").replace(/^[•\-*]\s*/, "").trim()
                  if (val !== String(item).replace(/^[•\-*]\s*/, "").trim()) {
                    updateResume((prev) => {
                      const nextAch = achievements.map((a, j) => (j === idx ? val : a))
                      return {
                        ...prev,
                        achievements: nextAch,
                        parsed_data: prev.parsed_data
                          ? { ...prev.parsed_data, achievements: nextAch }
                          : prev.parsed_data,
                      }
                    })
                  }
                }}
              >
                • {hl(String(item).replace(/^[•\-*]\s*/, ""))}
              </li>
            ))}
          </ul>
        </div>
      )
    }

    if (key.startsWith("extra:")) {
      const extraIdx = Number(key.slice(6))
      const sec = extraSections[extraIdx]
      if (!sec) return null
      const isFromAdditional = extraIdx < additionalSections.length

      return (
        <div key={key}>
          {renderSectionHeader(key, sec.title || "Additional Section", idxInOrder, {
            marginBottom: "mb-2",
            onTitleBlur: (val) => {
              updateResume((prev) => {
                if (isFromAdditional) {
                  const nextAdd = additionalSections.map((a, j) =>
                    j === extraIdx ? { ...a, title: val } : a
                  )
                  return {
                    ...prev,
                    parsed_data: { ...(prev.parsed_data || {}), additional_sections: nextAdd },
                  }
                }
                const targetTitle = (sec.title || "").trim().toLowerCase()
                const nextSecs = (prev.resume_sections || []).map((rs) =>
                  (rs.title || "").trim().toLowerCase() === targetTitle
                    ? { ...rs, title: val }
                    : rs
                )
                return { ...prev, resume_sections: nextSecs }
              })
            },
          })}
          <p
            className={`whitespace-pre-line text-xs leading-relaxed text-slate-300${editClass}`}
            contentEditable={canEdit}
            suppressContentEditableWarning
            onBlur={(e) => {
              if (!canEdit) return
              const val = (e.currentTarget.textContent || "").trim()
              if (val !== (sec.content || "")) {
                updateResume((prev) => {
                  if (isFromAdditional) {
                    const nextAdd = additionalSections.map((a, j) =>
                      j === extraIdx ? { ...a, content: val } : a
                    )
                    return {
                      ...prev,
                      parsed_data: { ...(prev.parsed_data || {}), additional_sections: nextAdd },
                    }
                  }
                  const targetTitle = (sec.title || "").trim().toLowerCase()
                  const nextSecs = (prev.resume_sections || []).map((rs) =>
                    (rs.title || "").trim().toLowerCase() === targetTitle
                      ? { ...rs, content: val }
                      : rs
                  )
                  return { ...prev, resume_sections: nextSecs }
                })
              }
            }}
          >
            {hl(sec.content || "")}
          </p>
        </div>
      )
    }

    return null
  }

  return (
    <div className="min-w-0 space-y-6 break-words rounded-2xl border border-white/10 bg-[#0d0c24] p-4 sm:p-8">
      {/* Personal Details */}
      <div>
        <h3
          className={`text-2xl font-extrabold tracking-tight text-white${editClass}`}
          contentEditable={canEdit}
          suppressContentEditableWarning
          onBlur={(e) => {
            if (!canEdit) return
            const val = (e.currentTarget.textContent || "").trim()
            if (val && val !== candidateName) {
              updateResume((prev) => ({
                ...prev,
                candidate_name: val,
                personal_details: { ...(prev.personal_details || {}), full_name: val },
              }))
            }
          }}
        >
          {candidateName}
        </h3>
        {jobTitle && (
          <p
            className={`mt-1 text-sm font-semibold text-violet-400${editClass}`}
            contentEditable={canEdit}
            suppressContentEditableWarning
            onBlur={(e) => {
              if (!canEdit) return
              const val = (e.currentTarget.textContent || "").trim()
              if (val !== jobTitle) {
                updateResume((prev) => ({
                  ...prev,
                  job_title: val,
                  parsed_data: prev.parsed_data ? { ...prev.parsed_data, job_title: val } : prev.parsed_data,
                }))
              }
            }}
          >
            {hl(jobTitle)}
          </p>
        )}
        {contactEntries.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5">
            {contactEntries.map((entry, idx) =>
              renderContactChip(entry, idx, canEdit, (nextVal) =>
                handleContactEntryEdit(entry, nextVal)
              )
            )}
          </div>
        )}
      </div>

      <hr className="border-white/10" />

      {orderedKeys.map((key, idx) => renderSectionByKey(key, idx))}
    </div>
  )
}

export function ParsedResumePreviewModal({
  resume,
  onClose,
}: ParsedResumePreviewModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#07071a]/80 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <section
        aria-labelledby="parsed-resume-preview-title"
        aria-modal="true"
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#12112b] shadow-2xl shadow-black/70"
        role="dialog"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <FileText aria-hidden="true" className="size-4 shrink-0 text-violet-300" />
            <div className="min-w-0">
              <h2
                id="parsed-resume-preview-title"
                className="truncate text-sm font-bold text-white sm:text-base"
              >
                Parsed Resume Preview
              </h2>
              {resume.file_name && (
                <p className="truncate font-mono text-[11px] text-slate-400">
                  {resume.file_name}
                </p>
              )}
            </div>
          </div>

          <Button
            aria-label="Close resume preview"
            className="text-slate-300 hover:text-white"
            onClick={onClose}
            size="icon-sm"
            variant="ghost"
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        </div>

        {/* Body */}
        <div className="custom-scrollbar flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          <TemplateResumePreview
            resume={resume}
            templateId={resume.selected_template_id || "modern"}
            sectionOrder={resume.parsed_data?.section_order}
            editable={false}
            hideTemplateMeta
          />
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse items-stretch justify-between gap-3 border-t border-white/10 px-4 py-4 sm:flex-row sm:items-center sm:px-6">
          <p className="text-xs text-slate-400">
            Extracted directly from your uploaded resume and saved to your account.
          </p>
          <Button
            className="border-white/15 bg-white/[0.04] text-slate-200 hover:bg-white/10"
            onClick={onClose}
            variant="outline"
          >
            Close
          </Button>
        </div>
      </section>
    </div>
  )
}
