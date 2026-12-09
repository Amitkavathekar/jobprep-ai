import api, { REQUEST_CACHE_KEYS } from "@/lib/axios";
import { fetchWithTokenCache, invalidateRequestCache } from "@/lib/requestCache";
import type { AnalysisData } from "@/features/ai-analysis/types";

const AI_ANALYSIS_CACHE_TTL_MS = 20_000;

export type LatestAiAnalysisData = AnalysisData & {
  selectedTemplateId?: string;
};

export interface LatestAiAnalysisResult<T = LatestAiAnalysisData> {
  data: T | null;
  notFound?: boolean;
}

export function clearLatestAiAnalysisCache(): void {
  invalidateRequestCache(REQUEST_CACHE_KEYS.AI_ANALYSIS_LATEST);
}

export async function fetchLatestAiAnalysisApi<T = LatestAiAnalysisData>(options?: {
  force?: boolean;
}): Promise<LatestAiAnalysisResult<T> | null> {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  if (!token) return null;

  return fetchWithTokenCache<LatestAiAnalysisResult<T>>(
    REQUEST_CACHE_KEYS.AI_ANALYSIS_LATEST,
    async () => {
      try {
        const res = await api.get("/ai-analysis/latest");
        if (res?.data?.success && res.data.data) {
          return { data: res.data.data as T };
        }
        return { data: null };
      } catch (err: unknown) {
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (status === 404) {
          return { data: null, notFound: true };
        }
        throw err;
      }
    },
    { force: options?.force, ttlMs: AI_ANALYSIS_CACHE_TTL_MS }
  );
}
