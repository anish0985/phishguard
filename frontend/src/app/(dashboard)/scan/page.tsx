"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Check,
  Copy,
  FileText,
  Flag,
  ImagePlus,
  Link2,
  Loader2,
  Share2,
  ShieldCheck,
  ThumbsUp,
  UploadCloud,
} from "lucide-react";

import { GlassCard } from "@/components/cyber-glass/GlassCard";
import { VerdictBadge } from "@/components/cyber-glass/VerdictBadge";
import { useAuth, useEffects } from "@/components/providers/app-providers";
import { HighlightedMessage } from "@/components/scanner/HighlightedMessage";
import { RiskGauge } from "@/components/scanner/RiskGauge";
import type { ShieldVisualState } from "@/components/three/CyberShield2DFallback";
import { LazyScannerShieldScene } from "@/components/three/LazyShieldScenes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { ScanResult } from "@/types/api";

type TabMode = "text" | "url" | "image";

export default function ScannerPage() {
  const { user } = useAuth();
  const { reduceEffects, prefersReducedMotion } = useEffects();
  const skipMotion = reduceEffects || prefersReducedMotion;

  const [tab, setTab] = useState<TabMode>("text");
  const [textInput, setTextInput] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [analyzedSourceText, setAnalyzedSourceText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guestRemaining, setGuestRemaining] = useState<number | null>(null);
  const [feedbackSent, setFeedbackSent] = useState<"safe" | "phishing" | null>(null);
  const [copied, setCopied] = useState(false);

  const shieldState: ShieldVisualState = scanning
    ? "scanning"
    : result
      ? result.verdict
      : "idle";

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    setFeedbackSent(null);
    setScanning(true);

    try {
      let res: ScanResult;
      if (tab === "text") {
        res = await apiFetch<ScanResult>("/scan/text", {
          method: "POST",
          includeGuestId: true,
          body: JSON.stringify({ text: textInput }),
        });
        setAnalyzedSourceText(textInput);
      } else if (tab === "url") {
        res = await apiFetch<ScanResult>("/scan/url", {
          method: "POST",
          includeGuestId: true,
          body: JSON.stringify({ url: urlInput.trim() }),
        });
        setAnalyzedSourceText(urlInput.trim());
      } else {
        if (!selectedFile) {
          throw new ApiError(400, "Please choose or drop a screenshot image first.");
        }
        const formData = new FormData();
        formData.append("file", selectedFile);
        res = await apiFetch<ScanResult>("/scan/image", {
          method: "POST",
          includeGuestId: true,
          body: formData,
        });
        setAnalyzedSourceText(res.extracted_text ?? "");
      }

      setResult(res);
      if (typeof res.guest_scans_remaining === "number") {
        setGuestRemaining(res.guest_scans_remaining);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail
          : "Scan failed. Ensure the backend service is running and try again.",
      );
    } finally {
      setScanning(false);
    }
  };

  const handleFeedback = async (verdict: "safe" | "phishing") => {
    if (!result) return;
    try {
      await apiFetch(`/scans/${result.id}/feedback`, {
        method: "POST",
        includeGuestId: true,
        body: JSON.stringify({ user_verdict: verdict }),
      });
      setFeedbackSent(verdict);
    } catch {
      setError("Could not submit feedback right now.");
    }
  };

  const handleCopyReport = async () => {
    if (!result) return;
    const summary = [
      `PhishGuard Verdict: ${result.verdict.toUpperCase()} (${Math.round(result.score)}% risk, ${(result.confidence * 100).toFixed(0)}% confidence)`,
      `Recommended Action: ${result.recommended_action}`,
      `Reasons:\n${result.reasons.map((r) => `- ${r}`).join("\n")}`,
      result.signals.disclaimer,
    ].join("\n\n");
    await navigator.clipboard.writeText(summary);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareReport = async () => {
    if (!result) return;
    const shareUrl = `${window.location.origin}/reports?id=${result.id}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `PhishGuard Scan: ${result.verdict.toUpperCase()}`,
          text: `Risk score ${Math.round(result.score)}% — ${result.recommended_action}`,
          url: shareUrl,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const canSubmit =
    !scanning &&
    ((tab === "text" && textInput.trim().length >= 3) ||
      (tab === "url" && urlInput.trim().length >= 4) ||
      (tab === "image" && selectedFile !== null));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            Phishing Scanner
          </h1>
          <p className="text-sm text-muted-foreground">
            Inspect messages, URLs, or screenshots with our 3-layer hybrid detection engine.
          </p>
        </div>

        {!user && (
          <div className="rounded-full border border-primary/30 bg-primary/10 px-3.5 py-1.5 text-xs font-medium text-primary">
            {guestRemaining !== null
              ? `${guestRemaining} free guest scan(s) remaining`
              : "Guest mode: 3 free scans"}
          </div>
        )}
      </div>

      {user && !user.is_verified && (
        <div className="rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs text-warning">
          Your email is not verified yet. Please check your inbox or{" "}
          <Link href="/verify-email" className="font-semibold underline">
            resend your verification link
          </Link>{" "}
          before running authenticated scans.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Input Card with Scanning Beam */}
        <GlassCard className="relative p-6 lg:col-span-7" tilt={false}>
          {scanning && !skipMotion && (
            <motion.div
              aria-hidden="true"
              initial={{ top: "0%" }}
              animate={{ top: ["0%", "96%", "0%"] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
              className="pointer-events-none absolute left-0 right-0 z-20 h-1 bg-gradient-to-r from-transparent via-primary to-transparent shadow-glow"
            />
          )}

          {/* Mode Tabs */}
          <div role="tablist" aria-label="Scan input type" className="mb-5 grid grid-cols-3 gap-2 rounded-2xl border border-border/70 bg-background/50 p-1.5">
            {[
              { id: "text" as const, label: "Text / Email", Icon: FileText },
              { id: "url" as const, label: "URL", Icon: Link2 },
              { id: "image" as const, label: "Screenshot", Icon: ImagePlus },
            ].map(({ id, label, Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => {
                    setTab(id);
                    setError(null);
                  }}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold transition-all sm:text-sm",
                    active
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleAnalyze} className="space-y-4">
            {tab === "text" && (
              <div className="space-y-2">
                <label htmlFor="scan-text-area" className="text-xs font-medium text-muted-foreground">
                  Paste SMS, Email, or WhatsApp message
                </label>
                <textarea
                  id="scan-text-area"
                  rows={8}
                  placeholder="Paste suspicious text here... e.g. 'URGENT: Your PayPal account has been suspended. Verify at http://paypa1-login.tk'"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  className="w-full rounded-2xl border border-input bg-background/70 p-4 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            )}

            {tab === "url" && (
              <div className="space-y-2">
                <label htmlFor="scan-url-input" className="text-xs font-medium text-muted-foreground">
                  Suspicious link or domain (inspected safely server-side)
                </label>
                <Input
                  id="scan-url-input"
                  type="url"
                  placeholder="https://paypa1-verify.tk/login"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  className="font-mono text-sm"
                />
                <p className="text-[11px] text-muted-foreground">
                  We never open this link in your browser. Inspection runs inside a timeout-limited server sandbox.
                </p>
              </div>
            )}

            {tab === "image" && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) setSelectedFile(dropped);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  "flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-10 text-center transition-colors",
                  dragActive
                    ? "border-primary bg-primary/10"
                    : "border-border hover:border-primary/60 hover:bg-accent/20",
                )}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                />
                <UploadCloud className="h-9 w-9 text-primary" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium">
                  {selectedFile ? selectedFile.name : "Drag & drop screenshot or click to browse"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  PNG, JPEG, or WEBP up to 8 MB &middot; Processed with Tesseract OCR
                </p>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-xs text-danger"
              >
                {error}{" "}
                {!user && error.toLowerCase().includes("limit") && (
                  <Link href="/signup" className="ml-1 font-semibold underline">
                    Sign up free
                  </Link>
                )}
              </div>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={!canSubmit}>
              {scanning ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Scanning signals...
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Analyze
                </>
              )}
            </Button>
          </form>
        </GlassCard>

        {/* Right: 3D Shield & Animated Score Gauge */}
        <GlassCard className="flex flex-col items-center justify-between p-6 lg:col-span-5" tilt={false}>
          <div className="w-full text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Live Threat Visualizer
            </p>
          </div>

          <LazyScannerShieldScene
            state={shieldState}
            score={result?.score ?? 0}
            className="h-52 w-full"
          />

          {scanning ? (
            <div className="w-full space-y-2 text-center">
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full w-2/3 animate-pulse rounded-full bg-primary" />
              </div>
              <p className="text-xs text-muted-foreground">
                Running rule heuristics, ML classifier, and plain-language explainer...
              </p>
            </div>
          ) : result ? (
            <div className="flex w-full items-center justify-around border-t border-border/60 pt-4">
              <div className="space-y-2 text-center">
                <VerdictBadge verdict={result.verdict} />
                <p className="font-mono text-[11px] text-muted-foreground">
                  {result.processing_ms} ms &middot; {result.signals.ml_model}
                </p>
              </div>
              <RiskGauge
                score={result.score}
                verdict={result.verdict}
                confidence={result.confidence}
              />
            </div>
          ) : (
            <p className="text-center text-xs text-muted-foreground">
              Submit a message, URL, or screenshot to reveal the 3D verdict and risk gauge.
            </p>
          )}
        </GlassCard>
      </div>

      {/* Verdict Breakdown Card */}
      {result && (
        <GlassCard className="space-y-6 p-6 sm:p-8" tilt={false}>
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-4">
            <div className="flex items-center gap-3">
              <VerdictBadge verdict={result.verdict} />
              <h2 className="font-display text-lg font-bold">
                Analysis Complete &mdash; {Math.round(result.score)}% Risk Score
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleCopyReport}>
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy report
                  </>
                )}
              </Button>
              <Button variant="outline" size="sm" onClick={handleShareReport}>
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                Share report
              </Button>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Why this verdict was returned
                </h3>
                <ul className="mt-3 space-y-2.5 text-sm">
                  {result.reasons.map((reason, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-primary/30 bg-primary/10 p-4 text-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                  Recommended Action
                </p>
                <p className="mt-1 font-medium text-foreground">{result.recommended_action}</p>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Highlighted Risky Words &amp; Links
              </h3>
              <HighlightedMessage
                text={analyzedSourceText}
                highlights={result.signals.highlights ?? []}
              />
            </div>
          </div>

          {/* Feedback & Disclaimer */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border/60 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Was this verdict accurate?</span>
              <Button
                variant={feedbackSent === "phishing" ? "destructive" : "outline"}
                size="sm"
                onClick={() => handleFeedback("phishing")}
                disabled={feedbackSent !== null}
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                Report as phishing
              </Button>
              <Button
                variant={feedbackSent === "safe" ? "default" : "outline"}
                size="sm"
                onClick={() => handleFeedback("safe")}
                disabled={feedbackSent !== null}
              >
                <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                Mark as safe
              </Button>
              {feedbackSent && (
                <span className="text-xs font-medium text-success">
                  Thank you — feedback recorded for review.
                </span>
              )}
            </div>

            <p className="max-w-xl text-[11px] text-muted-foreground">
              {result.signals.disclaimer}
            </p>
          </div>
        </GlassCard>
      )}
    </div>
  );
}
