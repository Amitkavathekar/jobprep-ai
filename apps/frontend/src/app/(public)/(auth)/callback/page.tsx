"use client";

import { useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SquareSpin } from "@/components/ui/loader";

function CallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const token = searchParams.get("token");
    const role = searchParams.get("role");
    const error = searchParams.get("error");

    if (error) {
      router.push(`/login?error=${encodeURIComponent(error)}`);
      return;
    }

    if (token) {
      // Store token in localStorage & cookies
      localStorage.setItem("token", token);
      localStorage.setItem("show_complete_profile_modal", "true");
      document.cookie = `token=${encodeURIComponent(token)}; path=/; SameSite=Lax`;
      document.cookie = `user_role=${encodeURIComponent(role === "admin" ? "admin" : "user")}; path=/; SameSite=Lax`;

      window.location.assign("/dashboard");
    } else {
      router.push("/login");
    }
  }, [router, searchParams]);

  return (
    <div className="flex flex-col items-center justify-center space-y-4">
      <SquareSpin size="lg" />
      <p className="text-sm font-medium text-slate-300">
        Authenticating &amp; signing you in...
      </p>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <main className="flex h-screen w-full items-center justify-center bg-[#07071a]">
      <Suspense fallback={<SquareSpin size="lg" text="Loading..." />}>
        <CallbackContent />
      </Suspense>
    </main>
  );
}
