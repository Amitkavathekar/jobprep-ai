"use client";

import { Suspense, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import {
  sendRecoverAccountOtpApi,
  verifyRecoverAccountOtpApi,
} from "@/services/userService";

function RecoverAccountContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get("email") || "";
  const initialScheduledDeletionAt = searchParams.get("scheduledDeletionAt");

  const [step, setStep] = useState<"request" | "verify" | "success">("request");
  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [scheduledDeletionAt, setScheduledDeletionAt] = useState<string | null>(
    initialScheduledDeletionAt
  );
  const [loading, setLoading] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(45);

  useEffect(() => {
    if (step !== "verify" || resendCountdown <= 0) return;
    const timer = setInterval(() => {
      setResendCountdown((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [step, resendCountdown]);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      toast.warning("Please enter a valid registered email address.");
      return;
    }

    try {
      setLoading(true);
      const res = await sendRecoverAccountOtpApi(cleanEmail);
      setScheduledDeletionAt(res.data?.scheduledDeletionAt || null);
      toast.success(res.message || "Recovery verification code sent to your email.");
      setStep("verify");
      setResendCountdown(45);
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        "Could not start account recovery for this email.";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendCountdown > 0 || loading) return;
    try {
      setLoading(true);
      const res = await sendRecoverAccountOtpApi(email.trim().toLowerCase());
      setOtp(["", "", "", "", "", ""]);
      toast.info(res.message || "New recovery code sent to your email.");
      setResendCountdown(45);
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message || "Failed to resend verification code."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    const numeric = value.replace(/\D/g, "");
    const digit = numeric.length > 1 ? numeric.slice(-1) : numeric;
    const nextOtp = [...otp];
    nextOtp[index] = digit;
    setOtp(nextOtp);
    if (digit && index < 5) {
      document.getElementById(`recover-otp-${index + 1}`)?.focus();
    }
  };

  const handleOtpKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      document.getElementById(`recover-otp-${index - 1}`)?.focus();
    }
  };

  const handlePasteOtp = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").trim().slice(0, 6);
    if (/^\d+$/.test(pasted)) {
      const nextOtp = [...otp];
      for (let i = 0; i < pasted.length; i++) {
        nextOtp[i] = pasted[i];
      }
      setOtp(nextOtp);
      const nextIdx = Math.min(pasted.length, 5);
      document.getElementById(`recover-otp-${nextIdx}`)?.focus();
    }
  };

  const handleVerifyRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = otp.join("").trim();
    if (!/^\d{6}$/.test(code)) {
      toast.warning("Please enter the 6-digit numeric verification code.");
      return;
    }

    try {
      setLoading(true);
      const res = await verifyRecoverAccountOtpApi(email.trim().toLowerCase(), code);
      toast.success(res.message || "Your account has been restored!");
      setStep("success");
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        "Invalid or expired recovery verification code.";
      toast.error(msg);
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

      <div className="fade-in w-full max-w-[460px] px-0 sm:px-5">
        <div className="mb-6 text-center sm:mb-7">
          <div className="gradient-text text-2xl font-extrabold tracking-tight sm:text-[28px]">
            JobPrep AI
          </div>
        </div>

        <div className="glass p-5 sm:px-7 sm:py-8">
          {step === "request" && (
            <div>
              <div className="mb-6 text-center">
                <div className="mx-auto mb-3.5 flex size-13 items-center justify-center rounded-full border border-cyan-500/30 bg-cyan-500/15 text-cyan-300 shadow-[0_0_20px_rgba(6,182,212,0.25)]">
                  <RotateCcw className="size-5" />
                </div>
                <h2 className="mb-1.5 text-xl font-bold text-white">
                  Recover My Account
                </h2>
                <p className="text-xs leading-relaxed text-slate-400">
                  Restore an account scheduled for deletion within the 30-day recovery window.
                </p>
                {scheduledDeletionAt && (
                  <p className="mt-2.5 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
                    Your account is scheduled for permanent deletion on{" "}
                    <strong>{new Date(scheduledDeletionAt).toLocaleDateString()}</strong>. Verify your email below to recover it.
                  </p>
                )}
              </div>

              <form onSubmit={handleSendOtp} className="flex flex-col gap-4">
                <div>
                  <label className="mb-1.5 block text-[13px] font-medium text-slate-300">
                    Registered Email Address
                  </label>
                  <input
                    className="glass-input"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoFocus
                  />
                </div>

                <button
                  type="submit"
                  className="btn-primary flex items-center justify-center gap-2 py-3 text-sm"
                  disabled={loading}
                >
                  {loading ? "Sending Code..." : "Send Recovery Code →"}
                </button>
              </form>
            </div>
          )}

          {step === "verify" && (
            <div>
              <div className="mb-5 text-center">
                <div className="mx-auto mb-3 flex size-13 items-center justify-center rounded-full border border-cyan-500/30 bg-cyan-500/15 text-xl shadow-[0_0_20px_rgba(6,182,212,0.2)]">
                  ✉️
                </div>
                <h2 className="mb-1.5 text-xl font-bold text-white">
                  Verify Your Email
                </h2>
                <p className="text-xs leading-relaxed text-slate-400">
                  Code sent to <span className="font-semibold text-cyan-300">{email}</span>
                  {" • "}
                  <button
                    type="button"
                    onClick={() => setStep("request")}
                    className="cursor-pointer border-0 bg-transparent p-0 text-xs text-violet-300 underline"
                  >
                    Change
                  </button>
                </p>
                {scheduledDeletionAt && (
                  <p className="mt-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
                    Scheduled deletion date:{" "}
                    <strong>{new Date(scheduledDeletionAt).toLocaleDateString()}</strong>
                  </p>
                )}
              </div>

              <form onSubmit={handleVerifyRecovery} className="flex flex-col gap-4">
                <div>
                  <label className="mb-2 block text-center text-xs font-medium text-slate-300">
                    Enter 6-Digit Recovery Code
                  </label>
                  <div
                    className="flex justify-center gap-1.5 sm:gap-2"
                    onPaste={handlePasteOtp}
                  >
                    {otp.map((digit, index) => (
                      <input
                        key={index}
                        id={`recover-otp-${index}`}
                        type="text"
                        inputMode="numeric"
                        maxLength={1}
                        value={digit}
                        onChange={(e) => handleOtpChange(index, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(index, e)}
                        className="h-11 w-10 rounded-lg border border-white/15 bg-white/[0.04] text-center text-base font-bold text-white outline-none transition focus:border-cyan-400 sm:h-12 sm:w-11 sm:text-lg"
                      />
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn-primary py-3 text-sm"
                  disabled={loading}
                >
                  {loading ? "Verifying..." : "Verify & Recover Account →"}
                </button>
              </form>

              <div className="mt-4 text-center text-xs text-slate-400">
                Didn&apos;t receive the code?{" "}
                <button
                  type="button"
                  disabled={resendCountdown > 0 || loading}
                  onClick={handleResend}
                  className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-cyan-300 disabled:cursor-not-allowed disabled:text-slate-500"
                >
                  {resendCountdown > 0 ? `Resend in ${resendCountdown}s` : "Resend Code"}
                </button>
              </div>
            </div>
          )}

          {step === "success" && (
            <div className="py-2 text-center">
              <div className="mx-auto mb-4 flex size-15 items-center justify-center rounded-full border border-emerald-500/40 bg-emerald-500/15 text-2xl text-emerald-300 shadow-[0_0_25px_rgba(16,185,129,0.28)]">
                ✓
              </div>
              <h2 className="mb-2 text-xl font-bold text-white">
                Account Restored!
              </h2>
              <p className="mb-6 text-xs leading-relaxed text-slate-300">
                Your scheduled deletion has been cancelled and full access to your JobPrep AI account and existing data has been restored.
              </p>
              <button
                type="button"
                onClick={() => router.push("/login")}
                className="btn-primary w-full py-3 text-sm"
              >
                Sign In Now →
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function RecoverAccountPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0a0812]" />}>
      <RecoverAccountContent />
    </Suspense>
  );
}
