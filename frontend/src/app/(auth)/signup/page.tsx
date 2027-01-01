"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, UserPlus } from "lucide-react";

import { PasswordStrengthMeter } from "@/components/cyber-glass/PasswordStrengthMeter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { API_BASE, ApiError, apiFetch } from "@/lib/api-client";
import { signupSchema } from "@/lib/auth-schemas";

export default function SignupPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [devVerifyUrl, setDevVerifyUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setServerError(null);

    const parsed = signupSchema.safeParse({ name, email, password, confirmPassword });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => {
        const key = String(issue.path[0] ?? "form");
        if (!errs[key]) errs[key] = issue.message;
      });
      setFieldErrors(errs);
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch<{ message: string; dev_verify_url?: string | null }>("/auth/signup", {
        method: "POST",
        skipAuthRefresh: true,
        body: JSON.stringify({
          name: parsed.data.name,
          email: parsed.data.email,
          password: parsed.data.password,
          confirm_password: parsed.data.confirmPassword,
        }),
      });
      setSuccessMsg(res.message);
      setDevVerifyUrl(res.dev_verify_url ?? null);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.detail : "Unable to create account.");
    } finally {
      setLoading(false);
    }
  };

  if (successMsg) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-success/15 text-success">
          <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-xl font-bold">Verify your email</h1>
        <p className="text-sm text-muted-foreground">{successMsg}</p>
        {devVerifyUrl && (
          <div className="rounded-xl border border-primary/30 bg-primary/10 p-3 text-xs">
            <p className="mb-2 font-medium text-foreground">
              Local Dev (no SMTP): verify immediately
            </p>
            <Button asChild size="sm" variant="outline" className="w-full">
              <a href={devVerifyUrl}>Verify email now</a>
            </Button>
          </div>
        )}
        <Button asChild className="w-full">
          <Link href="/login">Go to Sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="text-center">
        <h1 className="font-display text-2xl font-bold tracking-tight">Create account</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Unlimited scans, history, and two-factor protection
        </p>
      </div>

      {serverError && (
        <div
          role="alert"
          className="rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-xs text-danger"
        >
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        <div className="space-y-1.5">
          <label htmlFor="signup-name" className="text-xs font-medium">
            Full name
          </label>
          <Input
            id="signup-name"
            type="text"
            autoComplete="name"
            placeholder="Alex Rivera"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {fieldErrors.name && <p className="text-xs text-danger">{fieldErrors.name}</p>}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signup-email" className="text-xs font-medium">
            Email address
          </label>
          <Input
            id="signup-email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {fieldErrors.email && <p className="text-xs text-danger">{fieldErrors.email}</p>}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signup-password" className="text-xs font-medium">
            Password
          </label>
          <Input
            id="signup-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {fieldErrors.password && <p className="text-xs text-danger">{fieldErrors.password}</p>}
          <PasswordStrengthMeter password={password} />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signup-confirm" className="text-xs font-medium">
            Confirm password
          </label>
          <Input
            id="signup-confirm"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          {fieldErrors.confirmPassword && (
            <p className="text-xs text-danger">{fieldErrors.confirmPassword}</p>
          )}
        </div>

        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Creating account...
            </>
          ) : (
            <>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Create account
            </>
          )}
        </Button>
      </form>

      <Button asChild variant="outline" className="w-full">
        <a href={`${API_BASE}/auth/google/login`}>Sign up with Google</a>
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
