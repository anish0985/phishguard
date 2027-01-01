"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Loader2, ShieldAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, apiFetch } from "@/lib/api-client";

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [status, setStatus] = useState<"idle" | "verifying" | "verified" | "error">(
    token ? "verifying" : "idle",
  );
  const [message, setMessage] = useState("");
  const [resendEmail, setResendEmail] = useState("");
  const [resendInfo, setResendInfo] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{ message: string }>("/auth/verify-email", {
          method: "POST",
          skipAuthRefresh: true,
          body: JSON.stringify({ token }),
        });
        if (active) {
          setStatus("verified");
          setMessage(res.message);
        }
      } catch (err) {
        if (active) {
          setStatus("error");
          setMessage(
            err instanceof ApiError ? err.detail : "Invalid or expired verification link.",
          );
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resendEmail) return;
    const res = await apiFetch<{ message: string }>("/auth/resend-verification", {
      method: "POST",
      skipAuthRefresh: true,
      body: JSON.stringify({ email: resendEmail }),
    });
    setResendInfo(res.message);
  };

  if (status === "verifying") {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">Verifying your email address...</p>
      </div>
    );
  }

  if (status === "verified") {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-success/15 text-success">
          <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-xl font-bold">Email verified</h1>
        <p className="text-sm text-muted-foreground">{message}</p>
        <Button asChild className="w-full">
          <Link href="/login">Sign in to start scanning</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-center">
      {status === "error" && (
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-danger/15 text-danger">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
      )}
      <h1 className="font-display text-xl font-bold">
        {status === "error" ? "Verification failed" : "Verify your email"}
      </h1>
      <p className="text-sm text-muted-foreground">
        {message || "Enter your email below to receive a fresh verification link."}
      </p>

      {resendInfo && (
        <div className="rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-xs">
          {resendInfo}
        </div>
      )}

      <form onSubmit={handleResend} className="space-y-3 text-left">
        <Input
          type="email"
          placeholder="you@company.com"
          value={resendEmail}
          onChange={(e) => setResendEmail(e.target.value)}
          required
        />
        <Button type="submit" className="w-full">
          Resend verification link
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        <Link href="/login" className="text-primary hover:underline">
          Back to Sign in
        </Link>
      </p>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<Skeleton className="h-52 w-full" />}>
      <VerifyEmailInner />
    </Suspense>
  );
}
