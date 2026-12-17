import axios from "axios";
import { clearAuthSession, getValidStoredToken } from "@/lib/auth";
import { invalidateRequestCache } from "@/lib/requestCache";

export const REQUEST_CACHE_KEYS = {
  USER_ME: "user:me",
  SUBSCRIPTION_MY: "subscription:my",
  RESUME_LIST: "resume:list",
  AI_ANALYSIS_LATEST: "ai-analysis:latest",
} as const;

export const getApiBaseUrl = (): string => {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  if (typeof window !== "undefined" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
    return "https://jobprep-ai-uus1.onrender.com/api";
  }
  return "http://localhost:5001/api";
};

const api = axios.create({
  baseURL: getApiBaseUrl(),
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  config.baseURL = getApiBaseUrl();
  if (typeof window !== "undefined") {
    const token = getValidStoredToken();
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

// Automatic response interceptor for cache invalidation, plan limits, and subscription expiry
api.interceptors.response.use(
  (response) => {
    const method = response.config?.method?.toLowerCase();
    const url = response.config?.url || "";
    if (typeof window !== "undefined" && method && method !== "get") {
      if (url.includes("/resume")) {
        invalidateRequestCache(REQUEST_CACHE_KEYS.RESUME_LIST);
      }
      if (url.includes("/ai-analysis")) {
        invalidateRequestCache(REQUEST_CACHE_KEYS.AI_ANALYSIS_LATEST);
        if (url.includes("/ai-analysis/analyze")) {
          invalidateRequestCache(REQUEST_CACHE_KEYS.RESUME_LIST);
        }
      }
      if (url.includes("/subscriptions/") || url.includes("/payments/")) {
        invalidateRequestCache(REQUEST_CACHE_KEYS.SUBSCRIPTION_MY);
      }
      if (url.includes("/users/")) {
        invalidateRequestCache(REQUEST_CACHE_KEYS.USER_ME);
      }
    }
    return response;
  },
  (error) => {
    if (typeof window !== "undefined") {
      const data = error.response?.data;
      const requestUrl = error.config?.url || "";
      const hadAuthHeader = Boolean(error.config?.headers?.Authorization);

      if (
        error.response?.status === 401 &&
        !requestUrl.includes("/auth/") &&
        hadAuthHeader
      ) {
        clearAuthSession();
        const pathname = window.location.pathname;
        const isPublicPage =
          pathname === "/" ||
          pathname.startsWith("/landing-page") ||
          pathname.startsWith("/about") ||
          pathname.startsWith("/pricing") ||
          pathname.startsWith("/login") ||
          pathname.startsWith("/register") ||
          pathname.startsWith("/forgot-password") ||
          pathname.startsWith("/callback");
        if (!isPublicPage) {
          window.location.assign("/login");
        }
        return Promise.reject(error);
      }

      if (error.response?.status === 403 && (data?.accountDeleted || data?.accountDeletionPending)) {
        const msg =
          data?.message ||
          "Your account cannot be accessed right now.";
        clearAuthSession();
        if (!window.location.pathname.startsWith("/login") && !window.location.pathname.startsWith("/recover-account")) {
          window.location.assign(`/login?error=${encodeURIComponent(msg)}`);
        }
        return Promise.reject(error);
      }

      if (
        error.response?.status === 403 &&
        !data?.accountDeactivated &&
        !data?.accountSuspended &&
        (data?.limitReached ||
          data?.isExpired ||
          (typeof data?.message === "string" &&
            (data.message.toLowerCase().includes("limit") ||
              data.message.toLowerCase().includes("upgrade") ||
              data.message.toLowerCase().includes("expired"))))
      ) {
        const msg =
          data?.message ||
          "Your plan limit has been reached. Upgrade your plan to continue.";
        const variant = data?.isExpired || msg.toLowerCase().includes("expired") ? "expired" : "limit";
        window.dispatchEvent(
          new CustomEvent("plan-limit-toast", {
            detail: { message: msg, variant },
          })
        );
        window.dispatchEvent(
          new CustomEvent("open-membership-modal", {
            detail: {
              message: msg,
              feature: data?.feature,
              isExpired: Boolean(data?.isExpired),
            },
          })
        );
      }
    }
    return Promise.reject(error);
  }
);

export default api;
