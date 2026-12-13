"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import api from "@/lib/axios";

interface ForgotPasswordProps {
  onBackToLogin?: () => void;
  onBackToLanding?: () => void;
  showBackToLanding?: boolean;
  defaultEmail?: string;
}

export const FORGOT_PASSWORD_RESET_STORAGE_KEY = "forgot_password_reset_session";

export default function ForgotPassword({
  onBackToLogin,
  onBackToLanding,
  showBackToLanding = false,
  defaultEmail = "",
}: ForgotPasswordProps) {
  const router = useRouter();
  const handleBackToLogin = onBackToLogin ?? (() => router.push("/login"));
  const handleBackToLanding =
    onBackToLanding ?? (showBackToLanding ? () => router.push("/") : undefined);
  const [step, setStep] = useState<"request" | "verify">("request");
  const [email, setEmail] = useState(defaultEmail);
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendCountdown, setResendCountdown] = useState(45);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (step === "verify" && resendCountdown > 0) {
      timer = setInterval(() => {
        setResendCountdown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [step, resendCountdown]);

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email || !email.includes("@")) {
      setError("Please enter a valid email address.");
      toast.warning("Please enter a valid email address.");
      return;
    }

    try {
      setLoading(true);
      await api.post("/auth/forgot-password/send-otp", {
        email: email.trim().toLowerCase(),
      });
      toast.success("Verification code sent to your email.");
      setStep("verify");
      setResendCountdown(45);
    } catch (err: any) {
      console.error("send otp error:", err);
      const message =
        err.response?.data?.message || "Failed to send verification code. Please try again.";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    const numeric = value.replace(/\D/g, "");
    const digit = numeric.length > 1 ? numeric.slice(-1) : numeric;
    const newOtp = [...otp];
    newOtp[index] = digit;
    setOtp(newOtp);

    // Auto-focus next input
    if (digit && index < 5) {
      const nextInput = document.getElementById(`otp-input-${index + 1}`);
      nextInput?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      const prevInput = document.getElementById(`otp-input-${index - 1}`);
      prevInput?.focus();
    }
  };

  const handlePasteOtp = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData("text").trim().slice(0, 6);
    if (/^\d+$/.test(pastedData)) {
      const newOtp = [...otp];
      for (let i = 0; i < pastedData.length; i++) {
        newOtp[i] = pastedData[i];
      }
      setOtp(newOtp);
      const nextIdx = Math.min(pastedData.length, 5);
      document.getElementById(`otp-input-${nextIdx}`)?.focus();
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const enteredOtp = otp.join("").trim();
    if (enteredOtp.length < 6) {
      setError("Please enter the complete 6-digit verification code.");
      toast.warning("Please enter the complete 6-digit verification code.");
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();

    try {
      setLoading(true);
      await api.post("/auth/forgot-password/verify-otp", {
        email: normalizedEmail,
        otp: enteredOtp,
      });

      try {
        sessionStorage.setItem(
          FORGOT_PASSWORD_RESET_STORAGE_KEY,
          JSON.stringify({ email: normalizedEmail, otp: enteredOtp })
        );
      } catch {}

      toast.success("OTP verified! Please set your new password.");
      router.push("/forgot-password/reset-password");
    } catch (err: any) {
      console.error("verify otp error:", err);
      const message =
        err.response?.data?.message || "Invalid or expired verification code.";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendCountdown > 0) return;
    try {
      setLoading(true);
      setError(null);
      await api.post("/auth/forgot-password/send-otp", {
        email: email.trim().toLowerCase(),
      });
      toast.info("New verification code sent to your email.");
      setResendCountdown(45);
    } catch (err: any) {
      console.error("resend otp error:", err);
      const message =
        err.response?.data?.message || "Failed to resend code. Please try again.";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mesh-bg relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden px-4 py-12">
      {/* Back to landing or login in top-left */}
      <div className="z-10 mb-6 flex w-full max-w-[460px] flex-wrap items-center gap-2.5 sm:absolute sm:top-6 sm:left-6 sm:mb-0 sm:w-auto">
        {handleBackToLanding && (
          <button
            onClick={handleBackToLanding}
            className="flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-4 py-2 text-[13px] font-semibold text-white transition-all hover:bg-white/10 cursor-pointer sm:min-h-0"
          >
            ← Back to Home
          </button>
        )}
        <button
          onClick={handleBackToLogin}
          className="flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-4 py-2 text-[13px] font-semibold text-[#a78bfa] transition-all hover:bg-white/10 cursor-pointer sm:min-h-0"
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
        {/* Logo */}
        <div className="mb-6 text-center sm:mb-7">
          <div className="gradient-text text-2xl font-extrabold tracking-tight sm:text-[28px]">
            JobPrep AI
          </div>
          <div
            style={{
              color: "rgba(148,163,184,0.7)",
              fontSize: 14,
              marginTop: 4,
            }}
          >
          </div>
        </div>

        {/* Card */}
        <div className="glass p-5 sm:px-7 sm:py-8">
          {/* STEP 1: Enter Email */}
          {step === "request" && (
            <div>
              <div style={{ textAlign: "center", marginBottom: 24 }}>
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
                    margin: "0 auto 14px auto",
                    fontSize: 22,
                    boxShadow: "0 0 20px rgba(124, 58, 237, 0.25)",
                  }}
                >
                  🔒
                </div>
                <h2 style={{ fontSize: 20, fontWeight: 700, color: "#fff", marginBottom: 6 }}>
                  Forgot Password?
                </h2>
                <p
                  style={{
                    fontSize: 13,
                    color: "rgba(148,163,184,0.8)",
                    lineHeight: 1.5,
                    maxWidth: 340,
                    margin: "0 auto",
                  }}
                >
                Enter your registered email to receive a 6-digit OTP.
                </p>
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

              <form onSubmit={handleSendCode} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div>
                  <label
                    style={{
                      fontSize: 13,
                      fontWeight: 500,
                      color: "rgba(148,163,184,0.8)",
                      display: "block",
                      marginBottom: 6,
                    }}
                  >
                    Email Address
                  </label>
                  <input
                    className="glass-input"
                    type="email"
                    placeholder="arjun@email.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoFocus
                  />
                </div>

                <button
                  type="submit"
                  className="btn-primary"
                  style={{
                    padding: "13px 0",
                    fontSize: 15,
                    marginTop: 6,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                  }}
                  disabled={loading}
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
                    "Send Verification Code →"
                  )}
                </button>
              </form>

              <div style={{ marginTop: 22, textAlign: "center" }}>
                <span
                  onClick={handleBackToLogin}
                  style={{
                    fontSize: 13,
                    color: "#a78bfa",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    transition: "color 0.2s",
                  }}
                >
                  ← Back to Sign In
                </span>
              </div>
            </div>
          )}

          {/* STEP 2: Verify OTP Code */}
          {step === "verify" && (
            <div>
              <div style={{ textAlign: "center", marginBottom: 20 }}>
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: "50%",
                    background: "rgba(6, 182, 212, 0.15)",
                    border: "1px solid rgba(6, 182, 212, 0.3)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    margin: "0 auto 12px auto",
                    fontSize: 22,
                    boxShadow: "0 0 20px rgba(6, 182, 212, 0.2)",
                  }}
                >
                  ✉️
                </div>
                <h2 style={{ fontSize: 20, fontWeight: 700, color: "#fff", marginBottom: 6 }}>
                  Verify Your Code
                </h2>
                <p style={{ fontSize: 13, color: "rgba(148,163,184,0.8)", lineHeight: 1.4 }}>
                  Code sent to <span style={{ color: "#67e8f9", fontWeight: 600 }}>{email}</span>
                  {" • "}
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setStep("request");
                    }}
                    style={{
                      background: "none",
                      border: "none",
                      color: "#a78bfa",
                      fontSize: 12,
                      cursor: "pointer",
                      textDecoration: "underline",
                      padding: 0,
                    }}
                  >
                    Change
                  </button>
                </p>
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

              <form onSubmit={handleVerifyOtp} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div>
                  <label
                    style={{
                      fontSize: 13,
                      fontWeight: 500,
                      color: "rgba(148,163,184,0.8)",
                      display: "block",
                      marginBottom: 8,
                      textAlign: "center",
                    }}
                  >
                    Enter 6-Digit Verification Code
                  </label>
                  <div
                    className="flex justify-center gap-1.5 sm:gap-2"
                    onPaste={handlePasteOtp}
                  >
                    {otp.map((digit, index) => (
                      <input
                        key={index}
                        id={`otp-input-${index}`}
                        type="text"
                        inputMode="numeric"
                        maxLength={1}
                        value={digit}
                        onChange={(e) => handleOtpChange(index, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(index, e)}
                        className="h-11 w-10 rounded-lg text-center text-base font-bold text-white outline-none transition-all sm:h-12 sm:w-11 sm:text-lg"
                        style={{
                          border: digit
                            ? "1px solid rgba(124, 58, 237, 0.7)"
                            : "1px solid rgba(255, 255, 255, 0.12)",
                          background: digit
                            ? "rgba(124, 58, 237, 0.15)"
                            : "rgba(255, 255, 255, 0.05)",
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: 12,
                    color: "rgba(148,163,184,0.7)",
                  }}
                >
                  <span>Didn&apos;t receive code?</span>
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={resendCountdown > 0}
                    style={{
                      background: "none",
                      border: "none",
                      color: resendCountdown > 0 ? "rgba(148,163,184,0.4)" : "#67e8f9",
                      fontWeight: 600,
                      cursor: resendCountdown > 0 ? "not-allowed" : "pointer",
                      padding: 0,
                    }}
                  >
                    {resendCountdown > 0 ? `Resend in ${resendCountdown}s` : "Resend Code"}
                  </button>
                </div>

                <button
                  type="submit"
                  className="btn-primary"
                  style={{
                    padding: "13px 0",
                    fontSize: 15,
                    marginTop: 6,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                  }}
                  disabled={loading}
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
                    "Verify OTP →"
                  )}
                </button>
              </form>

              <div style={{ marginTop: 20, textAlign: "center" }}>
                <span
                  onClick={handleBackToLogin}
                  style={{
                    fontSize: 13,
                    color: "#a78bfa",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  ← Back to Sign In
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Footer info */}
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
