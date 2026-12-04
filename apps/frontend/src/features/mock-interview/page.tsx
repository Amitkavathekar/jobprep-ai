"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Screen } from "@/types";
import api from "@/lib/axios";
import { SquareSpin } from "@/components/ui/loader";
import LockedBlurOverlay from "@/components/LockedBlurOverlay";
import { getStoredUserId } from "@/utils/user";
import { fetchCurrentUserApi, getCachedUser } from "@/services/userService";
import {
  fetchMySubscriptionApi,
  openUpgradeModal,
  UserSubscriptionInfo,
} from "@/services/subscriptionService";

export interface MockInterviewProps {
  onNavigate?: (s: Screen) => void;
  onComplete?: () => void;
  hasActiveSubscription?: boolean;
  onOpenUpgradeModal?: () => void;
  isStep2Enabled?: boolean;
  onOpenSupportModal?: () => void;
}

export type InterviewType =
  | "all-50"
  | "theory"
  | "system-design"
  | "technical"
  | "output-based"
  | "behavioral";

interface InterviewTypeOption {
  id: InterviewType;
  title: string;
  badge: string;
  icon: string;
  color: string;
  desc: string;
  questionsCount: string;
}

const interviewTypeOptions: InterviewTypeOption[] = [
  {
    id: "all-50",
    title: "50-Question Master Interview",
    badge: "50 Qs Interactive",
    icon: "⚡",
    color: "#ec4899",
    desc: "Complete 50-question end-to-end interactive mock interview across theory, architecture, coding, output snippets & STAR.",
    questionsCount: "50 Master Questions",
  },
  {
    id: "theory",
    title: "Theory & Core Concepts",
    badge: "Fundamentals",
    icon: "📖",
    color: "#7c3aed",
    desc: "Language specs, React internals, event loop, closures, and browser mechanics.",
    questionsCount: "10 Core Questions",
  },
  {
    id: "system-design",
    title: "System Design & Architecture",
    badge: "High-Level",
    icon: "◈",
    color: "#06b6d4",
    desc: "Scalability, micro-frontends, state synchronization, caching & real-time architecture.",
    questionsCount: "10 Design Scenarios",
  },
  {
    id: "technical",
    title: "Technical & Coding",
    badge: "Practical",
    icon: "💻",
    color: "#10b981",
    desc: "Hands-on coding algorithms, custom hook implementations, and state patterns.",
    questionsCount: "10 Coding Problems",
  },
  {
    id: "output-based",
    title: "Output-Based & Snippets",
    badge: "Code Analysis",
    icon: "🧩",
    color: "#f59e0b",
    desc: "Predict console outputs, identify memory leaks, hoisting bugs, and async execution order.",
    questionsCount: "10 Snippet Audits",
  },
  {
    id: "behavioral",
    title: "Behavioral & Situational",
    badge: "STAR Method",
    icon: "🗣️",
    color: "#a855f7",
    desc: "Conflict resolution, engineering trade-offs, tight deadlines, and team leadership.",
    questionsCount: "10 STAR Scenarios",
  },
];

interface QuestionData {
  id: number;
  category: string;
  q: string;
  codeSnippet?: string;
  hint?: string;
}

interface ChatMessage {
  id: string;
  sender: "bot" | "user";
  text: string;
  time: string;
  bulletItems?: string[];
  typeCard?: boolean;
  configCard?: boolean;
  readyCard?: boolean;
  nextQuestionCard?: boolean;
  completeCard?: boolean;
  upgradeCard?: boolean;
  nextQNum?: number;
  answerQIndex?: number;
  evalForQIndex?: number;
  edited?: boolean;
  askedQuestion?: QuestionData;
  askedQIndex?: number;
  lockedQuestions?: QuestionData[];
}

export default function MockInterview({
  onNavigate,
  onComplete,
  hasActiveSubscription = false,
  onOpenUpgradeModal,
  isStep2Enabled = false,
  onOpenSupportModal,
}: MockInterviewProps = {}) {
  const router = useRouter();

  // Dynamic live subscription & accurate feature limits from MongoDB Admin plans
  const [subInfo, setSubInfo] = useState<UserSubscriptionInfo | null>(null);

  useEffect(() => {
    fetchMySubscriptionApi().then((data) => {
      if (data) setSubInfo(data);
    });

    const handleSync = () => {
      fetchMySubscriptionApi().then((data) => {
        if (data) setSubInfo(data);
      });
    };

    window.addEventListener("subscription-updated", handleSync);
    window.addEventListener("subscription-usage-updated", handleSync);
    return () => {
      window.removeEventListener("subscription-updated", handleSync);
      window.removeEventListener("subscription-usage-updated", handleSync);
    };
  }, []);

  const isSubActive = Boolean(subInfo ? subInfo.hasActiveSubscription && !subInfo.isExpired : hasActiveSubscription);
  const mockUsage = subInfo?.usage?.mockInterviews;
  const isUnlimitedMock = Boolean(mockUsage?.isUnlimited);
  const isMockDisabled = Boolean(
    subInfo &&
      (subInfo.isExpired ||
        subInfo.featurePermissions?.aiMockInterviews === false ||
        mockUsage?.isDisabled)
  );
  const isLimitReached = Boolean(mockUsage?.limitReached || isMockDisabled);
  const currentPlanName = subInfo?.plan?.name || (isSubActive ? "Active Plan" : "Free");
  const hasSpeechAccess = Boolean(
    subInfo ? !subInfo.isExpired && subInfo.featurePermissions?.aiMockInterviews !== false : true
  );

  const [phase, setPhase] = useState<"setup" | "interview" | "feedback">(
    "setup"
  );

  // Dynamic user profile & uploaded JD details synced from backend
  const [targetRoleInfo, setTargetRoleInfo] = useState<{
    hasJd?: boolean;
    resumeId?: string;
    jobTitle: string;
    company: string;
    skills: string[];
    experience: string;
    matchScore: number;
    jobDescription?: string;
  }>({
    hasJd: undefined,
    jobTitle: "",
    company: "",
    skills: [],
    experience: "",
    matchScore: 0,
  });

  const [isLoadingTargetRole, setIsLoadingTargetRole] = useState<boolean>(true);
  const [isGeneratingQuestions, setIsGeneratingQuestions] = useState<boolean>(false);
  const [generationError, setGenerationError] = useState<string | null>(null);

  const [currentUser, setCurrentUser] = useState<{
    id: string;
    name: string;
    email: string;
    avatarUrl?: string;
  }>({
    id: "usr_guest",
    name: "Candidate",
    email: "candidate@jobprep.ai",
    avatarUrl: "",
  });
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  // Dynamic Questions - strictly from JD!
  const [sessionQuestions, setSessionQuestions] = useState<QuestionData[]>([]);
  // Snapshot of questions locked when an interview starts so background syncs cannot alter active Qs
  const [lockedInterviewQuestions, setLockedInterviewQuestions] = useState<QuestionData[]>([]);

  // Selection configurations
  const [selectedType, setSelectedType] = useState<InterviewType>("all-50");
  const [targetQuestionCount, setTargetQuestionCount] = useState<number>(10);
  const [difficulty, setDifficulty] = useState<"Easy" | "Medium" | "Hard">(
    "Medium"
  );
  const [selectedMode, setSelectedMode] = useState<"text" | "voice">("voice");

  // Chat message state
  const [chatInputText, setChatInputText] = useState("");
  const [isBotTyping, setIsBotTyping] = useState(false);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState<string>("");
  const [isReEvaluatingEdit, setIsReEvaluatingEdit] = useState<boolean>(false);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const chatStreamRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);

  // Dynamic Chat Messages state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: "msg-2",
      sender: "bot",
      text: "",
      time: "Just now",
      configCard: true,
    },
    {
      id: "msg-3",
      sender: "bot",
      text: "Your session setup is configured! Click below to launch your interactive interview with real-time Groq AI feedback:",
      time: "Just now",
      readyCard: true,
    },
  ]);

  const [chatInterviewActive, setChatInterviewActive] = useState(false);
  const [chatQIndex, setChatQIndex] = useState(0);
  const [chatAnswers, setChatAnswers] = useState<string[]>([]);
  const chatEvaluationsRef = useRef<any[]>([]);
  const chatScorecardPromiseRef = useRef<Promise<any> | null>(null);
  const chatScorecardResultRef = useRef<any>(null);
  const lastSyncedJdRef = useRef<string>("");
  const generationReqIdRef = useRef<number>(0);
  const isGeneratingRef = useRef<boolean>(false);
  const questionsGeneratedRef = useRef<boolean>(false);
  const syncTargetRoleRef = useRef<() => void>(() => {});

  // Live session state
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [recording, setRecording] = useState(false);
  const [answer, setAnswer] = useState("");
  const [timer, setTimer] = useState(0);
  const [userAnswers, setUserAnswers] = useState<string[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Scorecard state evaluated via Groq AI
  const [isEvaluatingScorecard, setIsEvaluatingScorecard] = useState(false);
  const [scorecardData, setScorecardData] = useState<{
    overallScore: number;
    recommendation: string;
    aspects: { aspect: string; score: number; note: string }[];
  }>({
    overallScore: 0,
    recommendation: "Evaluating Performance...",
    aspects: [],
  });

  const selectedOptionInfo = interviewTypeOptions.find(
    (o) => o.id === selectedType
  );

  const formatChatQuestionText = (
    qObj: QuestionData,
    index: number,
    total: number,
    fallbackCategory?: string
  ) => {
    const snippetBlock = qObj.codeSnippet
      ? `\n\n\`\`\`\n${qObj.codeSnippet}\n\`\`\``
      : "";
    return `❓ *Question ${index + 1} of ${total}* (${fallbackCategory || qObj.category}):\n\n"${qObj.q}"${snippetBlock}`;
  };

  const formatEvaluationMessageText = (evalData: any) => {
   

    return [
      `🎯 *${evalData.verdict || "Evaluated"}* · *AI Accuracy Score: ${evalData.score}/100*`,
     
      evalData.modelAnswer ? `• **Verified Model Answer**: "${evalData.modelAnswer}"` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  };

  const getClientStoredJd = (uid?: string): string => {
    if (typeof window === "undefined") return "";
    let jd =
      (uid ? localStorage.getItem(`jobprep_jd_${uid}`) : null) ||
      localStorage.getItem("jobprep_jd") ||
      "";
    if (!jd || jd.trim().length < 10) {
      try {
        const rawAnalysis =
          (uid ? localStorage.getItem(`jobprep_latest_analysis_${uid}`) : null) ||
          localStorage.getItem("jobprep_latest_analysis");
        if (rawAnalysis) {
          const parsed = JSON.parse(rawAnalysis);
          if (parsed?.jobDescription && typeof parsed.jobDescription === "string") {
            jd = parsed.jobDescription.trim();
          }
        }
      } catch {}
    }
    return jd;
  };

  // Helper to fetch dynamic questions generated strictly from user's latest updated JD & Resume
  const fetchJdQuestions = async (
    type: InterviewType = selectedType,
    count: number = targetQuestionCount,
    diff: "Easy" | "Medium" | "Hard" = difficulty,
    overrides?: { localJd?: string; roleTitle?: string; resumeId?: string }
  ): Promise<QuestionData[] | null> => {
    if (isGeneratingRef.current) {
      return null;
    }
    if (questionsGeneratedRef.current && sessionQuestions.length > 0) {
      return sessionQuestions;
    }

    isGeneratingRef.current = true;
    const reqId = ++generationReqIdRef.current;
    setIsGeneratingQuestions(true);
    setGenerationError(null);

    const categoryTitle =
      interviewTypeOptions.find((o) => o.id === type)?.title || "Theory & Core Concepts";

    const uid = getStoredUserId();
    const localJd =
      overrides?.localJd ||
      getClientStoredJd(uid) ||
      targetRoleInfo.jobDescription ||
      "";

    const storedResumeId =
      overrides?.resumeId ||
      (typeof window !== "undefined"
        ? (uid ? localStorage.getItem(`jobprep_resume_id_${uid}`) : null) ||
          localStorage.getItem("jobprep_resume_id") ||
          ""
        : "");

    try {
      const res = await api.post("/mock-interview/generate-questions", {
        category: categoryTitle,
        count: count,
        difficulty: diff,
        roleTitle: overrides?.roleTitle ?? targetRoleInfo.jobTitle,
        localJd: localJd || undefined,
        resumeId: storedResumeId || undefined,
      });

      if (reqId !== generationReqIdRef.current) return null;

      if (res.data?.success && Array.isArray(res.data.data) && res.data.data.length > 0) {
        questionsGeneratedRef.current = true;
        setSessionQuestions(res.data.data);
        return res.data.data;
      } else {
        questionsGeneratedRef.current = false;
        setGenerationError(
          res.data?.message || "Failed to generate questions according to your uploaded JD."
        );
        setSessionQuestions([]);
        return null;
      }
    } catch (err: any) {
      if (reqId !== generationReqIdRef.current) return null;
      questionsGeneratedRef.current = false;
      const msg =
        err.response?.data?.message ||
        "Could not generate questions. Please make sure you have uploaded a Job Description in Job & Resume or ATS section.";
      setGenerationError(msg);
      setSessionQuestions([]);
      if (err.response?.status === 403 || err.response?.data?.limitReached) {
        if (err.response?.data?.data) setSubInfo(err.response.data.data);
      }
      return null;
    } finally {
      if (reqId === generationReqIdRef.current) {
        isGeneratingRef.current = false;
        setIsGeneratingQuestions(false);
      }
    }
  };

  const loadUserFromStorage = (uidOverride?: string) => {
    const uid = uidOverride ?? getStoredUserId();
    try {
      const cached = getCachedUser() as Record<string, any> | null;
      const raw = localStorage.getItem("user");
      const parsed = raw ? JSON.parse(raw) : {};
      const u = { ...parsed, ...(cached || {}) };
      if (u && Object.keys(u).length > 0) {
        const nextAvatar = u?.avatarUrl || u?.avatar_url || "";
        setAvatarLoadError(false);
        setCurrentUser({
          id: uid || u?.id || u?._id || "usr_guest",
          name: u?.fullName || u?.full_name || u?.name || "Candidate",
          email: u?.email || "candidate@jobprep.ai",
          avatarUrl: typeof nextAvatar === "string" ? nextAvatar : "",
        });
      }
    } catch {}
  };

  const syncTargetRole = async () => {
    const uid = getStoredUserId();
    loadUserFromStorage(uid);

    const localJd = getClientStoredJd(uid).trim();
    const storedResumeId =
      typeof window !== "undefined"
        ? (uid ? localStorage.getItem(`jobprep_resume_id_${uid}`) : null) ||
          localStorage.getItem("jobprep_resume_id") ||
          ""
        : "";

    setIsLoadingTargetRole(true);

    try {
      const res = await api.post("/mock-interview/target-role", {
        localJd: localJd || undefined,
        resumeId: storedResumeId || undefined,
      });
      if (res.data?.success && res.data.data) {
        const info = res.data.data;
        setTargetRoleInfo(info);
        const effectiveJd = (info.jobDescription || localJd || "").trim();

        if (!info.hasJd) {
          lastSyncedJdRef.current = "";
          generationReqIdRef.current += 1;
          isGeneratingRef.current = false;
          questionsGeneratedRef.current = false;
          setIsGeneratingQuestions(false);
          setGenerationError(null);
          setSessionQuestions([]);
          setLockedInterviewQuestions([]);
          setChatInterviewActive(false);
        } else if (effectiveJd !== lastSyncedJdRef.current) {
          lastSyncedJdRef.current = effectiveJd;
          generationReqIdRef.current += 1;
          isGeneratingRef.current = false;
          questionsGeneratedRef.current = false;
          setIsGeneratingQuestions(false);
          setGenerationError(null);
          setSessionQuestions([]);
          setChatInterviewActive(false);
          setLockedInterviewQuestions([]);
          setChatQIndex(0);
          setChatAnswers([]);
          chatEvaluationsRef.current = [];
        }
      }
    } catch {
    } finally {
      setIsLoadingTargetRole(false);
    }
  };

  syncTargetRoleRef.current = () => {
    syncTargetRole();
  };

  // Fetch candidate target role and latest JD from backend and sync automatically on upload/paste
  useEffect(() => {
    fetchCurrentUserApi().catch(() => {});
    syncTargetRole();

    const handleSyncEvent = () => {
      syncTargetRoleRef.current();
    };
    const handleProfileUpdate = () => {
      loadUserFromStorage();
    };

    window.addEventListener("storage", handleSyncEvent);
    window.addEventListener("user-profile-updated", handleProfileUpdate);
    window.addEventListener("jobprep_unlocked", handleSyncEvent);
    window.addEventListener("jobprep_jd_changed", handleSyncEvent);
    window.addEventListener("jobprep_jd_synced", handleSyncEvent);
    window.addEventListener("focus", handleSyncEvent);

    return () => {
      window.removeEventListener("storage", handleSyncEvent);
      window.removeEventListener("user-profile-updated", handleProfileUpdate);
      window.removeEventListener("jobprep_unlocked", handleSyncEvent);
      window.removeEventListener("jobprep_jd_changed", handleSyncEvent);
      window.removeEventListener("jobprep_jd_synced", handleSyncEvent);
      window.removeEventListener("focus", handleSyncEvent);
    };
  }, []);

  const resetChatProgressForNewConfig = () => {
    generationReqIdRef.current += 1;
    isGeneratingRef.current = false;
    questionsGeneratedRef.current = false;
    setIsGeneratingQuestions(false);
    setSessionQuestions([]);
    setGenerationError(null);
    if (chatInterviewActive) {
      setChatInterviewActive(false);
      setLockedInterviewQuestions([]);
      setChatQIndex(0);
      setChatAnswers([]);
      setEditingMsgId(null);
      setEditingText("");
      chatEvaluationsRef.current = [];
      chatScorecardPromiseRef.current = null;
      chatScorecardResultRef.current = null;
    }
  };

  const handleResetSession = () => {
    generationReqIdRef.current += 1;
    isGeneratingRef.current = false;
    questionsGeneratedRef.current = false;
    setIsGeneratingQuestions(false);
    setSessionQuestions([]);
    setLockedInterviewQuestions([]);
    setGenerationError(null);
    setChatInterviewActive(false);
    setChatQIndex(0);
    setChatAnswers([]);
    setUserAnswers([]);
    setCurrentQIndex(0);
    setAnswer("");
    setEditingMsgId(null);
    setEditingText("");
    chatEvaluationsRef.current = [];
    chatScorecardPromiseRef.current = null;
    chatScorecardResultRef.current = null;
    setChatMessages((prev) =>
      prev.filter((m) => m.configCard || m.readyCard || m.id.startsWith("msg-"))
    );
  };

  const handleSelectType = (typeId: InterviewType) => {
    setSelectedType(typeId);
    resetChatProgressForNewConfig();
  };

  const handleSelectDifficulty = (lvl: "Easy" | "Medium" | "Hard") => {
    setDifficulty(lvl);
    resetChatProgressForNewConfig();
  };

  const handleSelectCount = (count: number) => {
    setTargetQuestionCount(count);
    resetChatProgressForNewConfig();
  };

  // Active questions are strictly derived from JD (ZERO dummy questions); locked once interview starts
  const activeQuestions = sessionQuestions;
  const interviewQuestions =
    lockedInterviewQuestions.length > 0 ? lockedInterviewQuestions : activeQuestions;
  const currentQuestion = interviewQuestions[currentQIndex] || interviewQuestions[0] || null;

  // Auto-scroll chat inside its inner scroll container only
  useEffect(() => {
    if (chatStreamRef.current) {
      chatStreamRef.current.scrollTo({
        top: chatStreamRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [chatMessages, isBotTyping]);

  // Voice recording timer
  useEffect(() => {
    if (recording) {
      timerRef.current = setInterval(() => setTimer((t) => t + 1), 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [recording]);

  const formatTime = (s: number) =>
    `${Math.floor(s / 60)
      .toString()
      .padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;

  const handleStartRecording = () => {
    if (!hasSpeechAccess) {
      openUpgradeModal(
        "Live Speech & Confidence Analysis is a Pro feature. Upgrade your plan to continue."
      );
      return;
    }
    setRecording(true);
    setTimer(0);
  };
  const handleStopRecording = () => {
    setRecording(false);
  };

  // Alex Chatbot interaction using Groq API
  const triggerUserQuery = async (userQueryText: string) => {
    const nowTime = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    const userMsgId = `user-${Date.now()}`;
    const newUserMsg: ChatMessage = {
      id: userMsgId,
      sender: "user",
      text: userQueryText,
      time: nowTime,
      answerQIndex: chatInterviewActive ? chatQIndex : undefined,
    };

    setChatMessages((prev) => [...prev, newUserMsg]);
    setIsBotTyping(true);

    const uid = getStoredUserId();
    const activeLocalJd =
      getClientStoredJd(uid) || targetRoleInfo.jobDescription || "";

    // If an interactive chat interview is in progress, evaluate answer using Groq API
    if (chatInterviewActive) {
      const questionsToUse = interviewQuestions;
      const displayedQuestionMsg = [...chatMessages]
        .reverse()
        .find((m) => m.sender === "bot" && m.askedQIndex === chatQIndex && m.askedQuestion);
      const currentQObj = displayedQuestionMsg?.askedQuestion || questionsToUse[chatQIndex];
      const isLast = chatQIndex >= questionsToUse.length - 1;

      try {
        const evalRes = await api.post("/mock-interview/evaluate-answer", {
          question: currentQObj?.q || "Interview Question",
          codeSnippet: currentQObj?.codeSnippet,
          category: currentQObj?.category || selectedOptionInfo?.title,
          hint: currentQObj?.hint,
          answer: userQueryText,
          difficulty,
          roleTitle: targetRoleInfo.jobTitle,
          localJd: activeLocalJd || undefined,
        });

        const evalData = evalRes.data?.data;
        if (!evalRes.data?.success || !evalData || typeof evalData.score !== "number") {
          throw new Error(evalRes.data?.message || "Invalid evaluation response received.");
        }

        const nextEvaluations = [...chatEvaluationsRef.current];
        nextEvaluations[chatQIndex] = evalData;
        chatEvaluationsRef.current = nextEvaluations;

        const nextChatAnswers = [...chatAnswers];
        nextChatAnswers[chatQIndex] = userQueryText;
        setChatAnswers(nextChatAnswers);

        const evalMsg: ChatMessage = {
          id: `bot-eval-${Date.now()}`,
          sender: "bot",
          text: formatEvaluationMessageText(evalData),
          time: nowTime,
          evalForQIndex: chatQIndex,
        };

        if (!isLast) {
          const nextIdx = chatQIndex + 1;
          if (!isSubActive && nextIdx >= 2) {
            const remainingQs = questionsToUse.slice(2);
            setChatInterviewActive(false);
            const lockedPreviewMsg: ChatMessage = {
              id: `bot-upgrade-${Date.now() + 1}`,
              sender: "bot",
              text: `🔒 *FREE PLAN LIMIT (2 / ${questionsToUse.length} QUESTIONS)*\n\nYou have completed the 2 free practice questions! Upgrade your membership plan to unlock Questions 3 to ${questionsToUse.length} with live Groq AI evaluation.`,
              time: nowTime,
              lockedQuestions: remainingQs,
              upgradeCard: true,
            };
            setChatMessages((prev) => [...prev, evalMsg, lockedPreviewMsg]);
          } else {
            setChatQIndex(nextIdx);
            const nextQ = questionsToUse[nextIdx];

            const nextQMsg: ChatMessage = {
              id: `bot-auto-q-${Date.now() + 1}`,
              sender: "bot",
              text: formatChatQuestionText(
                nextQ,
                nextIdx,
                questionsToUse.length,
                selectedOptionInfo?.title
              ),
              time: nowTime,
              askedQuestion: nextQ,
              askedQIndex: nextIdx,
            };

            setChatMessages((prev) => [...prev, evalMsg, nextQMsg]);
          }
        } else {
          chatScorecardResultRef.current = null;
          chatScorecardPromiseRef.current = submitScorecardToBackend(
            nextChatAnswers,
            nextEvaluations,
            questionsToUse
          );

          const completionMsg: ChatMessage = {
            id: `bot-complete-${Date.now() + 1}`,
            sender: "bot",
            text: `🎉 *INTERVIEW SESSION COMPLETED!*\n\nYou completed all ${questionsToUse.length} questions for ${targetRoleInfo.jobTitle || selectedOptionInfo?.title} (${difficulty}). Click below to view your accurate AI performance scorecard.`,
            time: nowTime,
            completeCard: true,
          };

          setChatMessages((prev) => [...prev, evalMsg, completionMsg]);
        }
      } catch (err: any) {
        console.error("Evaluation error:", err);
        setChatMessages((prev) =>
          prev.map((m) => (m.id === userMsgId ? { ...m, answerQIndex: undefined } : m))
        );
        if (err?.response?.status === 403 || err?.response?.data?.limitReached) {
          const msg =
            err?.response?.data?.message ||
            "Your Mock Interview plan limit has been reached. Upgrade your plan to continue.";
          if (err?.response?.data?.data) setSubInfo(err.response.data.data);
          const upgradeMsg: ChatMessage = {
            id: `bot-upgrade-${Date.now()}`,
            sender: "bot",
            text: `🔒 *PLAN LIMIT REACHED*\n\n${msg}`,
            time: nowTime,
            upgradeCard: true,
          };
          setChatMessages((prev) => [...prev, upgradeMsg]);
          openUpgradeModal(msg);
          return;
        }
        const errMessage =
          err?.response?.data?.message ||
          err?.message ||
          "Could not evaluate your answer accurately right now. Please resend your answer to retry.";
        const errorEvalMsg: ChatMessage = {
          id: `bot-eval-err-${Date.now()}`,
          sender: "bot",
          text: `⚠️ *Evaluation Error*: ${errMessage}\n\nPlease resubmit your answer for Question ${chatQIndex + 1} so we can evaluate it accurately.`,
          time: nowTime,
        };
        setChatMessages((prev) => [...prev, errorEvalMsg]);
      } finally {
        setIsBotTyping(false);
      }
      return;
    }

    // Standard Interview Coach Chat with Alex via Groq API
    try {
      const res = await api.post("/mock-interview/chat", {
        message: userQueryText,
        history: chatMessages.slice(-6).map((m) => ({ sender: m.sender, text: m.text })),
        targetRole: targetRoleInfo.jobTitle,
        category: selectedOptionInfo?.title,
        localJd: activeLocalJd || undefined,
      });

      const data = res.data?.data || {};
      const newBotMsg: ChatMessage = {
        id: `bot-${Date.now()}`,
        sender: "bot",
        text: data.text || "I have analyzed your query.",
        time: nowTime,
        bulletItems: Array.isArray(data.bulletItems) && data.bulletItems.length > 0 ? data.bulletItems : undefined,
      };

      setChatMessages((prev) => [...prev, newBotMsg]);
    } catch (err: any) {
      if (err?.response?.status === 403 || err?.response?.data?.limitReached) {
        const msg =
          err?.response?.data?.message ||
          "Your Mock Interview plan limit has been reached. Upgrade your plan to continue.";
        if (err?.response?.data?.data) setSubInfo(err.response.data.data);
        const upgradeMsg: ChatMessage = {
          id: `bot-upgrade-${Date.now()}`,
          sender: "bot",
          text: `🔒 *PLAN LIMIT REACHED*\n\n${msg}`,
          time: nowTime,
          upgradeCard: true,
        };
        setChatMessages((prev) => [...prev, upgradeMsg]);
        openUpgradeModal(msg);
        return;
      }
      const errMsg =
        err?.response?.data?.message ||
        "Could not reach the AI interview coach right now. Please try again.";
      const newBotMsg: ChatMessage = {
        id: `bot-err-${Date.now()}`,
        sender: "bot",
        text: `⚠️ ${errMsg}`,
        time: nowTime,
      };
      setChatMessages((prev) => [...prev, newBotMsg]);
    } finally {
      setIsBotTyping(false);
    }
  };

  const handleSaveEditedAnswer = async (msg: ChatMessage) => {
    const trimmed = editingText.trim();
    if (!trimmed || typeof msg.answerQIndex !== "number" || isReEvaluatingEdit || isBotTyping) {
      return;
    }

    const qIdx = msg.answerQIndex;
    const questionsToUse = interviewQuestions;
    const displayedQuestionMsg = [...chatMessages]
      .reverse()
      .find((m) => m.sender === "bot" && m.askedQIndex === qIdx && m.askedQuestion);
    const qObj = displayedQuestionMsg?.askedQuestion || questionsToUse[qIdx];
    if (!qObj) return;

    const uid = getStoredUserId();
    const activeLocalJd =
      getClientStoredJd(uid) || targetRoleInfo.jobDescription || "";
    const nowTime = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    setIsReEvaluatingEdit(true);
    try {
      const evalRes = await api.post("/mock-interview/evaluate-answer", {
        question: qObj.q,
        codeSnippet: qObj.codeSnippet,
        category: qObj.category || selectedOptionInfo?.title,
        hint: qObj.hint,
        answer: trimmed,
        difficulty,
        roleTitle: targetRoleInfo.jobTitle,
        localJd: activeLocalJd || undefined,
      });

      const evalData = evalRes.data?.data;
      if (!evalRes.data?.success || !evalData || typeof evalData.score !== "number") {
        throw new Error(evalRes.data?.message || "Invalid evaluation response received.");
      }

      const nextEvaluations = [...chatEvaluationsRef.current];
      nextEvaluations[qIdx] = evalData;
      chatEvaluationsRef.current = nextEvaluations;

      const nextAnswers = [...chatAnswers];
      nextAnswers[qIdx] = trimmed;
      setChatAnswers(nextAnswers);

      setChatMessages((prev) =>
        prev.map((m) => {
          if (m.id === msg.id) {
            return { ...m, text: trimmed, time: nowTime, edited: true };
          }
          if (m.evalForQIndex === qIdx) {
            return {
              ...m,
              text: formatEvaluationMessageText(evalData),
              time: nowTime,
            };
          }
          return m;
        })
      );

      setEditingMsgId(null);
      setEditingText("");

      // Refresh scorecard if the session has already completed all questions
      if (
        questionsToUse.length > 0 &&
        nextAnswers.length >= questionsToUse.length &&
        nextEvaluations.filter(Boolean).length >= questionsToUse.length
      ) {
        chatScorecardResultRef.current = null;
        chatScorecardPromiseRef.current = submitScorecardToBackend(
          nextAnswers,
          nextEvaluations,
          questionsToUse
        );
      }
    } catch (err: any) {
      console.error("Re-evaluation error:", err);
      const errMessage =
        err?.response?.data?.message ||
        err?.message ||
        "Could not re-evaluate the edited answer right now.";
      toast.error(errMessage);
    } finally {
      setIsReEvaluatingEdit(false);
    }
  };

  const handleSendMessage = () => {
    if (!chatInputText.trim() || isBotTyping) return;
    const query = chatInputText.trim();
    setChatInputText("");
    if (chatInputRef.current) {
      chatInputRef.current.style.height = "auto";
    }
    triggerUserQuery(query);
  };

  const handleStartChatInterview = async () => {
    if (isLimitReached || (subInfo && !isUnlimitedMock && typeof mockUsage?.remaining === "number" && mockUsage.remaining <= 0)) {
      openUpgradeModal("Your plan limit has been reached. Upgrade your plan to continue.");
      return;
    }

    if (!targetRoleInfo.hasJd) {
      toast.warning(
        "No Job Description (JD) found for your account! Please upload your target JD in the ATS Resume Analyzer or Resume section first."
      );
      return;
    }
    if (isGeneratingRef.current || isGeneratingQuestions || chatInterviewActive) {
      return;
    }

    let questionsToUse = [...activeQuestions];
    if (questionsToUse.length === 0) {
      const generated = await fetchJdQuestions(selectedType, targetQuestionCount, difficulty);
      if (!generated || generated.length === 0) {
        return;
      }
      questionsToUse = [...generated];
    }

    setLockedInterviewQuestions(questionsToUse);
    const firstQ = questionsToUse[0];
    const nowTime = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    const questionMsg: ChatMessage = {
      id: `bot-q-${Date.now()}`,
      sender: "bot",
      text: formatChatQuestionText(
        firstQ,
        0,
        questionsToUse.length,
        selectedOptionInfo?.title
      ),
      time: nowTime,
      askedQuestion: firstQ,
      askedQIndex: 0,
    };

    setChatMessages((prev) => {
      const initialSetupCards = prev.filter(
        (m) => m.configCard || m.readyCard || m.id.startsWith("msg-")
      );
      return [...initialSetupCards, questionMsg];
    });
    setChatInterviewActive(true);
    setChatQIndex(0);
    setChatAnswers([]);
    setEditingMsgId(null);
    setEditingText("");
    chatEvaluationsRef.current = [];
    chatScorecardPromiseRef.current = null;
    chatScorecardResultRef.current = null;
  };

  const handleNextChatQuestion = () => {
    const questionsToUse = interviewQuestions;
    const nextIdx = chatQIndex + 1;
    const nowTime = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    if (!isSubActive && nextIdx >= 2) {
      setChatInterviewActive(false);
      const lockedPreviewMsg: ChatMessage = {
        id: `bot-upgrade-${Date.now()}`,
        sender: "bot",
        text: `🔒 *FREE PLAN LIMIT (2 / ${questionsToUse.length} QUESTIONS)*\n\nUpgrade your membership plan to unlock Questions 3 to ${questionsToUse.length} with live Groq AI evaluation.`,
        time: nowTime,
        lockedQuestions: questionsToUse.slice(2),
        upgradeCard: true,
      };
      setChatMessages((prev) => [...prev, lockedPreviewMsg]);
      return;
    }

    setChatQIndex(nextIdx);
    const nextQ = questionsToUse[nextIdx];

    const questionMsg: ChatMessage = {
      id: `bot-q-${Date.now()}`,
      sender: "bot",
      text: formatChatQuestionText(
        nextQ,
        nextIdx,
        questionsToUse.length,
        selectedOptionInfo?.title
      ),
      time: nowTime,
      askedQuestion: nextQ,
      askedQIndex: nextIdx,
    };

    setChatMessages((prev) => [...prev, questionMsg]);
  };

  // Phase 2 Live session handlers
  const handleStartInterview = async () => {
    if (isLimitReached || (subInfo && !isUnlimitedMock && typeof mockUsage?.remaining === "number" && mockUsage.remaining <= 0)) {
      openUpgradeModal("Your plan limit has been reached. Upgrade your plan to continue.");
      return;
    }

    if (!targetRoleInfo.hasJd) {
      toast.warning(
        "No Job Description (JD) found for your account! Please upload your target JD in the ATS Resume Analyzer or Resume section first."
      );
      return;
    }
    if (isGeneratingRef.current || isGeneratingQuestions || chatInterviewActive) {
      return;
    }

    let questionsToUse = [...activeQuestions];
    if (questionsToUse.length === 0) {
      const generated = await fetchJdQuestions(selectedType, targetQuestionCount, difficulty);
      if (!generated || generated.length === 0) {
        return;
      }
      questionsToUse = [...generated];
    }
    setLockedInterviewQuestions(questionsToUse);
    setCurrentQIndex(0);
    setUserAnswers([]);
    setAnswer("");
    setTimer(0);
    setRecording(false);
    chatEvaluationsRef.current = [];
    chatScorecardPromiseRef.current = null;
    chatScorecardResultRef.current = null;
    setPhase("interview");
  };

  const submitScorecardToBackend = async (
    updatedAnswers: string[],
    evaluations?: any[],
    questionsSnapshot?: QuestionData[]
  ) => {
    try {
      const currentUserId = getStoredUserId();
      const activeLocalJd =
        getClientStoredJd(currentUserId) || targetRoleInfo.jobDescription || "";
      const questionsForScorecard = questionsSnapshot || interviewQuestions;

      const res = await api.post("/mock-interview/scorecard", {
        interviewType: selectedType,
        difficulty,
        questions: questionsForScorecard.map((q) => ({
          q: q.q,
          category: q.category,
          codeSnippet: q.codeSnippet,
          hint: q.hint,
        })),
        answers: updatedAnswers,
        evaluations:
          evaluations && evaluations.length > 0 ? evaluations : undefined,
        roleTitle: targetRoleInfo.jobTitle,
        localJd: activeLocalJd || undefined,
        userId: currentUserId || undefined,
      });

      if (res.data?.success && res.data.data) {
        chatScorecardResultRef.current = res.data.data;
        setScorecardData(res.data.data);
      }

      if (typeof window !== "undefined") {
        if (currentUserId) {
          const cur = parseInt(localStorage.getItem(`jobprep_interview_count_${currentUserId}`) || "0", 10);
          localStorage.setItem(`jobprep_interview_count_${currentUserId}`, String(cur + 1));
        }
        window.dispatchEvent(new Event("jobprep_interviews_updated"));
        window.dispatchEvent(new Event("activity-updated"));
        window.dispatchEvent(new Event("subscription-usage-updated"));
      }

      return res.data?.data || null;
    } catch (err) {
      console.error("Scorecard evaluation error:", err);
      return null;
    }
  };

  const handleFinishRoundAndScorecard = async (
    updatedAnswers: string[],
    evaluationsOverride?: any[],
    questionsSnapshot?: QuestionData[]
  ) => {
    setIsEvaluatingScorecard(true);
    setPhase("feedback");

    try {
      if (chatScorecardResultRef.current) {
        setScorecardData(chatScorecardResultRef.current);
      } else if (chatScorecardPromiseRef.current) {
        await chatScorecardPromiseRef.current;
      } else {
        await submitScorecardToBackend(
          updatedAnswers,
          evaluationsOverride,
          questionsSnapshot
        );
      }
    } catch (err) {
      console.error("Scorecard evaluation error:", err);
    } finally {
      setIsEvaluatingScorecard(false);
    }
  };

  const handleNextQuestion = () => {
    const nextAnswers = [...userAnswers, answer];
    setUserAnswers(nextAnswers);
    setAnswer("");
    setTimer(0);
    setRecording(false);

    if (currentQIndex < interviewQuestions.length - 1) {
      setCurrentQIndex((q) => q + 1);
    } else {
      handleFinishRoundAndScorecard(nextAnswers);
    }
  };

  // PHASE 1: SETUP
  if (phase === "setup") {
    if (isMockDisabled) {
      return (
        <div className="fade-in page-container flex min-h-[480px] items-center justify-center p-6">
          <div className="glass max-w-lg rounded-2xl border border-violet-500/35 p-8 text-center">
            <div className="mb-3 text-4xl">🔒</div>
            <h2 className="text-xl font-extrabold text-white">
              {subInfo?.isExpired ? "Subscription Expired" : "Mock Interview Locked"}
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              {subInfo?.isExpired
                ? "Your membership plan has expired. Upgrade or renew your plan to continue practicing Mock Interviews."
                : "AI Mock Interviews are not enabled on your current membership plan. Upgrade your plan to unlock access."}
            </p>
            <button
              type="button"
              className="btn-primary mt-5 px-6 py-2.5 text-sm font-bold"
              onClick={() =>
                openUpgradeModal(
                  subInfo?.isExpired
                    ? "Your subscription has expired. Upgrade your plan to continue."
                    : "AI Mock Interviews are not enabled on your current plan. Upgrade your plan to unlock access."
                )
              }
            >
              ⚡ Upgrade Plan →
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        className="fade-in mx-auto flex h-[calc(100svh-6.5rem)] min-h-0 w-full max-w-7xl flex-col overflow-hidden lg:h-[calc(100svh-3rem)] 2xl:max-w-screen-2xl"
      >
        <div
          className="glass fade-in mx-auto flex h-full min-h-0 w-full max-w-[1120px] flex-1 flex-col overflow-hidden rounded-2xl border border-violet-500/35 shadow-[0_10px_40px_rgba(7,7,26,0.6)]"
        >
          {/* Chatbot Header */}
          <div
            className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-violet-600/12 px-4 py-3 sm:px-5 sm:py-3.5"
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: "50%",
                  background: "linear-gradient(135deg, #7c3aed, #06b6d4)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 20,
                  position: "relative",
                  flexShrink: 0,
                }}
                className="pulse-glow"
              >
                🤖
                <span
                  style={{
                    position: "absolute",
                    bottom: 0,
                    right: 0,
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    background: "#10b981",
                    border: "2px solid #07071a",
                  }}
                />
              </div>
              <div>
                <div
                  className="flex flex-wrap items-center gap-2 text-sm font-bold text-white sm:text-[15px]"
                >
                  <span> AI Interview Chatbot Assistant</span>
                  
                </div>
              </div>
            </div>

            {/* Header Right Status Badge */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
             
            </div>
          </div>

          {/* Chatbot Message Stream */}
          <div
            ref={chatStreamRef}
            className="custom-scrollbar flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain bg-[#07071a]/30 p-3 sm:gap-4.5 sm:p-5"
          >
            {chatMessages.map((msg) => {
              const isUser = msg.sender === "user";
              return (
                <div
                  key={msg.id}
                  style={{
                    display: "flex",
                    gap: 12,
                    alignItems: "flex-start",
                    flexDirection: isUser ? "row-reverse" : "row",
                  }}
                >
                  {isUser && currentUser.avatarUrl && !avatarLoadError ? (
                    <img
                      src={currentUser.avatarUrl}
                      alt={currentUser.name || "User Avatar"}
                      onError={() => setAvatarLoadError(true)}
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: "50%",
                        objectFit: "cover",
                        flexShrink: 0,
                        marginTop: 2,
                        border: "1px solid rgba(139, 92, 246, 0.45)",
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: "50%",
                        background: isUser
                          ? "linear-gradient(135deg, #06b6d4, #10b981)"
                          : "linear-gradient(135deg, #7c3aed, #06b6d4)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: isUser ? 12 : 15,
                        flexShrink: 0,
                        marginTop: 2,
                        fontWeight: 700,
                        color: "white",
                      }}
                    >
                      {isUser
                        ? currentUser.name
                            .split(/\s+/)
                            .filter(Boolean)
                            .slice(0, 2)
                            .map((part) => part[0])
                            .join("")
                            .toUpperCase() || "JP"
                        : "🤖"}
                    </div>
                  )}

                  <div
                    className={`min-w-0 max-w-[88%] sm:max-w-[82%] ${
                      editingMsgId === msg.id ? "w-full" : ""
                    }`}
                  >
                    <div
                      style={{
                        fontSize: 10,
                        fontFamily: "JetBrains Mono",
                        color: isUser ? "#67e8f9" : "#a78bfa",
                        marginBottom: 4,
                        fontWeight: 700,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: isUser ? "flex-end" : "flex-start",
                        gap: 8,
                      }}
                    >
                      <span>
                        {isUser ? "YOU" : "AI ASSISTANT"} · {msg.time}
                        {msg.edited ? " (edited)" : ""}
                      </span>
                      {isUser &&
                        typeof msg.answerQIndex === "number" &&
                        editingMsgId !== msg.id &&
                        !isBotTyping &&
                        !isReEvaluatingEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditingText(msg.text);
                            }}
                            style={{
                              background: "rgba(6, 182, 212, 0.14)",
                              border: "1px solid rgba(6, 182, 212, 0.35)",
                              color: "#67e8f9",
                              borderRadius: 6,
                              padding: "2px 8px",
                              fontSize: 10,
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            ✏️ Edit
                          </button>
                        )}
                    </div>

                    <div
                      style={{
                        background: isUser
                          ? "rgba(6,182,212,0.15)"
                          : "rgba(255,255,255,0.05)",
                        border: isUser
                          ? "1px solid rgba(6,182,212,0.3)"
                          : "1px solid rgba(255,255,255,0.1)",
                        borderRadius: isUser
                          ? "14px 14px 2px 14px"
                          : "14px 14px 14px 2px",
                        padding: "14px 18px",
                        color: "white",
                        fontSize: 14,
                        lineHeight: 1.6,
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {editingMsgId === msg.id ? (
                        <div className="flex w-full min-w-0 flex-col gap-2.5 sm:min-w-[280px]">
                          <textarea
                            className="glass-textarea"
                            rows={5}
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !e.shiftKey) {
                                e.preventDefault();
                                handleSaveEditedAnswer(msg);
                              }
                            }}
                            disabled={isReEvaluatingEdit}
                            style={{
                              fontSize: 13,
                              lineHeight: 1.5,
                              background: "rgba(7, 7, 26, 0.65)",
                              border: "1px solid rgba(6, 182, 212, 0.4)",
                            }}
                          />
                          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                            <button
                              type="button"
                              className="btn-ghost"
                              disabled={isReEvaluatingEdit}
                              onClick={() => {
                                setEditingMsgId(null);
                                setEditingText("");
                              }}
                              style={{ padding: "6px 12px", fontSize: 12 }}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="btn-primary"
                              disabled={isReEvaluatingEdit || !editingText.trim()}
                              onClick={() => handleSaveEditedAnswer(msg)}
                              style={{ padding: "6px 14px", fontSize: 12 }}
                            >
                              {isReEvaluatingEdit ? "Re-evaluating..." : "Save & Re-evaluate ↵"}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div>{msg.text}</div>
                      )}

                      {/* Bullet Items inside message (ChatGPT style) */}
                      {msg.bulletItems && msg.bulletItems.length > 0 && (
                        <div
                          style={{
                            marginTop: 10,
                            display: "flex",
                            flexDirection: "column",
                            gap: 6,
                          }}
                        >
                          {msg.bulletItems.map((item, idx) => (
                            <div
                              key={idx}
                              onClick={() => triggerUserQuery(item)}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 8,
                                fontSize: 13,
                                color: "#67e8f9",
                                background: "rgba(6,182,212,0.08)",
                                padding: "6px 12px",
                                borderRadius: 8,
                                border: "1px solid rgba(6,182,212,0.2)",
                                cursor: "pointer",
                                transition: "all 0.2s ease",
                              }}
                            >
                              <span>•</span>
                              <span style={{ textDecoration: "underline" }}>
                                {item}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Embed 1. Select Interview Type Options inside bot message */}
                      {msg.typeCard && (
                        <div style={{ marginTop: 14 }}>
                          <div
                            style={{
                              fontSize: 11,
                              fontFamily: "JetBrains Mono",
                              color: "#06b6d4",
                              fontWeight: 700,
                              marginBottom: 8,
                            }}
                          >
                            1. SELECT INTERVIEW TYPE:
                          </div>
                          <div
                            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                          >
                            {interviewTypeOptions.map((opt) => {
                              const isSel = selectedType === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => handleSelectType(opt.id)}
                                  style={{
                                    padding: "10px 12px",
                                    borderRadius: 10,
                                    border: isSel
                                      ? `1.5px solid ${opt.color}`
                                      : "1px solid rgba(255,255,255,0.08)",
                                    background: isSel
                                      ? `${opt.color}25`
                                      : "rgba(255,255,255,0.03)",
                                    color: isSel
                                      ? "white"
                                      : "rgba(226,232,240,0.8)",
                                    textAlign: "left",
                                    cursor: "pointer",
                                    transition: "all 0.2s ease",
                                    fontFamily: "Outfit",
                                  }}
                                >
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 6,
                                      fontWeight: 700,
                                      fontSize: 13,
                                    }}
                                  >
                                    <span>{opt.icon}</span>
                                    <span
                                      style={{
                                        color: isSel ? "#67e8f9" : "white",
                                      }}
                                    >
                                      {opt.title}
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Embed 2. Difficulty & Question Count inside bot message */}
                      {msg.configCard && (
                        <div style={{ marginTop: 14 }}>
                          {/* Uploaded JD Banner / Status Card */}
                          {targetRoleInfo.hasJd === false ? (
                            <div
                              style={{
                                marginBottom: 14,
                                padding: "14px 16px",
                                borderRadius: 12,
                                background: "rgba(239, 68, 68, 0.12)",
                                border: "1px solid rgba(239, 68, 68, 0.35)",
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  flexWrap: "wrap",
                                  gap: 8,
                                }}
                              >
                                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                  <span style={{ fontSize: 22 }}>⚠️</span>
                                  <div>
                                    <div style={{ fontSize: 13, fontWeight: 700, color: "#fca5a5" }}>
                                      No Target Job Description (JD) Found for Your Account
                                    </div>
                                    <div
                                      style={{
                                        fontSize: 11,
                                        color: "rgba(254, 202, 202, 0.8)",
                                        marginTop: 3,
                                        lineHeight: 1.4,
                                      }}
                                    >
                                      Mock interview questions are strictly generated from your uploaded Job Description (no dummy questions).
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="btn-primary"
                                  style={{
                                    padding: "6px 14px",
                                    fontSize: 11,
                                    fontWeight: 700,
                                    background: "linear-gradient(135deg, #ef4444, #f59e0b)",
                                    borderRadius: 8,
                                    cursor: "pointer",
                                  }}
                                  onClick={() => {
                                    if (onNavigate) {
                                      onNavigate("job-resume" as Screen);
                                    } else {
                                      router.push("/resume");
                                    }
                                  }}
                                >
                                  📄 Upload JD in Job & Resume →
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div
                              style={{
                                marginBottom: 12,
                                padding: "12px 14px",
                                borderRadius: 10,
                                background:
                                  "linear-gradient(135deg, rgba(6, 182, 212, 0.18), rgba(124, 58, 237, 0.18))",
                                border: "1px solid rgba(6, 182, 212, 0.4)",
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  flexWrap: "wrap",
                                  gap: 8,
                                }}
                              >
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 10,
                                  }}
                                >
                                  <span style={{ fontSize: 20 }}>📄</span>
                                  <div>
                                    <div
                                      style={{
                                        fontSize: 12,
                                        fontWeight: 700,
                                        color: "#67e8f9",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 6,
                                      }}
                                    >
                                      <span>TARGET UPLOADED JD:</span>
                                      <span style={{ color: "white", display: "inline-flex", alignItems: "center", gap: 6 }}>
                                        {isLoadingTargetRole && targetRoleInfo.hasJd === undefined ? (
                                          <>
                                            <SquareSpin size="sm" />
                                            <span>Syncing JD...</span>
                                          </>
                                        ) : (
                                          targetRoleInfo.jobTitle || "Your Target Role"
                                        )}
                                      </span>
                                    </div>
                                    <div
                                      style={{
                                        fontSize: 11,
                                        color: "rgba(226, 232, 240, 0.75)",
                                        marginTop: 2,
                                      }}
                                    >
                                      {isLoadingTargetRole && targetRoleInfo.hasJd === undefined
                                        ? "Loading target Job Description from your profile..."
                                        : [
                                            targetRoleInfo.company,
                                            targetRoleInfo.experience,
                                            targetRoleInfo.matchScore > 0
                                              ? `Match Score ${targetRoleInfo.matchScore}%`
                                              : null,
                                            targetRoleInfo.skills?.length > 0
                                              ? `Key Focus: ${targetRoleInfo.skills.slice(0, 3).join(", ")}`
                                              : null,
                                          ]
                                            .filter(Boolean)
                                            .join(" · ")}
                                    </div>
                                  </div>
                                </div>
                                <span className="tag tag-cyan" style={{ fontSize: 10 }}>
                                  ✓ 100% JD-Synced AI
                                </span>
                              </div>
                            </div>
                          )}

                          <div
                            className="grid grid-cols-1 gap-3.5 rounded-[10px] border border-white/[0.06] bg-black/25 p-3 md:grid-cols-2"
                          >
                            <div>
                              <label
                                style={{
                                  fontSize: 11,
                                  color: "#a78bfa",
                                  display: "block",
                                  marginBottom: 6,
                                  fontWeight: 700,
                                  fontFamily: "JetBrains Mono",
                                }}
                              >
                                DIFFICULTY LEVEL:
                              </label>
                              <div
                                style={{
                                  display: "flex",
                                  gap: 6,
                                  flexWrap: "wrap",
                                }}
                              >
                                {(
                                  ["Easy", "Medium", "Hard"] as const
                                ).map((lvl) => (
                                  <button
                                    key={lvl}
                                    type="button"
                                    onClick={() => handleSelectDifficulty(lvl)}
                                    style={{
                                      flex: 1,
                                      minWidth: 70,
                                      padding: "7px 0",
                                      fontSize: 11,
                                      borderRadius: 6,
                                      border:
                                        difficulty === lvl
                                          ? "1.5px solid #7c3aed"
                                          : "1px solid rgba(255,255,255,0.1)",
                                      background:
                                        difficulty === lvl
                                          ? "rgba(124,58,237,0.3)"
                                          : "rgba(255,255,255,0.03)",
                                      color:
                                        difficulty === lvl
                                          ? "#c4b5fd"
                                          : "white",
                                      cursor: "pointer",
                                      fontWeight: 600,
                                      fontFamily: "Outfit",
                                    }}
                                  >
                                    {lvl}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div>
                              <label
                                style={{
                                  fontSize: 11,
                                  color: "#ec4899",
                                  display: "block",
                                  marginBottom: 6,
                                  fontWeight: 700,
                                  fontFamily: "JetBrains Mono",
                                }}
                              >
                                NUMBER OF QUESTIONS:
                              </label>
                              <div
                                style={{
                                  display: "flex",
                                  gap: 6,
                                  flexWrap: "wrap",
                                }}
                              >
                                {[5, 10, 25, 50].map((num) => (
                                  <button
                                    key={num}
                                    type="button"
                                    onClick={() => handleSelectCount(num)}
                                    style={{
                                      flex: 1,
                                      minWidth: 45,
                                      padding: "7px 0",
                                      fontSize: 11,
                                      borderRadius: 6,
                                      border:
                                        targetQuestionCount === num
                                          ? "1.5px solid #ec4899"
                                          : "1px solid rgba(255,255,255,0.1)",
                                      background:
                                        targetQuestionCount === num
                                          ? "rgba(236,72,153,0.3)"
                                          : "rgba(255,255,255,0.03)",
                                      color:
                                        targetQuestionCount === num
                                          ? "#f472b6"
                                          : "white",
                                      cursor: "pointer",
                                      fontWeight: 600,
                                      fontFamily: "Outfit",
                                    }}
                                  >
                                    {num} Qs {num === 50 ? "🔥" : ""}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* Dynamic JD Question Generation Status Bar */}
                          {targetRoleInfo.hasJd && (
                            <div style={{ marginTop: 12 }}>
                              {isGeneratingQuestions ? (
                                <div
                                  style={{
                                    padding: "10px 14px",
                                    borderRadius: 8,
                                    background: "rgba(124, 58, 237, 0.15)",
                                    border: "1px solid rgba(124, 58, 237, 0.35)",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 10,
                                  }}
                                >
                                  <SquareSpin size="sm" />
                                  <span style={{ fontSize: 12, color: "#c4b5fd", fontWeight: 600 }}>
                                    Generating {targetQuestionCount} questions specifically from your uploaded JD for{" "}
                                    <strong style={{ color: "white" }}>{targetRoleInfo.jobTitle}</strong> using Groq AI...
                                  </span>
                                </div>
                              ) : generationError ? (
                                <div
                                  style={{
                                    padding: "10px 14px",
                                    borderRadius: 8,
                                    background: "rgba(239, 68, 68, 0.15)",
                                    border: "1px solid rgba(239, 68, 68, 0.3)",
                                    color: "#fca5a5",
                                    fontSize: 12,
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    flexWrap: "wrap",
                                    gap: 8,
                                  }}
                                >
                                  <span>⚠️ {generationError}</span>
                                  {isLimitReached ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openUpgradeModal(
                                          generationError ||
                                            "Your Mock Interview limit has been reached. Upgrade your plan to continue."
                                        )
                                      }
                                      style={{
                                        background: "linear-gradient(135deg, #7c3aed, #ec4899)",
                                        border: "none",
                                        color: "#ffffff",
                                        padding: "5px 12px",
                                        borderRadius: 6,
                                        cursor: "pointer",
                                        fontSize: 11,
                                        fontWeight: 700,
                                      }}
                                    >
                                      ⚡ Upgrade Plan →
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        fetchJdQuestions(
                                          selectedType,
                                          targetQuestionCount,
                                          difficulty
                                        )
                                      }
                                      style={{
                                        background: "rgba(239, 68, 68, 0.2)",
                                        border: "1px solid #fca5a5",
                                        color: "#fca5a5",
                                        padding: "4px 10px",
                                        borderRadius: 6,
                                        cursor: "pointer",
                                        fontSize: 11,
                                        fontWeight: 600,
                                      }}
                                    >
                                      🔄 Retry Generation
                                    </button>
                                  )}
                                </div>
                              ) : sessionQuestions.length > 0 ? (
                                <div
                                  style={{
                                    padding: "8px 12px",
                                    borderRadius: 8,
                                    background: "rgba(16, 185, 129, 0.12)",
                                    border: "1px solid rgba(16, 185, 129, 0.3)",
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    flexWrap: "wrap",
                                    gap: 8,
                                  }}
                                >
                                  <span style={{ fontSize: 12, color: "#6ee7b7", fontWeight: 600 }}>
                                    ✓ {sessionQuestions.length} Questions Ready · Derived strictly from your uploaded JD
                                  </span>
                                  <button
                                    type="button"
                                    onClick={handleResetSession}
                                    style={{
                                      background: "rgba(255, 255, 255, 0.06)",
                                      border: "1px solid rgba(255, 255, 255, 0.18)",
                                      color: "#cbd5e1",
                                      fontSize: 11,
                                      padding: "3px 10px",
                                      borderRadius: 6,
                                      cursor: "pointer",
                                      fontWeight: 600,
                                    }}
                                  >
                                    ↺ Reset Session
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Single Generate Questions & Start Interactive Chat Interview button */}
                      {msg.readyCard && (() => {
                        const isLaunchDisabled =
                          !isLimitReached &&
                          (!targetRoleInfo.hasJd ||
                            isGeneratingQuestions ||
                            chatInterviewActive ||
                            sessionQuestions.length > 0);
                        return (
                          <div style={{ marginTop: 12 }}>
                            <button
                              type="button"
                              className="btn-primary"
                              disabled={isLaunchDisabled}
                              style={{
                                padding: "12px 24px",
                                fontSize: 14,
                                fontWeight: 700,
                                letterSpacing: "0.02em",
                                background: isLimitReached
                                  ? "rgba(239, 68, 68, 0.25)"
                                  : isLaunchDisabled
                                  ? "rgba(255,255,255,0.1)"
                                  : "linear-gradient(135deg, #ec4899, #7c3aed, #06b6d4)",
                                boxShadow:
                                  isLimitReached || isLaunchDisabled
                                    ? "none"
                                    : "0 4px 18px rgba(236, 72, 153, 0.4)",
                                border: isLimitReached
                                  ? "1px solid rgba(239, 68, 68, 0.45)"
                                  : isLaunchDisabled
                                  ? "1px solid rgba(255,255,255,0.12)"
                                  : undefined,
                                color: isLimitReached
                                  ? "#fca5a5"
                                  : isLaunchDisabled
                                  ? "#94a3b8"
                                  : undefined,
                                cursor: isLaunchDisabled ? "not-allowed" : "pointer",
                                opacity: isLaunchDisabled ? 0.55 : 1,
                              }}
                              onClick={handleStartChatInterview}
                            >
                              {isLimitReached
                                ? "🔒 Limit Reached · Upgrade Plan to Continue →"
                                : isGeneratingQuestions
                                ? `⏳ Generating ${targetQuestionCount} JD Questions...`
                                : chatInterviewActive || sessionQuestions.length > 0
                                ? `✓ Questions Generated & Interview Started (${activeQuestions.length} JD Qs)`
                                : `🚀 Start Interactive Chat Interview (${
                                    targetRoleInfo.hasJd ? `${targetQuestionCount} JD Qs` : "Waiting for JD"
                                  }) →`}
                            </button>
                          </div>
                        );
                      })()}

                      {/* Proceed to Next Question Button in Chat */}
                      {msg.nextQuestionCard && (
                        <div style={{ marginTop: 14 }}>
                          <button
                            className="btn-primary"
                            style={{
                              padding: "10px 22px",
                              fontSize: 13,
                              fontWeight: 700,
                              background:
                                "linear-gradient(135deg, #10b981, #06b6d4)",
                              boxShadow: "0 4px 14px rgba(16, 185, 129, 0.3)",
                            }}
                            onClick={handleNextChatQuestion}
                          >
                            ➡️ Proceed to Question {msg.nextQNum || 2} →
                          </button>
                        </div>
                      )}

                      {/* Complete Session Button */}
                      {msg.completeCard && (
                        <div style={{ marginTop: 14 }}>
                          <div
                            style={{
                              padding: 12,
                              borderRadius: 10,
                              background: "rgba(16, 185, 129, 0.12)",
                              border: "1px solid rgba(16, 185, 129, 0.3)",
                              marginBottom: 10,
                              fontSize: 13,
                              color: "#6ee7b7",
                              fontWeight: 600,
                            }}
                          >
                            🎉 Fantastic job! You have completed all questions in this session.
                          </div>
                          <button
                            className="btn-primary"
                            style={{
                              padding: "10px 22px",
                              fontSize: 13,
                              fontWeight: 700,
                              background:
                                "linear-gradient(135deg, #7c3aed, #ec4899)",
                            }}
                            onClick={() => {
                              handleFinishRoundAndScorecard(
                                chatAnswers.length > 0 ? chatAnswers : userAnswers
                              );
                            }}
                          >
                            📊 View Full Performance Report →
                          </button>
                        </div>
                      )}

                      {/* Blurred Remaining Questions for Free Users */}
                      {msg.lockedQuestions && msg.lockedQuestions.length > 0 && (
                        <div style={{ marginTop: 14 }}>
                          <LockedBlurOverlay
                            isLocked={!isSubActive}
                            onOpenUpgradeModal={() => {
                              if (onOpenUpgradeModal) onOpenUpgradeModal();
                              else
                                openUpgradeModal(
                                  `Upgrade your membership plan to unlock all ${
                                    (msg.lockedQuestions?.length || 0) + 2
                                  } mock interview questions.`
                                );
                            }}
                            customText={`to unlock Questions 3–${
                              (msg.lockedQuestions?.length || 0) + 2
                            }`}
                          >
                            <div className="flex max-h-[320px] flex-col gap-2.5 overflow-hidden">
                              {msg.lockedQuestions.map((lq, lqIdx) => (
                                <div
                                  key={lq.id || lqIdx}
                                  style={{
                                    padding: "12px 14px",
                                    borderRadius: 10,
                                    background: "rgba(255,255,255,0.04)",
                                    border: "1px solid rgba(255,255,255,0.1)",
                                  }}
                                >
                                  <div
                                    style={{
                                      fontSize: 11,
                                      fontFamily: "JetBrains Mono",
                                      color: "#a78bfa",
                                      fontWeight: 700,
                                      marginBottom: 4,
                                    }}
                                  >
                                    ❓ Question {lqIdx + 3} of{" "}
                                    {(msg.lockedQuestions?.length || 0) + 2}
                                  </div>
                                  <div
                                    style={{
                                      fontSize: 13,
                                      color: "white",
                                      lineHeight: 1.5,
                                    }}
                                  >
                                    {lq.q}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </LockedBlurOverlay>

                          {!isSubActive &&
                            (chatAnswers.length > 0 || userAnswers.length > 0) && (
                              <div
                                style={{
                                  marginTop: 12,
                                  display: "flex",
                                  justifyContent: "flex-end",
                                }}
                              >
                                <button
                                  type="button"
                                  className="btn-ghost"
                                  style={{
                                    padding: "8px 16px",
                                    fontSize: 12,
                                    fontWeight: 600,
                                    borderRadius: 8,
                                    border: "1px solid rgba(255, 255, 255, 0.2)",
                                    background: "rgba(255, 255, 255, 0.05)",
                                    color: "#f1f5f9",
                                    cursor: "pointer",
                                  }}
                                  onClick={() => {
                                    const answeredList =
                                      chatAnswers.length > 0
                                        ? chatAnswers
                                        : userAnswers;
                                    const answeredQs = interviewQuestions.slice(
                                      0,
                                      answeredList.length
                                    );
                                    const answeredEvals =
                                      chatAnswers.length > 0
                                        ? chatEvaluationsRef.current.slice(
                                            0,
                                            answeredList.length
                                          )
                                        : undefined;
                                    handleFinishRoundAndScorecard(
                                      answeredList,
                                      answeredEvals,
                                      answeredQs
                                    );
                                  }}
                                >
                                  📊 Finish & View Scorecard (
                                  {chatAnswers.length > 0
                                    ? chatAnswers.length
                                    : userAnswers.length}{" "}
                                  Questions) →
                                </button>
                              </div>
                            )}
                        </div>
                      )}

                      {/* Upgrade Plan Card in Chat */}
                      {msg.upgradeCard && !msg.lockedQuestions && !isSubActive && (
                        <div
                          style={{
                            marginTop: 14,
                            padding: 16,
                            borderRadius: 14,
                            background:
                              "linear-gradient(145deg, rgba(124, 58, 237, 0.22), rgba(236, 72, 153, 0.18))",
                            border: "1px solid rgba(124, 58, 237, 0.45)",
                            boxShadow: "0 8px 24px rgba(0, 0, 0, 0.4)",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              marginBottom: 8,
                            }}
                          >
                            <span style={{ fontSize: 20 }}>🔒</span>
                            <span
                              style={{
                                fontSize: 13,
                                fontWeight: 700,
                                color: "#f472b6",
                              }}
                            >
                              Master Plan Required for Question 3 to {targetQuestionCount}
                            </span>
                          </div>
                          <p
                            style={{
                              fontSize: 12,
                              color: "rgba(226, 232, 240, 0.85)",
                              margin: "0 0 14px 0",
                              lineHeight: 1.5,
                            }}
                          >
                            You answered the 2 free practice questions! Upgrade your membership plan to unlock all {targetQuestionCount} questions, complete Groq AI feedback, and full score analysis.
                          </p>
                          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                            <button
                              type="button"
                              className="btn-primary"
                              style={{
                                padding: "10px 20px",
                                fontSize: 13,
                                fontWeight: 700,
                                background:
                                  "linear-gradient(135deg, #7c3aed, #ec4899)",
                                boxShadow: "0 4px 16px rgba(124, 58, 237, 0.5)",
                                borderRadius: 10,
                              }}
                              onClick={() => {
                  if (onOpenUpgradeModal) onOpenUpgradeModal();
                  else openUpgradeModal("Your plan limit has been reached. Upgrade your plan to continue.");
                }}
                            >
                              ⚡ Unlock to Upgrade Plan →
                            </button>
                            {userAnswers.length > 0 && (
                              <button
                                type="button"
                                className="btn-ghost"
                                style={{
                                  padding: "10px 18px",
                                  fontSize: 13,
                                  fontWeight: 600,
                                  borderRadius: 10,
                                  border: "1px solid rgba(255, 255, 255, 0.2)",
                                  background: "rgba(255, 255, 255, 0.05)",
                                  color: "#f1f5f9",
                                  cursor: "pointer",
                                }}
                                onClick={() => {
                                  handleFinishRoundAndScorecard(userAnswers);
                                }}
                              >
                                📊 Finish & View Scorecard ({userAnswers.length} Questions) →
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Bot Typing Indicator */}
            {isBotTyping && (
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: "50%",
                    background: "linear-gradient(135deg, #7c3aed, #06b6d4)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 15,
                  }}
                >
                  🤖
                </div>
                <div
                  style={{
                    fontSize: 12,
                    fontFamily: "JetBrains Mono",
                    color: "#a78bfa",
                    fontStyle: "italic",
                  }}
                >
                  Alex is analyzing with Groq AI...
                </div>
              </div>
            )}
            <div ref={chatBottomRef} />
          </div>

          {/* Chatbot Input Footer Bar */}
          <div
            className="flex shrink-0 flex-col items-stretch gap-2.5 border-t border-white/[0.08] bg-white/[0.03] p-3 min-[481px]:flex-row min-[481px]:items-end sm:px-5 sm:py-3.5"
          >
            <textarea
              ref={chatInputRef}
              className="glass-input"
              rows={2}
              placeholder={
                chatInterviewActive
                  ? "Type your answer here (Enter to send, Shift+Enter for new line)..."
                  : "Ask any interview question (Enter to send, Shift+Enter for new line)..."
              }
              value={chatInputText}
              onChange={(e) => {
                setChatInputText(e.target.value);
                e.currentTarget.style.height = "auto";
                e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 160)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
              disabled={isBotTyping}
              style={{
                flex: 1,
                fontSize: 13,
                lineHeight: 1.5,
                resize: "none",
                minHeight: 42,
                maxHeight: 160,
                overflowY: "auto",
                padding: "10px 14px",
                borderRadius: 10,
                background: "rgba(255,255,255,0.04)",
                border: "1px solid rgba(255,255,255,0.12)",
                color: "white",
                outline: "none",
              }}
            />
            <button
              className="btn-primary min-h-[44px] w-full shrink-0 px-5 py-2.5 text-[13px] min-[481px]:w-auto sm:min-h-0"
              disabled={isBotTyping || !chatInputText.trim()}
              onClick={handleSendMessage}
            >
              Send ↵
            </button>
          </div>
        </div>
      </div>
    );
  }

  // PHASE 2: LIVE INTERVIEW SESSION
  if (phase === "interview") {
    if (isLimitReached) {
      return (
        <div
          className="fade-in page-container"
          style={{
            height: "100%",
            overflowY: "auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px",
          }}
        >
          <div
            className="glass-card"
            style={{
              maxWidth: 640,
              width: "100%",
              padding: "36px",
              textAlign: "center",
              borderRadius: 24,
              border: "1px solid rgba(124, 58, 237, 0.4)",
              background:
                "linear-gradient(160deg, rgba(15, 15, 42, 0.95), rgba(7, 7, 26, 0.98))",
              boxShadow:
                "0 20px 60px rgba(0, 0, 0, 0.8), 0 0 30px rgba(124, 58, 237, 0.25)",
            }}
          >
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: 20,
                background: "rgba(124, 58, 237, 0.2)",
                border: "1px solid rgba(124, 58, 237, 0.4)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 32,
                margin: "0 auto 18px",
              }}
            >
              🔒
            </div>
            <div
              style={{
                fontSize: 11,
                fontFamily: "JetBrains Mono",
                color: "#c4b5fd",
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                marginBottom: 8,
                fontWeight: 700,
              }}
            >
              {isLimitReached
                ? `PLAN LIMIT REACHED (${mockUsage?.used ?? 0} / ${mockUsage?.limit ?? 0} MOCK INTERVIEWS)`
                : "FREE PRACTICE QUESTION LIMIT REACHED (2 / 2)"}
            </div>
            <h2
              style={{
                fontSize: 24,
                fontWeight: 800,
                color: "white",
                margin: "0 0 12px 0",
              }}
            >
              Upgrade Your <span className="gradient-text">Membership Plan</span>
            </h2>
            <p
              style={{
                fontSize: 14,
                color: "rgba(148, 163, 184, 0.8)",
                lineHeight: 1.6,
                marginBottom: 24,
              }}
            >
              {isLimitReached
                ? `You have exhausted your ${currentPlanName} Mock Interview limit (${mockUsage?.limit ?? 0}). Upgrade your plan to unlock more Mock Interviews and verified reports.`
                : `You have answered the first 2 practice questions! Upgrade to a membership plan to unlock all ${activeQuestions.length}+ questions, live Groq AI evaluation, and verified reports.`}
            </p>
            <div
              style={{
                display: "flex",
                gap: 12,
                justifyContent: "center",
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                className="btn-primary"
                style={{
                  padding: "12px 24px",
                  fontSize: 14,
                  borderRadius: 12,
                  background: "linear-gradient(135deg, #7c3aed, #06b6d4)",
                }}
                onClick={() => {
                  if (onOpenUpgradeModal) onOpenUpgradeModal();
                  else openUpgradeModal("Your plan limit has been reached. Upgrade your plan to continue.");
                }}
              >
                ⚡ Upgrade Subscription Plan Now →
              </button>
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: "12px 20px", fontSize: 13, borderRadius: 12 }}
                onClick={() => setPhase("setup")}
              >
                ← Back to Mode 1 Setup
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (!currentQuestion) {
      return (
        <div
          className="fade-in page-container"
          style={{
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <div
            className="glass-card"
            style={{ maxWidth: 500, padding: 32, textAlign: "center", borderRadius: 16 }}
          >
            <div style={{ fontSize: 28, marginBottom: 12 }}>⚠️</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "white", marginBottom: 8 }}>
              No Question Available
            </div>
            <div
              style={{
                fontSize: 13,
                color: "rgba(226, 232, 240, 0.7)",
                marginBottom: 20,
                lineHeight: 1.5,
              }}
            >
              No questions found for this session. Please return to setup and ensure your Job
              Description is uploaded.
            </div>
            <button className="btn-primary" onClick={() => setPhase("setup")}>
              ← Back to Setup
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        className="fade-in custom-scrollbar mx-auto h-[calc(100svh-6.5rem)] w-full max-w-7xl overflow-y-auto overscroll-contain pr-1 pb-8 lg:h-[calc(100svh-3rem)] 2xl:max-w-screen-2xl"
      >
        {/* Header Bar */}
        <div
          className="mb-5 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center"
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                fontSize: 12,
                fontFamily: "JetBrains Mono",
                color: selectedOptionInfo?.color || "#7c3aed",
                fontWeight: 700,
                background: `${selectedOptionInfo?.color || "#7c3aed"}20`,
                padding: "4px 10px",
                borderRadius: 6,
                border: `1px solid ${selectedOptionInfo?.color || "#7c3aed"}40`,
              }}
            >
              {selectedOptionInfo?.icon} {selectedOptionInfo?.title}
            </span>
            <span style={{ fontSize: 13, color: "rgba(148,163,184,0.6)" }}>
              Level: <strong style={{ color: "white" }}>{difficulty}</strong>
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              flexWrap: "wrap",
            }}
          >
            <div
              style={{
                fontFamily: "JetBrains Mono",
                fontSize: 16,
                color: recording ? "#10b981" : "rgba(148,163,184,0.5)",
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              {recording && (
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: "#10b981",
                    display: "inline-block",
                  }}
                  className="pulse-glow"
                />
              )}
              {formatTime(timer)}
            </div>

            <span className="tag tag-purple">
              Q{currentQIndex + 1} / {interviewQuestions.length}
            </span>
          </div>
        </div>

        {/* Question Box */}
        <LockedBlurOverlay
          isLocked={!isSubActive && currentQIndex >= 2}
          onOpenUpgradeModal={() => {
            if (onOpenUpgradeModal) onOpenUpgradeModal();
            else
              openUpgradeModal(
                `Upgrade your membership plan to unlock Questions 3 to ${interviewQuestions.length}.`
              );
          }}
          customText={`to unlock Questions 3–${interviewQuestions.length}`}
        >
        <div
          className="glass"
          style={{
            padding: "24px",
            marginBottom: 20,
            borderLeft: `4px solid ${selectedOptionInfo?.color || "#7c3aed"}`,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              marginBottom: 12,
              flexWrap: "wrap",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: "50%",
                  background: "linear-gradient(135deg, #7c3aed, #06b6d4)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 20,
                  flexShrink: 0,
                }}
                className={recording ? "pulse-glow" : ""}
              >
                🤖
              </div>
              <div>
                <div
                  style={{
                    fontSize: 11,
                    fontFamily: "JetBrains Mono",
                    color: "#a78bfa",
                    fontWeight: 700,
                  }}
                >
                  AI INTERVIEW BOT (GROQ POWERED)
                </div>
                <div style={{ fontSize: 13, color: "rgba(148,163,184,0.6)" }}>
                  Category: {currentQuestion.category}
                </div>
              </div>
            </div>

            {currentQuestion.hint && (
              <div
                style={{
                  fontSize: 11,
                  fontFamily: "JetBrains Mono",
                  color: "#06b6d4",
                  background: "rgba(6,182,212,0.1)",
                  padding: "4px 10px",
                  borderRadius: 6,
                  border: "1px solid rgba(6,182,212,0.2)",
                }}
              >
                💡 Hint: {currentQuestion.hint}
              </div>
            )}
          </div>

          <div
            style={{
              fontSize: 16,
              color: "white",
              lineHeight: 1.6,
              fontWeight: 500,
              marginBottom: currentQuestion.codeSnippet ? 14 : 0,
            }}
          >
            {currentQuestion.q}
          </div>

          {currentQuestion.codeSnippet && (
            <div
              style={{
                marginTop: 12,
                background: "#0d0e1b",
                border: "1px solid rgba(124,58,237,0.3)",
                borderRadius: 10,
                padding: "14px 18px",
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 13,
                color: "#e2e8f0",
                lineHeight: 1.6,
                overflowX: "auto",
                whiteSpace: "pre",
              }}
            >
              {currentQuestion.codeSnippet}
            </div>
          )}
        </div>
        </LockedBlurOverlay>

        {/* Answer Input */}
        <div
          className="glass mb-5 p-4 sm:p-6"
        >
          <div
            className="mb-3.5 flex flex-col items-start justify-between gap-2.5 sm:flex-row sm:items-center"
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: "white" }}>
                Your Answer (
                {selectedMode === "voice" ? "Voice STT Mode" : "Text Mode"})
              </span>
            </div>

            <div>
              {!recording ? (
                <button
                  className="btn-primary"
                  style={{
                    padding: "8px 18px",
                    fontSize: 13,
                  }}
                  onClick={handleStartRecording}
                >
                  ● Start{" "}
                  {selectedMode === "voice" ? "Voice Recording" : "Answering"}
                </button>
              ) : (
                <button
                  type="button"
                  style={{
                    padding: "8px 18px",
                    fontSize: 13,
                    borderRadius: 8,
                    border: "1px solid rgba(239,68,68,0.5)",
                    background: "rgba(239,68,68,0.18)",
                    color: "#fca5a5",
                    cursor: "pointer",
                  }}
                  onClick={handleStopRecording}
                >
                  ■ Stop Recording
                </button>
              )}
            </div>
          </div>

          <textarea
            className="glass-textarea"
            rows={7}
            placeholder={
              selectedMode === "voice"
                ? "Click 'Start Voice Recording' and speak your response (or type here)..."
                : "Type your code or answer breakdown here..."
            }
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
          />
        </div>

        {/* Footer */}
        <div
          className="flex flex-col-reverse justify-between gap-3 sm:flex-row"
        >
          <button
            className="btn-ghost min-h-[44px] w-full px-5 py-2.5 text-[13px] sm:min-h-0 sm:w-auto"
            onClick={() => {
              const nextAnswers = [...userAnswers, "Skipped"];
              setUserAnswers(nextAnswers);
              setAnswer("");
              if (currentQIndex < interviewQuestions.length - 1) {
                setCurrentQIndex((q) => q + 1);
              } else {
                handleFinishRoundAndScorecard(nextAnswers);
              }
            }}
          >
            Skip Question
          </button>

          <button
            className="btn-primary min-h-[44px] w-full px-6 py-2.5 text-sm sm:min-h-0 sm:w-auto"
            onClick={handleNextQuestion}
          >
            {currentQIndex < interviewQuestions.length - 1
              ? "Next Question →"
              : "Finish Round & Generate Scorecard →"}
          </button>
        </div>
      </div>
    );
  }

  // PHASE 3: SCORECARD & AI PERFORMANCE REPORT (EVALUATED BY GROQ)
  const avgScore = scorecardData.overallScore;

  return (
    <div
      className="fade-in custom-scrollbar mx-auto h-[calc(100svh-6.5rem)] w-full max-w-7xl overflow-y-auto overscroll-contain pr-1 pb-8 lg:h-[calc(100svh-3rem)] 2xl:max-w-screen-2xl"
    >
      <div
        className="mb-6 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center"
      >
        <div>
          <div
            style={{
              fontSize: 11,
              fontFamily: "JetBrains Mono",
              color: "#10b981",
              letterSpacing: "0.08em",
              marginBottom: 4,
              fontWeight: 700,
            }}
          >
            ✓ MOCK SESSION COMPLETED · GROQ AI EVALUATED
          </div>
          <h1
            style={{
              fontSize: 26,
              fontWeight: 800,
              color: "white",
              margin: 0,
              letterSpacing: "-0.02em",
            }}
          >
            AI Performance <span className="gradient-text">Scorecard</span>
          </h1>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            className="btn-ghost"
            style={{ padding: "9px 16px", fontSize: 13 }}
            onClick={() => {
              handleResetSession();
              setPhase("setup");
            }}
          >
            ← Practice Another Round
          </button>
          <button
            className="btn-primary"
            style={{ padding: "9px 18px", fontSize: 13 }}
            onClick={() => {
              if (onNavigate) {
                onNavigate("reports");
              } else {
                router.push("/reports");
              }
            }}
          >
            View in Reports →
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(280px,1fr)_minmax(0,2fr)]">
        <div
          className="glass"
          style={{ padding: "28px 20px", textAlign: "center" }}
        >
          <div
            style={{
              fontSize: 12,
              fontFamily: "JetBrains Mono",
              color: "rgba(148,163,184,0.6)",
              marginBottom: 8,
            }}
          >
            OVERALL RATING
          </div>
          <div
            style={{
              fontSize: 56,
              fontWeight: 800,
              color: avgScore >= 80 ? "#10b981" : avgScore >= 60 ? "#fbbf24" : "#f87171",
              lineHeight: 1,
              marginBottom: 4,
            }}
          >
            {isEvaluatingScorecard ? "..." : avgScore}
          </div>
          <div
            style={{
              fontSize: 12,
              color: "rgba(148,163,184,0.4)",
              marginBottom: 16,
            }}
          >
            / 100
          </div>
          <div
            style={{
              fontSize: 15,
              fontWeight: 700,
              color: avgScore >= 80 ? "#10b981" : avgScore >= 60 ? "#fbbf24" : "#f87171",
            }}
          >
            {scorecardData.recommendation}
          </div>

          <div
            style={{
              marginTop: 18,
              padding: "10px 14px",
              borderRadius: 10,
              background: "rgba(255,255,255,0.04)",
              fontSize: 12,
              color: "rgba(226,232,240,0.8)",
              textAlign: "left",
              lineHeight: 1.5,
            }}
          >
            💡 <strong>Evaluation Note:</strong> Scored against Senior-level expectations for <strong>{targetRoleInfo.jobTitle}</strong> with Groq AI analysis.
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {scorecardData.aspects.map((f) => (
            <div
              key={f.aspect}
              className="glass"
              style={{ padding: "20px 24px" }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  marginBottom: 8,
                }}
              >
                <span
                  style={{ fontSize: 15, fontWeight: 700, color: "white" }}
                >
                  {f.aspect}
                </span>
                <span
                  style={{
                    fontSize: 16,
                    fontWeight: 800,
                    color: f.score >= 80 ? "#10b981" : f.score >= 60 ? "#fbbf24" : "#f87171",
                    fontFamily: "JetBrains Mono",
                  }}
                >
                  {f.score}
                </span>
              </div>
              <div style={{ fontSize: 13, color: "rgba(226,232,240,0.85)" }}>
                {f.note}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
