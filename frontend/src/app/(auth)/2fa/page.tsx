"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Shield } from "lucide-react";

import { useAuth } from "@/components/providers/app-providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, apiFetch } from "@/lib/api-client";
import type { AuthTokenResponse } from "@/types/api";

export default function TwoFactorPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setChallengeToken(sessionStorage.getItem("pg_2fa_challenge"));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeToken) {
      setError("2FA session expired. Please sign in again.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const resp = await apiFetch<AuthTokenResponse>("/auth/2fa/login-verify", {
        method: "POST",
        skipAuthRefresh: true,
        body: JSON.stringify({ challenge_token: challengeToken, code: code.trim() }),
      });
      if (resp.access_token && resp.user) {
        sessionStorage.removeItem("pg_2fa_challenge");
        setSession(resp.access_token, resp.user);
        router.push("/scan");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Invalid verification code.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="text-center">
        <h1 className="font-display text-2xl font-bold tracking-tight">Two-Factor Check</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Enter your 6-digit authenticator code or an 8-character backup code.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-xs text-danger"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="totp-code" className="text-xs font-medium">
            Authenticator or backup code
          </label>
          <Input
            id="totp-code"
            type="text"
            inputMode="text"
            autoComplete="one-time-code"
            placeholder="123456 or ABCD-1234"
            className="text-center font-mono text-base tracking-widest"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
          />
        </div>
        <Button type="submit" className="w-full" disabled={loading || code.trim().length < 6}>
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Verifying...
            </>
          ) : (
            <>
              <Shield className="h-4 w-4" aria-hidden="true" />
              Verify &amp; Sign in
            </>
          )}
        </Button>
      </form>

      <p className="text-center text-xs text-muted-foreground">
        <Link href="/login" className="text-primary hover:underline">
          Use a different account
        </Link>
      </p>
    </div>
  );
}
