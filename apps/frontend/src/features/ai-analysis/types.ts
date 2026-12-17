import type { Screen } from "@/types";
import type { ParsedResumeRecord } from "@/components/ParsedResumePreviewModal";

export type { Screen };

export interface ResumeSection {
  title: string;
  content: string;
  isHeader?: boolean;
  highlights?: string[];
}

export interface AnalysisData {
  id?: string;
  jobResumeId?: string;
  selectedTemplateId?: string;
  score: number;
  matchLevel: string;
  appliedSuggestionIds?: number[];
  workingPoints: string[];
  keywords: {
    matched: string[];
    partial: string[];
    missing: string[];
  };
  gaps: Array<{
    area: string;
    severity: "high" | "medium" | "low";
    detail: string;
  }>;
  suggestions: Array<{
    id: number;
    section?: string;
    text: string;
    impact: "high" | "medium" | "low";
    category: string;
  }>;
  resumeSections: ResumeSection[];
  parsedResume?: ParsedResumeRecord & Record<string, any>;
  resumeFileName?: string;
  jobDescription?: string;
  createdAt?: string;
}

export interface AIAnalysisProps {
  onNavigate?: (s: Screen) => void;
  onComplete?: () => void;
  hasActiveSubscription?: boolean;
  onOpenUpgradeModal?: () => void;
}
