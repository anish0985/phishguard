"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Loader2, Sparkles } from "lucide-react";

import { GlassCard } from "@/components/cyber-glass/GlassCard";
import { VerdictBadge } from "@/components/cyber-glass/VerdictBadge";
import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api-client";
import type { ScanResult } from "@/types/api";

const DEMO_SAMPLES: Array<{ label: string; text: string }> = [
  {
    label: "PayPal SMS Phish",
    text: "URGENT: Your PayPal account has been suspended! Verify your password within 24 hours at http://paypa1-verify.tk/login",
  },
  {
    label: "Mismatched Anchor",
    text: 'Microsoft Security Alert: Unusual sign-in detected. Review at <a href="https://evil-stealer.xyz/auth">https://microsoft.com/security</a>',
  },
  {
    label: "Benign Message",
    text: "Hey team, standup is moved to 10:15 AM in Room 4B. Here is the doc: https://docs.python.org/3/",
  },
];

export function LandingInteractiveDemo() {
  const [text, setText] = useState(DEMO_SAMPLES[0].text);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runDemoScan = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ScanResult>("/scan/text", {
        method: "POST",
        includeGuestId: true,
        body: JSON.stringify({ text }),
      });
      setResult(res);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Unable to reach the detection API right now. Start the backend server or open the full scanner.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <GlassCard className="p-6 sm:p-8" tilt={false}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
        <div>
          <h3 className="font-display text-lg font-semibold">Live Interactive Demo</h3>
          <p className="text-sm text-muted-foreground">
            Pick a sample message or paste your own to inspect signals in real time.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {DEMO_SAMPLES.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => {
                setText(sample.text);
                setResult(null);
                setError(null);
              }}
              className="rounded-full border border-border bg-secondary/60 px-3 py-1 text-xs font-medium text-secondary-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <label htmlFor="landing-demo-input" className="block text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Message / URL Sample
          </label>
          <textarea
            id="landing-demo-input"
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-2xl border border-input bg-background/70 p-4 font-mono text-xs leading-relaxed text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={runDemoScan} disabled={loading || text.trim().length < 3}>
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Analyzing...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Analyze Sample
                </>
              )}
            </Button>
            <Button asChild variant="outline">
              <Link href="/scan">
                Open Full 3D Scanner
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
          {error && (
            <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-xs text-danger">
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-border/70 bg-background/50 p-5">
          {result ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <VerdictBadge verdict={result.verdict} />
                <span className="font-mono text-lg font-bold">
                  {Math.round(result.score)}% Risk
                </span>
              </div>
              <ul className="space-y-2 text-sm text-foreground/90">
                {result.reasons.map((reason, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    <span>{reason}</span>
                  </li>
                ))}
              </ul>
              <div className="rounded-xl border border-border/60 bg-card/60 px-3.5 py-2.5 text-xs text-muted-foreground">
                <strong className="text-foreground">Recommended:</strong> {result.recommended_action}
              </div>
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center py-8 text-center">
              <p className="text-sm font-medium text-foreground">
                Ready for instant inspection
              </p>
              <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                Click &ldquo;Analyze Sample&rdquo; to see the 3-layer verdict, plain-language reasons, and recommended action.
              </p>
            </div>
          )}
        </div>
      </div>
    </GlassCard>
  );
}
