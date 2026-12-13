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
  href: string;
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
      "Sending one generic resume often misses the skills and keywords in the job description.",
  },
  {
    id: "ats-rejection",
    title: "ATS Rejections",
    description:
      "Companies use ATS software to filter resumes. Missing keywords or poor formatting can get you rejected early.",
  },
  {
    id: "interview-nervousness",
    title: "Lack of Interview Practice",
    description:
      "Not knowing what questions to expect leaves candidates nervous and unaware of their mistakes.",
  },
  {
    id: "multiple-websites",
    title: "Too Many Separate Tools",
    description:
      "Switching between different websites for resumes, ATS checks, and mock interviews wastes time.",
  },
];

export const CORE_FEATURES: CoreFeatureItem[] = [
  {
    id: "jd-matching",
    title: "Resume & Job Description Matching",
    description:
      "Compare your resume with the job description to see main duties, keywords, missing points, and suggestions.",
    href: "/ai-analysis",
    accent: "violet",
  },
  {
    id: "ai-resume-improvement",
    title: "AI Resume Improvement",
    description:
      "Improve clarity, add suitable keywords, and export in an ATS-friendly format.",
    href: "/resume-editor",
    accent: "cyan",
  },
  {
    id: "interview-qa",
    title: "Interview Questions & Answers",
    description:
      "Generate interview questions and sample answers based directly on the job description.",
    href: "/interview-prep",
    accent: "emerald",
  },
  {
    id: "mock-interview",
    title: "One-to-One AI Mock Interview",
    description:
      "Practice with AI to spot mistakes, improve answers, and build interview confidence.",
    href: "/mock-interview",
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
    rating: 5,
    quote:
      "Matching my resume with each job description showed me the exact keywords I was missing.",
  },
  {
    id: "review-2",
    name: "Sneha Kulkarni",
    role: "Software Engineer",
    initials: "SK",
    rating: 5,
    quote:
      "Having resume improvement, JD questions, and mock interviews in one place saved me hours.",
  },
  {
    id: "review-3",
    name: "Rohan Verma",
    role: "Frontend Engineer",
    initials: "RV",
    rating: 5,
    quote:
      "One-to-one AI mock interviews helped me fix my mistakes and feel confident in real rounds.",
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
