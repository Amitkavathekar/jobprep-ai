"use client"

import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type DragEvent } from "react"
import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Eye,
  FileText,
  Info,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react"
import api from "@/lib/axios"
import { fetchLatestAiAnalysisApi } from "@/services/aiAnalysisService"
import type { ParsedResumeRecord } from "@/components/ParsedResumePreviewModal"

const ParsedResumePreviewModal = dynamic(
  () =>
    import("@/components/ParsedResumePreviewModal").then(
      (m) => m.ParsedResumePreviewModal
    ),
  { ssr: false }
)
import {
  fetchMySubscriptionApi,
  openUpgradeModal,
  UserSubscriptionInfo,
} from "@/services/subscriptionService"
import {
  clearJobPrepWorkflowStorage,
  getIsAnalysisUnlocked,
  getStoredUserId,
  subscribeToUnlockedState,
} from "@/utils/user"

const MAX_FILE_SIZE = 5 * 1024 * 1024
const ACCEPTED_EXTENSIONS = [".pdf", ".docx", ".txt"]

type ResumeFile = {
  name: string
  size: number
}

function formatFileSize(size: number) {
  return size >= 1024 * 1024
    ? `${(size / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(size / 1024))} KB`
}

export default function ResumePage() {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const clearedRef = useRef(false)
  const lastParsedSignatureRef = useRef<string>("")
  const preParsePromiseRef = useRef<Promise<string | null> | null>(null)
  const jdPrepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const jdSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastPrepJdRef = useRef<string>("")
  const lastMockSyncedJdRef = useRef<string>("")
  const latestValidJdRef = useRef<string>("")
  const [jobDescription, setJobDescription] = useState("")
  const [resumeFile, setResumeFile] = useState<ResumeFile | null>(null)
  const [uploadedRawFile, setUploadedRawFile] = useState<File | null>(null)
  const [preParsedResumeId, setPreParsedResumeId] = useState<string>("")
  const [parsedResume, setParsedResume] = useState<ParsedResumeRecord | null>(null)
  const [isPreParsing, setIsPreParsing] = useState(false)
  const [showPreviewModal, setShowPreviewModal] = useState(false)
  const [fileError, setFileError] = useState("")
  const [analysisError, setAnalysisError] = useState("")
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [isClearing, setIsClearing] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [userId, setUserId] = useState("")
  const [subInfo, setSubInfo] = useState<UserSubscriptionInfo | null>(null)
  const isAnalysisUnlocked = useSyncExternalStore(
    subscribeToUnlockedState,
    getIsAnalysisUnlocked,
    () => false
  )

  useEffect(() => {
    const syncSub = () => {
      fetchMySubscriptionApi().then((data) => {
        if (data) setSubInfo(data)
      })
    }
    syncSub()
    window.addEventListener("subscription-updated", syncSub)
    window.addEventListener("subscription-usage-updated", syncSub)
    return () => {
      window.removeEventListener("subscription-updated", syncSub)
      window.removeEventListener("subscription-usage-updated", syncSub)
    }
  }, [])

  useEffect(() => {
    const uid = getStoredUserId()
    setUserId(uid)

    // 1. Restore Job Description from localStorage
    const savedJd =
      (uid ? localStorage.getItem(`jobprep_jd_${uid}`) : null) ||
      localStorage.getItem("jobprep_jd") ||
      ""
    if (savedJd) {
      setJobDescription(savedJd)
    }

    // 2. Restore Resume Metadata & Pre-parsed Resume from localStorage
    const savedResumeMeta =
      (uid ? localStorage.getItem(`jobprep_resume_meta_${uid}`) : null) ||
      localStorage.getItem("jobprep_resume_meta")
    if (savedResumeMeta) {
      try {
        const meta = JSON.parse(savedResumeMeta)
        if (meta && typeof meta.name === "string") {
          setResumeFile(meta)
        }
      } catch { }
    }

    const savedResumeId =
      (uid ? localStorage.getItem(`jobprep_resume_id_${uid}`) : null) ||
      localStorage.getItem("jobprep_resume_id") ||
      ""
    if (savedResumeId) {
      setPreParsedResumeId(savedResumeId)
    }

    const savedParsedRaw =
      (uid ? localStorage.getItem(`jobprep_parsed_resume_${uid}`) : null) ||
      localStorage.getItem("jobprep_parsed_resume")
    let hasLocalParsed = false
    if (savedParsedRaw) {
      try {
        const parsed = JSON.parse(savedParsedRaw)
        if (parsed && typeof parsed === "object") {
          setParsedResume(parsed)
          hasLocalParsed = true
        }
      } catch { }
    }
    if (savedResumeId) {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") : null
      if (token) {
        api.get(`/resume/${savedResumeId}`)
          .then((res) => {
            if (clearedRef.current) return
            if (res.data?.success && res.data?.data) {
              const dbDoc = res.data.data as ParsedResumeRecord
              if (!hasLocalParsed) {
                setParsedResume(dbDoc)
              } else if (dbDoc.selected_template_id) {
                setParsedResume((prev) =>
                  prev
                    ? { ...prev, selected_template_id: dbDoc.selected_template_id }
                    : dbDoc
                )
              }
            }
          })
          .catch(() => { })
      }
    }

    // 3. Try to restore cached raw file from sessionStorage
    try {
      const cachedData =
        (uid ? sessionStorage.getItem(`jobprep_uploaded_resume_data_${uid}`) : null) ||
        sessionStorage.getItem("jobprep_uploaded_resume_data")
      const cachedName =
        (uid ? sessionStorage.getItem(`jobprep_uploaded_resume_name_${uid}`) : null) ||
        sessionStorage.getItem("jobprep_uploaded_resume_name")
      const cachedType =
        (uid ? sessionStorage.getItem(`jobprep_uploaded_resume_type_${uid}`) : null) ||
        sessionStorage.getItem("jobprep_uploaded_resume_type")

      if (cachedData && cachedName) {
        fetch(cachedData)
          .then((res) => res.blob())
          .then((blob) => {
            if (clearedRef.current) return
            const reconstructed = new File([blob], cachedName, {
              type: cachedType || blob.type || "application/pdf",
            })
            setUploadedRawFile(reconstructed)
          })
          .catch(() => { })
      }
    } catch { }

    // 4. Fallback check: if JD or resume still empty, check latest analysis
    const existingAnalysisRaw =
      (uid ? localStorage.getItem(`jobprep_latest_analysis_${uid}`) : null) ||
      localStorage.getItem("jobprep_latest_analysis")
    if (existingAnalysisRaw) {
      try {
        const analysis = JSON.parse(existingAnalysisRaw)
        if (!savedJd && analysis?.jobDescription) {
          setJobDescription(analysis.jobDescription)
        }
        if (!savedResumeMeta && analysis?.resumeFileName) {
          setResumeFile({ name: analysis.resumeFileName, size: 0 })
        }
        if (!savedResumeId && analysis?.jobResumeId) {
          setPreParsedResumeId(analysis.jobResumeId)
        }
      } catch { }
    } else {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") : null
      if (token) {
        fetchLatestAiAnalysisApi()
          .then((result) => {
            if (clearedRef.current) return
            if (result?.data) {
              const d = result.data
              if (!savedJd && d.jobDescription) {
                setJobDescription(d.jobDescription)
              }
              if (!savedResumeMeta && d.resumeFileName) {
                setResumeFile({ name: d.resumeFileName, size: 0 })
              }
              if (!savedResumeId && d.jobResumeId) {
                setPreParsedResumeId(d.jobResumeId)
              }
            }
          })
          .catch(() => { })
      }
    }
  }, [])

  const aiUsage = subInfo?.usage?.aiAnalyses
  const isAiDisabled = Boolean(
    subInfo &&
    (subInfo.isExpired ||
      subInfo.featurePermissions?.aiAnalysis === false ||
      aiUsage?.isDisabled)
  )
  const isAiLimitReached = Boolean(aiUsage?.limitReached || isAiDisabled)
  const currentPlanName = subInfo?.plan?.name || "Free"

  const isJobDescriptionValid = jobDescription.trim().length >= 10
  const isResumeReady =
    !isPreParsing &&
    !fileError &&
    (Boolean(preParsedResumeId) ||
      Boolean(parsedResume) ||
      (!uploadedRawFile && resumeFile !== null))
  const canContinue =
    isJobDescriptionValid &&
    isResumeReady &&
    !isAnalyzing &&
    !isClearing
  const hasAnythingToClear =
    jobDescription.length > 0 ||
    resumeFile !== null ||
    uploadedRawFile !== null ||
    Boolean(preParsedResumeId) ||
    isAnalysisUnlocked

  const handleClear = async () => {
    if (!hasAnythingToClear || isAnalyzing || isClearing) return
    clearedRef.current = true
    lastParsedSignatureRef.current = ""
    preParsePromiseRef.current = null
    setIsClearing(true)
    setJobDescription("")
    setResumeFile(null)
    setUploadedRawFile(null)
    setPreParsedResumeId("")
    setParsedResume(null)
    setIsPreParsing(false)
    setShowPreviewModal(false)
    setFileError("")
    setAnalysisError("")
    if (fileInputRef.current) {
      fileInputRef.current.value = ""
    }

    const uid = userId || getStoredUserId()
    if (jdPrepTimerRef.current) {
      clearTimeout(jdPrepTimerRef.current)
      jdPrepTimerRef.current = null
    }
    if (jdSyncTimerRef.current) {
      clearTimeout(jdSyncTimerRef.current)
      jdSyncTimerRef.current = null
    }
    lastPrepJdRef.current = ""
    lastMockSyncedJdRef.current = ""
    latestValidJdRef.current = ""
    clearJobPrepWorkflowStorage(uid)

    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") : null
      if (token) {
        await api.post("/ai-analysis/clear")
      }
    } catch (err) {
      console.warn("Could not clear backend analysis state:", err)
    } finally {
      setIsClearing(false)
    }
  }

  const syncJdToMockBackend = async (trimmedJd: string, resumeIdOverride?: string) => {
    if (trimmedJd.length < 10 || clearedRef.current) return
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null
    if (!token) return
    if (lastMockSyncedJdRef.current === trimmedJd && !resumeIdOverride) return

    try {
      await api.post("/mock-interview/sync-jd", {
        jobDescription: trimmedJd,
        resumeId: resumeIdOverride || preParsedResumeId || undefined,
      })
      if (!clearedRef.current) {
        lastMockSyncedJdRef.current = trimmedJd
        window.dispatchEvent(new Event("jobprep_jd_synced"))
      }
    } catch (err) {
      console.warn("Background mock interview JD sync skipped:", err)
    }
  }

  useEffect(() => {
    return () => {
      if (jdPrepTimerRef.current) {
        clearTimeout(jdPrepTimerRef.current)
      }
      if (jdSyncTimerRef.current) {
        clearTimeout(jdSyncTimerRef.current)
        if (latestValidJdRef.current && latestValidJdRef.current !== lastMockSyncedJdRef.current) {
          syncJdToMockBackend(latestValidJdRef.current)
        }
      }
    }
  }, [])

  const triggerJdMockSync = (rawJd: string) => {
    const trimmedJd = rawJd.trim()
    if (trimmedJd.length < 10 || clearedRef.current) {
      latestValidJdRef.current = ""
      return
    }
    latestValidJdRef.current = trimmedJd
    if (lastMockSyncedJdRef.current === trimmedJd) return

    if (jdSyncTimerRef.current) {
      clearTimeout(jdSyncTimerRef.current)
    }

    jdSyncTimerRef.current = setTimeout(() => {
      jdSyncTimerRef.current = null
      syncJdToMockBackend(trimmedJd)
    }, 400)
  }

  const triggerJdInterviewPrep = (rawJd: string) => {
    const trimmedJd = rawJd.trim()
    if (trimmedJd.length < 20) return
    if (clearedRef.current) return

    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null
    if (!token) return

    const uid = userId || getStoredUserId()
    const alreadySyncedJd =
      lastPrepJdRef.current ||
      (uid ? localStorage.getItem(`jobprep_interview_prep_jd_${uid}`) : null) ||
      localStorage.getItem("jobprep_interview_prep_jd") ||
      ""

    if (alreadySyncedJd.trim() === trimmedJd) return

    if (jdPrepTimerRef.current) {
      clearTimeout(jdPrepTimerRef.current)
    }

    jdPrepTimerRef.current = setTimeout(async () => {
      if (clearedRef.current) return
      try {
        const currentSub = subInfo
        if (
          currentSub &&
          (currentSub.isExpired ||
            currentSub.featurePermissions?.technicalQuestionBank === false ||
            currentSub.usage?.questionBank?.isDisabled ||
            currentSub.usage?.questionBank?.limitReached)
        ) {
          return
        }

        const res = await api.post("/interview-prep/generate", {
          jobDescription: trimmedJd,
          jobResumeId: preParsedResumeId || undefined,
          force: false,
        })
        if (res?.data?.success && !clearedRef.current) {
          lastPrepJdRef.current = trimmedJd
          try {
            if (uid) {
              localStorage.setItem(`jobprep_interview_prep_jd_${uid}`, trimmedJd)
            }
            localStorage.setItem("jobprep_interview_prep_jd", trimmedJd)
          } catch { }
          window.dispatchEvent(new Event("subscription-usage-updated"))
        }
      } catch (err) {
        console.warn("Background interview prep generation skipped:", err)
      }
    }, 900)
  }

  const handleJobDescriptionChange = (val: string) => {
    clearedRef.current = false
    setJobDescription(val)
    try {
      const uid = userId || getStoredUserId()
      if (uid) {
        localStorage.setItem(`jobprep_jd_${uid}`, val)
      }
      localStorage.setItem("jobprep_jd", val)
    } catch { }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("jobprep_jd_changed"))
    }
    triggerJdMockSync(val)
    triggerJdInterviewPrep(val)
  }

  const preParseResume = async (file: File, signature: string): Promise<string | null> => {
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null
    if (!token) return null

    setIsPreParsing(true)
    try {
      const formData = new FormData()
      formData.append("resume", file)

      const res = await api.post("/resume/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      })

      if (clearedRef.current) return null

      if (res.data?.success && res.data?.data) {
        const savedDoc: ParsedResumeRecord = res.data.data
        const savedId = savedDoc._id || ""

        lastParsedSignatureRef.current = signature
        setParsedResume(savedDoc)
        setPreParsedResumeId(savedId)

        const uid = userId || getStoredUserId()
        try {
          if (uid) {
            if (savedId) localStorage.setItem(`jobprep_resume_id_${uid}`, savedId)
            localStorage.setItem(`jobprep_parsed_resume_${uid}`, JSON.stringify(savedDoc))
          }
          if (savedId) localStorage.setItem("jobprep_resume_id", savedId)
          localStorage.setItem("jobprep_parsed_resume", JSON.stringify(savedDoc))
        } catch { }

        if (savedId && latestValidJdRef.current) {
          syncJdToMockBackend(latestValidJdRef.current, savedId)
        }

        window.dispatchEvent(new Event("jobprep_resumes_updated"))
        toast.success("Resume parsed successfully!")
        return savedId || null
      }
      return null
    } catch (err: any) {
      if (!clearedRef.current) {
        const msg =
          err?.response?.data?.message ||
          err?.message ||
          "Could not parse the uploaded resume."
        setFileError(msg)
        toast.error(msg)
      }
      return null
    } finally {
      setIsPreParsing(false)
    }
  }

  const selectFile = (file?: File) => {
    if (!file) return

    const extension = `.${file.name.split(".").pop()?.toLowerCase() ?? ""}`
    if (!ACCEPTED_EXTENSIONS.includes(extension)) {
      setFileError("Choose a PDF, DOCX, or TXT file.")
      toast.warning("Choose a PDF, DOCX, or TXT file.")
      return
    }
    if (file.size > MAX_FILE_SIZE) {
      setFileError("Your file is larger than the 5MB limit.")
      toast.warning("Your file is larger than the 5MB limit.")
      return
    }
    if (file.size === 0) {
      setFileError("This file is empty. Choose a different resume.")
      toast.warning("This file is empty. Choose a different resume.")
      return
    }

    clearedRef.current = false
    const signature = `${file.name}:${file.size}:${file.lastModified}`
    const meta: ResumeFile = { name: file.name, size: file.size }
    setResumeFile(meta)
    setUploadedRawFile(file)
    setFileError("")
    setAnalysisError("")

    // Avoid duplicate parsing if the exact same file is already parsed
    if (signature !== lastParsedSignatureRef.current || !preParsedResumeId) {
      setParsedResume(null)
      setPreParsedResumeId("")
      const promise = preParseResume(file, signature)
      preParsePromiseRef.current = promise
    }

    try {
      const uid = userId || getStoredUserId()
      if (uid) {
        localStorage.setItem(`jobprep_resume_meta_${uid}`, JSON.stringify(meta))
      }
      localStorage.setItem("jobprep_resume_meta", JSON.stringify(meta))

      const reader = new FileReader()
      reader.onload = () => {
        try {
          const base64 = reader.result as string
          if (uid) {
            sessionStorage.setItem(`jobprep_uploaded_resume_data_${uid}`, base64)
            sessionStorage.setItem(`jobprep_uploaded_resume_name_${uid}`, file.name)
            sessionStorage.setItem(`jobprep_uploaded_resume_type_${uid}`, file.type)
            sessionStorage.removeItem("jobprep_uploaded_resume_data")
            sessionStorage.removeItem("jobprep_uploaded_resume_name")
            sessionStorage.removeItem("jobprep_uploaded_resume_type")
          } else {
            sessionStorage.setItem("jobprep_uploaded_resume_data", base64)
            sessionStorage.setItem("jobprep_uploaded_resume_name", file.name)
            sessionStorage.setItem("jobprep_uploaded_resume_type", file.type)
          }
        } catch (e) {
          console.warn("Could not cache file data in sessionStorage:", e)
        }
      }
      reader.readAsDataURL(file)
    } catch { }
  }

  const handleFileSelect = (event: ChangeEvent<HTMLInputElement>) => {
    selectFile(event.currentTarget.files?.[0])
  }

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    setIsDragging(false)
    selectFile(event.dataTransfer.files?.[0])
  }

  const continueToAnalysis = async () => {
    if (!canContinue || isAnalyzing) return
    if (isAiLimitReached) {
      const msg = subInfo?.isExpired
        ? "Your subscription has expired. Upgrade your plan to continue."
        : isAiDisabled
          ? "AI Analysis is not enabled on your current plan. Upgrade your plan to unlock access."
          : `Your AI Analysis limit (${aiUsage?.limit ?? 0}) has been reached. Upgrade your plan to continue.`
      setAnalysisError(msg)
      openUpgradeModal(msg)
      return
    }
    setIsAnalyzing(true)
    setAnalysisError("")
    setFileError("")

    const uid = userId || getStoredUserId()

    // Always preserve JD and Resume immediately
    try {
      if (uid) {
        localStorage.setItem(`jobprep_jd_${uid}`, jobDescription.trim())
        if (resumeFile) {
          localStorage.setItem(`jobprep_resume_meta_${uid}`, JSON.stringify(resumeFile))
        }
      }
      localStorage.setItem("jobprep_jd", jobDescription.trim())
      if (resumeFile) {
        localStorage.setItem("jobprep_resume_meta", JSON.stringify(resumeFile))
      }
    } catch { }

    try {
      let effectiveResumeId = preParsedResumeId
      if (!effectiveResumeId && preParsePromiseRef.current) {
        effectiveResumeId = (await preParsePromiseRef.current) || ""
      }

      if (effectiveResumeId || uploadedRawFile) {
        let res
        if (effectiveResumeId) {
          res = await api.post("/ai-analysis/analyze", {
            resumeId: effectiveResumeId,
            jobDescription: jobDescription.trim(),
          })
        } else if (uploadedRawFile) {
          const formData = new FormData()
          formData.append("resume", uploadedRawFile)
          formData.append("jobDescription", jobDescription.trim())

          res = await api.post("/ai-analysis/analyze", formData, {
            headers: { "Content-Type": "multipart/form-data" },
          })
        }

        if (res?.data?.success && res?.data?.data) {
          const analysisData = res.data.data
          if (!analysisData.jobDescription) {
            analysisData.jobDescription = jobDescription.trim()
          }

          if (uid) {
            localStorage.setItem(
              `jobprep_latest_analysis_${uid}`,
              JSON.stringify(analysisData)
            )
            localStorage.setItem(`jobprep_analysis_unlocked_${uid}`, "true")
            localStorage.removeItem(`jobprep_editor_unlocked_${uid}`)
            localStorage.removeItem(`jobprep_ats_unlocked_${uid}`)
            localStorage.removeItem(`jobprep_latest_ats_result_${uid}`)
            if (analysisData.jobResumeId) {
              localStorage.setItem(`jobprep_resume_id_${uid}`, analysisData.jobResumeId)
            }
          }

          // Always store fallback keys
          localStorage.setItem(
            "jobprep_latest_analysis",
            JSON.stringify(analysisData)
          )
          localStorage.setItem("jobprep_analysis_unlocked", "true")
          localStorage.removeItem("jobprep_editor_unlocked")
          localStorage.removeItem("jobprep_ats_unlocked")
          localStorage.removeItem("jobprep_latest_ats_result")
          if (analysisData.jobResumeId) {
            localStorage.setItem("jobprep_resume_id", analysisData.jobResumeId)
          }

          window.dispatchEvent(new Event("jobprep_unlocked"))
          window.dispatchEvent(new Event("storage"))
          window.dispatchEvent(new Event("subscription-usage-updated"))
          window.dispatchEvent(new Event("jobprep_resumes_updated"))
          toast.success("AI resume analysis ready!")
          router.push("/ai-analysis")
          return
        } else {
          throw new Error(res?.data?.message || "Failed to analyze resume.")
        }
      } else {
        // Check if we already have an existing analysis to proceed to
        const existingStored =
          (uid ? localStorage.getItem(`jobprep_latest_analysis_${uid}`) : null) ||
          localStorage.getItem("jobprep_latest_analysis")

        if (existingStored) {
          if (uid) {
            localStorage.setItem(`jobprep_analysis_unlocked_${uid}`, "true")
            localStorage.removeItem(`jobprep_editor_unlocked_${uid}`)
            localStorage.removeItem(`jobprep_ats_unlocked_${uid}`)
          }
          localStorage.setItem("jobprep_analysis_unlocked", "true")
          localStorage.removeItem("jobprep_editor_unlocked")
          localStorage.removeItem("jobprep_ats_unlocked")
          window.dispatchEvent(new Event("jobprep_unlocked"))
          window.dispatchEvent(new Event("storage"))

          if (subInfo?.featurePermissions?.technicalQuestionBank && !subInfo?.usage?.questionBank?.limitReached) {
            try {
              await api.post("/interview-prep/generate", {
                jobDescription: jobDescription.trim(),
                jobResumeId: preParsedResumeId || undefined,
                force: false,
              })
              window.dispatchEvent(new Event("subscription-usage-updated"))
            } catch (e) {
              console.warn("Could not generate interview prep on Step 2 reuse:", e)
            }
          }
          router.push("/ai-analysis")
          return
        }

        setFileError("Please choose your resume file to run AI analysis.")
        toast.warning("Please choose your resume file to run AI analysis.")
      }
    } catch (err: any) {
      console.error("AI Analysis error:", err)
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Failed to connect to AI analysis service. Please try again."
      setAnalysisError(msg)
      if (err?.response?.status === 403 || err?.response?.data?.limitReached) {
        fetchMySubscriptionApi().then((data) => {
          if (data) setSubInfo(data)
        })
        openUpgradeModal(msg)
      } else {
        toast.error(msg)
      }
    } finally {
      setIsAnalyzing(false)
    }
  }

  return (
    <main className="mx-auto mt-2 w-full max-w-6xl pb-8 sm:mt-4 xl:max-w-7xl 2xl:max-w-screen-2xl">
      <header className="mt-12 mb-6 sm:mb-7">
        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Step 1:{" "}
            <span className="bg-linear-to-r from-violet-400 to-cyan-300 bg-clip-text text-transparent">
              Job Description &amp; Resume
            </span>
          </h1>

          <button
            type="button"
            onClick={handleClear}
            disabled={!hasAnythingToClear || isAnalyzing || isClearing}
            className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition min-[481px]:w-auto sm:min-h-0 ${hasAnythingToClear && !isAnalyzing && !isClearing
                ? "border-rose-400/30 bg-rose-500/10 text-rose-200 hover:border-rose-400/50 hover:bg-rose-500/20"
                : "cursor-not-allowed border-white/10 bg-white/[0.04] text-slate-500 opacity-60"
              }`}
          >
            {isClearing ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Trash2 className="size-3.5" />
            )}
            Clear Job &amp; Resume
          </button>
        </div>

      </header>

      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.txt"
        className="sr-only"
        onChange={handleFileSelect}
        aria-label="Choose a resume file"
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,1fr)] xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,0.9fr)]">
        <section className="rounded-2xl border border-white/10 bg-white/[0.045] p-5 shadow-[0_18px_60px_rgba(3,2,20,0.18)] sm:p-7">
          <div className="mb-4 flex items-center justify-between gap-3">
            <label
              htmlFor="job-description"
              className="text-[15px] font-bold text-white"
            >
              Job Description <span className="text-rose-400">*</span>
            </label>

          </div>
          <textarea
            id="job-description"
            value={jobDescription}
            onChange={(event) => handleJobDescriptionChange(event.target.value)}
            placeholder={`Paste target job description here...\n\nExample:\nSenior Frontend Engineer at Stripe\nWe are looking for a Senior Frontend Engineer to build scalable React & TypeScript web applications...`}
            className={`min-h-[280px] w-full resize-y rounded-xl border bg-[#0c0b20]/70 p-4 text-sm leading-6 text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-violet-400/50 focus:ring-2 focus:ring-violet-500/15 ${jobDescription.length > 0 && !isJobDescriptionValid
                ? "border-amber-400/40"
                : "border-white/10"
              }`}
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs text-slate-500">
              {jobDescription.length} chars ·{" "}
              {jobDescription.split(/\s+/).filter(Boolean).length} words
            </span>
            {isJobDescriptionValid ? (
              <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                ✓ Ready
              </span>
            ) : jobDescription.length > 0 ? (
              <span className="rounded-full border border-amber-400/20 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
                Min 10 chars
              </span>
            ) : (
              <span className="rounded-full border border-rose-400/20 bg-rose-400/10 px-2.5 py-1 text-[11px] font-semibold text-rose-300">
                Required
              </span>
            )}
          </div>
        </section>

        <div className="flex flex-col gap-4">
          <section className="rounded-2xl border border-white/10 bg-white/[0.045] p-5 sm:p-6">
            <div className="mb-1 flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-bold text-white">
                Upload Resume <span className="text-rose-400">*</span>
              </h2>
              {resumeFile ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                  <Check className="size-3" />
                  Uploaded
                </span>
              ) : (
                <span className="rounded-full border border-amber-400/20 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
                  * Required
                </span>
              )}
            </div>
         

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(event) => {
                event.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`mt-7 flex min-h-[190px] w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-5 text-center transition ${isDragging
                  ? "border-violet-400/70 bg-violet-500/10"
                  : resumeFile
                    ? "border-emerald-400/35 bg-emerald-400/[0.045]"
                    : "border-white/15 bg-white/[0.015] hover:border-violet-400/45 hover:bg-violet-500/[0.04]"
                }`}
              aria-label={
                resumeFile
                  ? "Choose a different resume file"
                  : "Drop your resume here or click to browse"
              }
            >
              {resumeFile ? (
                <>
                  <span className="mb-2 flex size-12 items-center justify-center rounded-2xl border border-emerald-400/20 bg-emerald-400/10 text-emerald-300">
                    {isPreParsing ? (
                      <Loader2 className="size-6 animate-spin" />
                    ) : (
                      <FileText className="size-6" />
                    )}
                  </span>
                  <span className="max-w-full break-all text-sm font-semibold text-emerald-300">
                    {resumeFile.name}
                  </span>
                  <span className="mt-1 text-xs text-slate-400">
                    {isPreParsing
                      ? "Parsing resume in background..."
                      : parsedResume
                        ? `${formatFileSize(resumeFile.size)} · Parsed & ready for analysis`
                        : `${formatFileSize(resumeFile.size)} · Ready for analysis`}
                  </span>
                  <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                    <RotateCcw className="size-3" />
                    Click or drop to replace
                  </span>
                </>
              ) : (
                <>
                  <span className="mb-2 flex size-12 items-center justify-center rounded-2xl border border-violet-400/20 bg-violet-400/10 text-violet-200">
                    <Upload className="size-6" />
                  </span>
                  <span className="text-sm font-semibold text-white">
                    Drop your resume here min 5MB
                  </span>
                  <span className="mt-1 text-xs text-slate-400">
                    or click to browse files
                  </span>
                  <span className="mt-3 flex gap-1.5">
                    {["PDF", "DOCX", "TXT"].map((type) => (
                      <span
                        key={type}
                        className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-300"
                      >
                        {type}
                      </span>
                    ))}
                  </span>
                </>
              )}
            </button>

            {parsedResume && !isPreParsing && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-violet-400/20 bg-violet-500/[0.08] px-3 py-2">
                <span className="truncate text-xs text-slate-300">
                  {parsedResume.candidate_name
                    ? `Parsed: ${parsedResume.candidate_name}`
                    : "Resume structured data ready"}
                </span>
                <button
                  type="button"
                  onClick={() => setShowPreviewModal(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-violet-400/35 bg-violet-600/25 px-2.5 py-1 text-[11px] font-semibold text-violet-200 transition hover:bg-violet-600/40"
                >
                  <Eye className="size-3.5" />
                  Preview Resume
                </button>
              </div>
            )}

            {fileError && (
              <p
                className="mt-3 flex items-start gap-2 text-xs leading-5 text-rose-300"
                role="alert"
              >
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                {fileError}
              </p>
            )}
          </section>

          {isAiLimitReached && (
            <div
              className="flex flex-col items-start justify-between gap-3 rounded-xl border border-rose-400/35 bg-rose-500/15 p-3 text-xs text-rose-200 sm:flex-row sm:items-center"
              role="alert"
            >
              <span>
                {subInfo?.isExpired
                  ? "Your subscription has expired. Upgrade your plan to run AI Analyses."
                  : isAiDisabled
                    ? "AI Analysis is disabled on your current plan. Upgrade your plan to unlock it."
                    : `You have reached your ${currentPlanName} limit (${aiUsage?.limit ?? 0} AI Analyses). Upgrade to continue.`}
              </span>
              <button
                type="button"
                onClick={() => openUpgradeModal("Your AI Analysis limit has been reached. Upgrade your plan to continue.")}
                className="min-h-[44px] w-full shrink-0 rounded-lg bg-linear-to-r from-violet-600 to-pink-500 px-3 py-1.5 text-center text-[11px] font-bold text-white hover:brightness-110 sm:min-h-0 sm:w-auto"
              >
                Upgrade Plan →
              </button>
            </div>
          )}

          {analysisError && (
            <div
              className="flex items-start gap-2.5 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs leading-5 text-rose-300"
              role="alert"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-rose-400" />
              <span>{analysisError}</span>
            </div>
          )}

          <button
            type="button"
            disabled={!canContinue}
            onClick={continueToAnalysis}
            className={`flex mt-2 min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold transition sm:px-5 sm:text-sm ${canContinue
                ? "border-white/20 bg-linear-to-r from-violet-600 to-cyan-500 text-white shadow-[0_8px_24px_rgba(124,58,237,0.28)] hover:brightness-110"
                : "cursor-not-allowed border-white/10 bg-white/[0.07] text-slate-500"
              }`}
          >
            {isPreParsing ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Parsing Resume...
              </>
            ) : isAnalyzing ? (
              <>
                <Loader2 className="size-4 animate-spin text-white" />
                Validating Data &amp; Generating AI Analysis &amp; Interview Q&amp;A...
              </>
            ) : (
              <>
                Step 2: Validate Data &amp; Proceed to AI Analysis
                <ArrowRight className="size-4 shrink-0" />
              </>
            )}
          </button>
        </div>
      </div>

      <aside className="mt-5 flex items-start gap-3 rounded-2xl border border-violet-300/10 bg-violet-400/[0.055] px-4 py-3.5 sm:items-center">
        <Info className="mt-0.5 size-5 shrink-0 text-violet-300 sm:mt-0" />
        <p className="text-xs leading-5 text-slate-300">
          <span className="font-semibold text-white">Pro tip: </span>
          Both the Job Description and Resume are required. Once both are provided, the Step 2 button will be enabled.
        </p>
      </aside>

      {showPreviewModal && parsedResume && (
        <ParsedResumePreviewModal
          resume={parsedResume}
          onClose={() => setShowPreviewModal(false)}
        />
      )}
    </main>
  )
}
