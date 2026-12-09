import api, { REQUEST_CACHE_KEYS } from "@/lib/axios";
import { fetchWithTokenCache, invalidateRequestCache } from "@/lib/requestCache";

const RESUME_LIST_CACHE_TTL_MS = 20_000;

export function clearResumeListCache(): void {
  invalidateRequestCache(REQUEST_CACHE_KEYS.RESUME_LIST);
}

if (typeof window !== "undefined") {
  window.addEventListener("jobprep_resumes_updated", clearResumeListCache);
}

export interface ResumeApiRecord {
  _id: string;
  resume_title?: string;
  selected_template_id?: string;
  file_name?: string;
  resume_sections?: Array<{
    title: string;
    content: string;
    isHeader?: boolean;
    highlights?: string[];
  }>;
  [key: string]: unknown;
}

export async function fetchUserResumesApi<T = ResumeApiRecord>(options?: {
  search?: string;
  force?: boolean;
}): Promise<T[]> {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  if (!token) return [];

  if (options?.search) {
    const res = await api.get("/resume", { params: { search: options.search } });
    return res.data?.success && Array.isArray(res.data.data) ? (res.data.data as T[]) : [];
  }

  const list = await fetchWithTokenCache<T[]>(
    REQUEST_CACHE_KEYS.RESUME_LIST,
    async () => {
      const res = await api.get("/resume");
      return res.data?.success && Array.isArray(res.data.data) ? (res.data.data as T[]) : [];
    },
    { force: options?.force, ttlMs: RESUME_LIST_CACHE_TTL_MS }
  );

  return list ?? [];
}
