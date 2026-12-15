import type { PricingPlan } from "@/components/landing/PricingCard";

export interface LandingNavLink {
  label: string;
  sectionId: string;
}

export interface ProblemItem {
  id: string;
  title: string;
  description: string;
}

export interface CoreFeatureItem {
  id: string; 
  title: string;
  description: string;
  accent: "violet" | "cyan" | "emerald" | "amber";
}

export interface WorkflowStepItem {
  step: string;
  title: string;
  description: string;
}

export interface WhyChooseUsItem {
  id: string;
  title: string;
  description: string;
}

export interface LandingTestimonial {
   id: string;
  name: string;
  role: string;
  initials: string;
  avatar?: string; // new
  rating: number;
  quote: string;
}

export const LANDING_NAV_LINKS: LandingNavLink[] = [
  { label: "Home", sectionId: "hero" },
  { label: "Features", sectionId: "features" },
  { label: "How It Works", sectionId: "how-it-works" },
  { label: "Pricing", sectionId: "pricing" },
  { label: "About Us", sectionId: "about" },
];

export const PROBLEMS_WE_SOLVE: ProblemItem[] = [
  {
    id: "same-resume",
    title: "Same Resume for Every Job",
    description:
      "One generic resume misses each job's keywords",
  },
  {
    id: "ats-rejection",
    title: "ATS Rejections",
    description:
      "Missing keywords or poor formatting get you filtered out early.",
  },
  {
    id: "interview-nervousness",
    title: "Lack of Interview Practice",
    description:
      "Not knowing the questions leaves you nervous and unprepared.",
  },
  {
    id: "multiple-websites",
    title: "Too Many Separate Tools",
    description:
      "Juggling sites for resumes, ATS checks, and mock interviews wastes time.",
  },
];

export const CORE_FEATURES: CoreFeatureItem[] = [
  {
    id: "jd-matching",
    title: "Resume & Job Description Matching",
    description:
      "Compare your resume with a job description to find missing keywords and get suggestions.",
    accent: "violet",
  },
  {
    id: "ai-resume-improvement",
    title: "AI Resume Improvement",
    description:
      "Sharpen your wording, add the right keywords, and export an ATS-friendly resume.",
    accent: "cyan",
  },
  {
    id: "interview-qa",
    title: "Interview Questions & Answers",
    description:
      "interview questions and sample answers based on the job description.",
    accent: "emerald",
  },
  {
    id: "mock-interview",
    title: "One-to-One AI Mock Interview",
    description:
      "Practice with AI, fix your mistakes, and build confidence.",
    accent: "amber",
  },
];

export const WORKFLOW_STEPS: WorkflowStepItem[] = [
  {
    step: "01",
    title: "Upload JD & Resume",
    description:
      "Upload your resume and paste the job description you want to apply for.",
  },
  {
    step: "02",
    title: "Use Our Platform",
    description:
      "Check missing keywords, improve your resume for ATS, review Q&As, and practice AI mock interviews.",
  },
  {
    step: "03",
    title: "Apply for Job",
    description:
      "Download your improved ATS-friendly resume and apply with confidence.",
  },
];

export const WHY_CHOOSE_US_PILLARS: WhyChooseUsItem[] = [
  {
    id: "all-in-one",
    title: "All-in-One Platform", 
    description:
      "Resume matching, AI editing, interview Q&As, and mock interviews together in one app.",
  },
 
  {
    id: "jd-targeted-prep",
    title: "Job-Specific Preparation",
    description:
      "Questions and sample answers built around your exact job description.",
  },
  {
    id: "confidence-builder",
    title: "Fix Mistakes Early",
    description:
      "One-to-one AI mock practice helps you improve before the real interview.",
  },
];

// Landing-page-only sample testimonials
export const LANDING_TESTIMONIALS: LandingTestimonial[] = [
  {
    id: "review-1",
    name: "Aarav Mehta",
    role: "Full-Stack Developer",
    initials: "AM",
    avatar: "https://imgs.search.brave.com/o2F0iKjd5BoeTYhYQHRfaVSBYLIRxVNNlCOfwPrCVO4/rs:fit:500:0:1:0/g:ce/aHR0cHM6Ly90My5m/dGNkbi5uZXQvanBn/LzA2Lzk5LzQ2LzYw/LzM2MF9GXzY5OTQ2/NjA3NV9EYVBUQk5s/TlFUT3d3amtPaUZF/b092ekRWMEJ5WFI5/RS5qcGc",
    rating: 5,
    quote: "Matching my resume with each job description showed me the exact keywords I was missing.",
  },
  {
    id: "review-2",
    name: "Sneha Kulkarni",
    role: "Software Engineer",
    initials: "SK",
    avatar: "https://imgs.search.brave.com/luo6oXK4UQTlrAzDaRSw7ckHMCLR6SIPr-s18t6v8x4/rs:fit:500:0:1:0/g:ce/aHR0cHM6Ly93d3cu/c2h1dHRlcnN0b2Nr/LmNvbS9pbWFnZS1w/aG90by9wb3J0cmFp/dC1oYXBweS1zbWls/aW5nLWdvb2Rsb29r/aW5nLXdvbWFuLTI2/MG53LTIwODkxMDk5/MjAuanBn",
    rating: 5,
    quote: "Having resume improvement, JD questions, and mock interviews in one place saved me hours.",
  },
  {
    id: "review-3",
    name: "Rohan Verma",
    role: "Frontend Engineer",
    initials: "RV",
    avatar: "https://imgs.search.brave.com/J57C9g7OqFtk1P0S1VCFQczSWBHoVakfyug8qgnBSsI/rs:fit:500:0:1:0/g:ce/aHR0cHM6Ly90NC5m/dGNkbi5uZXQvanBn/LzA2LzI3LzA3LzYz/LzM2MF9GXzYyNzA3/NjMyOF9JMDhsTzZD/N3dZQ1NqQU9EZU9V/eVQyWnN5VlJPZTZh/bS5qcGc",
    rating: 5,
    quote: "One-to-one AI mock interviews helped me fix my mistakes and feel confident in real rounds.",
  },
];

export interface RawBackendPlan {
  id?: string;
  name?: string;
  description?: string;
  duration?: string;
  months?: number;
  priceINR?: number;
  badge?: string;
  popular?: boolean;
  mockLimit?: string;
  atsLimit?: string;
  status?: string;
  features?: string[];
}

export function mapBackendPlanToPricingPlan(p: RawBackendPlan): PricingPlan {
  const name = p.name || "Membership";
  const isPopular = Boolean(p.popular);
  const isElite = name.toLowerCase().includes("elite");
  const priceINR = typeof p.priceINR === "number" ? p.priceINR : 0;
  const months = typeof p.months === "number" && p.months > 0 ? p.months : 1;

  return {
    name,
    description: p.description || undefined,
    badge: p.duration || "Monthly",
    tag: p.badge || undefined,
    priceINR,
    period: `/${(p.duration || "month").toLowerCase()}`,
    moEquivalent: `₹${Math.round(priceINR / months).toLocaleString("en-IN")}/mo`,
    mockLimit: p.mockLimit || "AI Mock Interviews",
    atsLimit: p.atsLimit || "ATS Resume Scans",
    popular: isPopular,
    isElite,
    color: isPopular
      ? "text-violet-400"
      : isElite
      ? "text-amber-400"
      : "text-cyan-400",
    bgBorder: isPopular
      ? "border-violet-500/70 bg-gradient-to-b from-violet-600/20 to-[#0c0c24] shadow-[0_20px_45px_rgba(124,58,237,0.28)]"
      : isElite
      ? "border-amber-500/50 bg-gradient-to-b from-amber-500/10 to-[#0c0c24]"
      : "border-white/10 bg-white/[0.04]",
    features: Array.isArray(p.features) ? p.features : [],
    cta: `Get ${name} Plan`,
    href: "/login",
  };
}
