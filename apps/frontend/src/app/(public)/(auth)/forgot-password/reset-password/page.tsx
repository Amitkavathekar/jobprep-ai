"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/axios";
import { FORGOT_PASSWORD_RESET_STORAGE_KEY } from "@/features/auth/components/ForgotPassword";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface VerifiedOtpSession {
  email: string;
  otp: string;
}

function getPasswordStrength(pwd: string) {
  if (!pwd) return { score: 0, label: "", color: "" };
  let score = 0;
  if (pwd.length >= 8) score++;
  if (/[A-Z]/.test(pwd)) score++;
  if (/[0-9]/.test(pwd)) score++;
  if (/[^A-Za-z0-9]/.test(pwd)) score++;

  if (score <= 1) return { score: 1, label: "Weak", color: "#ef4444" };
  if (score === 2 || score === 3) return { score: 2, label: "Good", color: "#f59e0b" };
  return { score: 3, label: "Strong", color: "#10b981" };
}

function validateNewPassword(pwd: string): string | null {
  if (!pwd) return "New password is required.";
  if (pwd.length < 8) return "Password must be at least 8 characters long.";
  if (!/[A-Z]/.test(pwd)) return "Password must contain at least one uppercase letter.";
  if (!/[0-9]/.test(pwd)) return "Password must contain at least one number.";
  return null;
}

function subscribeSession(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function readVerifiedOtpSessionRaw(): string {
  try {
    return sessionStorage.getItem(FORGOT_PASSWORD_RESET_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export default function ResetPasswordPage() {
  const router = useRouter();
  const sessionRaw = useSyncExternalStore(
    subscribeSession,
    readVerifiedOtpSessionRaw,
    () => "__ssr__"
  );
  const checkedSession = sessionRaw !== "__ssr__";
  const session = useMemo<VerifiedOtpSession | null>(() => {
    if (!sessionRaw || sessionRaw === "__ssr__") return null;
    try {
      const parsed = JSON.parse(sessionRaw);
      if (parsed?.email && parsed?.otp) {
        return { email: String(parsed.email), otp: String(parsed.otp) };
      }
    } catch {
      return null;
    }
    return null;
  }, [sessionRaw]);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [touchedNew, setTouchedNew] = useState(false);
  const [touchedConfirm, setTouchedConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  const newPasswordError = useMemo(
    () => validateNewPassword(newPassword),
    [newPassword]
  );

  const confirmPasswordError = useMemo(() => {
    if (!confirmPassword) return "Please confirm your new password.";
    if (confirmPassword !== newPassword) return "Passwords do not match.";
    return null;
  }, [confirmPassword, newPassword]);

  const isFormValid = !newPasswordError && !confirmPasswordError;
  const strength = getPasswordStrength(newPassword);

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouchedNew(true);
    setTouchedConfirm(true);
    setError(null);

    if (!session) {
      setError("Your OTP verification session expired. Please verify your OTP again.");
      return;
    }

    if (newPasswordError) {
      setError(newPasswordError);
      toast.warning(newPasswordError);
      return;
    }

    if (confirmPasswordError) {
      setError(confirmPasswordError);
      toast.warning(confirmPasswordError);
      return;
    }

    try {
      setLoading(true);
      await api.post("/auth/forgot-password/reset-password", {
        email: session.email,
        otp: session.otp,
        newPassword,
        confirmPassword,
      });

      try {
        sessionStorage.removeItem(FORGOT_PASSWORD_RESET_STORAGE_KEY);
      } catch {}

      toast.success("Password updated successfully!");
      setIsSuccess(true);
    } catch (err: any) {
      console.error("reset password error:", err);
      const message =
        err.response?.data?.message || "Failed to update password. Please try again.";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mesh-bg relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden px-4 py-12">
      <div className="z-10 mb-6 flex w-full max-w-[460px] flex-wrap items-center gap-2.5 sm:absolute sm:top-6 sm:left-6 sm:mb-0 sm:w-auto">
        <button
          type="button"
          onClick={() => router.push("/")}
          className="flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-4 py-2 text-[13px] font-semibold text-white transition-all hover:bg-white/10 sm:min-h-0"
        >
          ← Back to Home
        </button>
        <button
          type="button"
          onClick={() => router.push("/login")}
          className="flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-4 py-2 text-[13px] font-semibold text-[#a78bfa] transition-all hover:bg-white/10 sm:min-h-0"
        >
          Sign In
        </button>
      </div>

      {/* Decorative Orbs */}
      <div
        style={{
          position: "absolute",
          top: -100,
          left: -100,
          width: 400,
          height: 400,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(124,58,237,0.2) 0%, transparent 70%)",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: -80,
          right: -80,
          width: 350,
          height: 350,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(6,182,212,0.18) 0%, transparent 70%)",
          pointerEvents: "none",
        }}
      />

      <div className="fade-in w-full max-w-[460px] px-0 sm:px-5">
        <div className="mb-6 text-center sm:mb-7">
          <div className="gradient-text text-2xl font-extrabold tracking-tight sm:text-[28px]">
            JobPrep AI
          </div>
        </div>

        <div className="glass p-5 sm:px-7 sm:py-8">
          {!checkedSession ? null : !session && !isSuccess ? (
            <div style={{ textAlign: "center", padding: "10px 0" }}>
              <h2 style={{ fontSize: 20, fontWeight: 700, color: "#fff", marginBottom: 8 }}>
                Verification Required
              </h2>
              <p
                style={{
                  fontSize: 13,
                  color: "rgba(148,163,184,0.8)",
                  lineHeight: 1.5,
                  marginBottom: 20,
                }}
              >
                Please verify your email OTP before setting a new password.
              </p>
              <button
                type="button"
                onClick={() => router.push("/forgot-password")}
                className="btn-primary w-full py-3 text-sm"
              >
                Go to Forgot Password →
              </button>
            </div>
          ) : isSuccess ? (
            <div style={{ textAlign: "center", padding: "10px 0" }}>
              <div
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: "50%",
                  background: "rgba(16, 185, 129, 0.15)",
                  border: "1px solid rgba(16, 185, 129, 0.4)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "0 auto 18px auto",
                  fontSize: 28,
                  color: "#34d399",
                  boxShadow: "0 0 25px rgba(16, 185, 129, 0.3)",
                }}
              >
                ✓
              </div>

              <h2 style={{ fontSize: 22, fontWeight: 700, color: "#fff", marginBottom: 8 }}>
                Password Updated!
              </h2>

              <p
                style={{
                  fontSize: 14,
                  color: "rgba(148,163,184,0.8)",
                  lineHeight: 1.6,
                  marginBottom: 24,
                }}
              >
                Your password has been successfully reset. You can now securely sign in to JobPrep AI with your new password.
              </p>

              <button
                type="button"
                onClick={() => router.push("/login")}
                className="btn-primary"
                style={{
                  width: "100%",
                  padding: "13px 0",
                  fontSize: 15,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                Sign In Now →
              </button>
            </div>
          ) : (
            <div>
              <div style={{ textAlign: "center", marginBottom: 20 }}>
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: "50%",
                    background: "rgba(124, 58, 237, 0.15)",
                    border: "1px solid rgba(124, 58, 237, 0.3)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    margin: "0 auto 12px auto",
                    fontSize: 22,
                    boxShadow: "0 0 20px rgba(124, 58, 237, 0.25)",
                  }}
                >
                  🔑
                </div>
                <h2 style={{ fontSize: 20, fontWeight: 700, color: "#fff", marginBottom: 6 }}>
                  Set New Password
                </h2>
                
              </div>

              {error && (
                <div
                  style={{
                    background: "rgba(239, 68, 68, 0.15)",
                    border: "1px solid rgba(239, 68, 68, 0.3)",
                    color: "#fca5a5",
                    padding: "10px 14px",
                    borderRadius: 8,
                    fontSize: 13,
                    marginBottom: 16,
                    textAlign: "center",
                  }}
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleResetPassword} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div>
                  <label
                    htmlFor="new-password"
                    style={{
                      fontSize: 13,
                      fontWeight: 500,
                      color: "rgba(148,163,184,0.8)",
                      display: "block",
                      marginBottom: 6,
                    }}
                  >
                    New Password
                  </label>
                  <div style={{ position: "relative" }}>
                    <input
                      id="new-password"
                      className="glass-input"
                      type={showPassword ? "text" : "password"}
                      placeholder="Min 8 chars, 1 uppercase & 1 number"
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        setTouchedNew(true);
                        setError(null);
                      }}
                      style={{ width: "100%", paddingRight: 40 }}
                      required
                    />
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            aria-label={showPassword ? "Hide password" : "Show password"}
                            onClick={() => setShowPassword(!showPassword)}
                            style={{
                              position: "absolute",
                              right: 10,
                              top: "50%",
                              transform: "translateY(-50%)",
                              background: "none",
                              border: "none",
                              color: "rgba(148,163,184,0.8)",
                              cursor: "pointer",
                              padding: 4,
                              display: "flex",
                              alignItems: "center",
                            }}
                          >
                            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                          </button>
                        }
                      />
                      <TooltipContent side="top" sideOffset={6}>
                        {showPassword ? "Hide password" : "Show password"}
                      </TooltipContent>
                    </Tooltip>
                  </div>

                  {touchedNew && newPasswordError && (
                    <p className="mt-1.5 text-xs text-red-400">{newPasswordError}</p>
                  )}

                  {newPassword && (
                    <div style={{ marginTop: 6 }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          fontSize: 11,
                          marginBottom: 4,
                          color: "rgba(148,163,184,0.7)",
                        }}
                      >
                        <span>Strength:</span>
                        <span style={{ color: strength.color, fontWeight: 600 }}>{strength.label}</span>
                      </div>
                      <div
                        style={{
                          height: 4,
                          width: "100%",
                          background: "rgba(255,255,255,0.08)",
                          borderRadius: 2,
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            height: "100%",
                            width: `${(strength.score / 3) * 100}%`,
                            background: strength.color,
                            transition: "all 0.3s ease",
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="confirm-password"
                    style={{
                      fontSize: 13,
                      fontWeight: 500,
                      color: "rgba(148,163,184,0.8)",
                      display: "block",
                      marginBottom: 6,
                    }}
                  >
                    Confirm Password
                  </label>
                  <div style={{ position: "relative" }}>
                    <input
                      id="confirm-password"
                      className="glass-input"
                      type={showConfirmPassword ? "text" : "password"}
                      placeholder="Re-enter new password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        setTouchedConfirm(true);
                        setError(null);
                      }}
                      style={{ width: "100%", paddingRight: 40 }}
                      required
                    />
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                            style={{
                              position: "absolute",
                              right: 10,
                              top: "50%",
                              transform: "translateY(-50%)",
                              background: "none",
                              border: "none",
                              color: "rgba(148,163,184,0.8)",
                              cursor: "pointer",
                              padding: 4,
                              display: "flex",
                              alignItems: "center",
                            }}
                          >
                            {showConfirmPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                          </button>
                        }
                      />
                      <TooltipContent side="top" sideOffset={6}>
                        {showConfirmPassword ? "Hide password" : "Show password"}
                      </TooltipContent>
                    </Tooltip>
                  </div>

                  {touchedConfirm && confirmPasswordError && (
                    <p className="mt-1.5 text-xs text-red-400">{confirmPasswordError}</p>
                  )}
                </div>

                <button
                  type="submit"
                  className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
                  style={{
                    padding: "13px 0",
                    fontSize: 15,
                    marginTop: 6,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                  }}
                  disabled={loading || !isFormValid}
                >
                  {loading ? (
                    <span
                      style={{
                        display: "inline-block",
                        width: 18,
                        height: 18,
                        border: "2px solid rgba(255,255,255,0.3)",
                        borderTopColor: "white",
                        borderRadius: "50%",
                        animation: "spin-slow 0.8s linear infinite",
                      }}
                    />
                  ) : (
                    "Update Password →"
                  )}
                </button>
              </form>

              <div style={{ marginTop: 20, textAlign: "center" }}>
                <button
                  type="button"
                  onClick={() => router.push("/forgot-password")}
                  style={{
                    background: "none",
                    border: "none",
                    fontSize: 13,
                    color: "#a78bfa",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  ← Back to Verification
                </button>
              </div>
            </div>
          )}
        </div>

        <div
          style={{
            textAlign: "center",
            marginTop: 20,
            fontSize: 12,
            color: "rgba(148,163,184,0.4)",
          }}
        >
          Protected by JobPrep AI Security
        </div>
      </div>
    </div>
  );
}
