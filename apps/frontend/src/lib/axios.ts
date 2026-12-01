import axios from "axios";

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
    const token = localStorage.getItem("token");
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

// Automatic response interceptor for plan limits and subscription expiry
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (typeof window !== "undefined") {
      const data = error.response?.data;
      if (
        error.response?.status === 403 &&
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
