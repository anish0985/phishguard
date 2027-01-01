"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Copy, Check, FileBarChart2, ShieldAlert } from "lucide-react";

import { GlassCard } from "@/components/cyber-glass/GlassCard";
import { VerdictBadge } from "@/components/cyber-glass/VerdictBadge";
import { useAuth } from "@/components/providers/app-providers";
import { RiskGauge } from "@/components/scanner/RiskGauge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, apiFetch } from "@/lib/api-client";
import { formatRelativeDate } from "@/lib/utils";
import type { ScanListResponse, ScanResult } from "@/types/api";

function ReportsInner() {
  const searchParams = useSearchParams();
  const scanId = searchParams.get("id");
  const { user, isLoading: authLoading } = useAuth();

  const [scan, setScan] = useState<ScanResult | null>(null);
  const [recentScans, setRecentScans] = useState<ScanResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }

    let active = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        if (scanId) {
          const item = await apiFetch<ScanResult>(`/scans/${scanId}`);
          if (active) setScan(item);
        } else {
          const list = await apiFetch<ScanListResponse>("/scans?page=1&page_size=6");
          if (active) {
            setRecentScans(list.items);
            setScan(list.items[0] ?? null);
          }
        }
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.detail : "Could not load scan report.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [authLoading, user, scanId]);

  if (authLoading || loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (!user) {
    return (
      <GlassCard className="mx-auto max-w-lg p-8 text-center" tilt={false}>
        <h1 className="font-display text-2xl font-bold">Sign in to view forensic reports</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Detailed layer breakdowns and saved reports are available for signed-in accounts.
        </p>
        <Button asChild className="mt-5">
          <Link href="/login">Sign in</Link>
        </Button>
      </GlassCard>
    );
  }

  if (error) {
    return (
      <GlassCard className="p-8 text-center" tilt={false}>
        <ShieldAlert className="mx-auto h-9 w-9 text-danger" aria-hidden="true" />
        <p className="mt-3 text-sm text-danger">{error}</p>
        <Button asChild variant="outline" className="mt-4">
          <Link href="/history">Back to History</Link>
        </Button>
      </GlassCard>
    );
  }

  if (!scan) {
    return (
      <GlassCard className="p-10 text-center" tilt={false}>
        <FileBarChart2 className="mx-auto h-10 w-10 text-primary" aria-hidden="true" />
        <h1 className="mt-3 font-display text-xl font-bold">No reports available yet</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Run your first scan to inspect the full hybrid scoring breakdown here.
        </p>
        <Button asChild className="mt-4">
          <Link href="/scan">Open Scanner</Link>
        </Button>
      </GlassCard>
    );
  }

  const layers = [
    {
      label: "Rule Engine",
      weight: scan.signals.weights.rule_engine,
      score: scan.signals.layer_scores.rule_engine,
    },
    {
      label: `ML Classifier (${scan.signals.ml_model})`,
      weight: scan.signals.weights.ml_classifier,
      score: scan.signals.layer_scores.ml_classifier,
    },
    {
      label: `LLM Explainer (${scan.signals.llm_provider})`,
      weight: scan.signals.weights.llm_explainer,
      score: scan.signals.layer_scores.llm_explainer,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="sm">
            <Link href="/history">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              History
            </Link>
          </Button>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">Forensic Scan Report</h1>
            <p className="font-mono text-xs text-muted-foreground">
              ID: {scan.id} &middot; {formatRelativeDate(scan.created_at)}
            </p>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            await navigator.clipboard.writeText(JSON.stringify(scan, null, 2));
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
        >
          {copied ? (
            <>
              <Check className="h-4 w-4 text-success" aria-hidden="true" />
              Copied JSON
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" aria-hidden="true" />
              Copy JSON
            </>
          )}
        </Button>
      </div>

      {!scanId && recentScans.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {recentScans.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setScan(r)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                r.id === scan.id
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-card/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              {r.verdict.toUpperCase()} ({Math.round(r.score)}%) &middot; {formatRelativeDate(r.created_at)}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <GlassCard className="flex flex-col items-center justify-center gap-4 p-6 lg:col-span-4" tilt={false}>
          <VerdictBadge verdict={scan.verdict} />
          <RiskGauge score={scan.score} verdict={scan.verdict} confidence={scan.confidence} />
          <p className="text-center font-mono text-[11px] text-muted-foreground">
            SHA-256: {scan.input_hash.slice(0, 24)}...
          </p>
        </GlassCard>

        <GlassCard className="space-y-5 p-6 lg:col-span-8" tilt={false}>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Hybrid Ensemble Layer Breakdown
            </h2>
            <div className="mt-3 space-y-3">
              {layers.map((layer) => (
                <div key={layer.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">
                      {layer.label}{" "}
                      <span className="text-muted-foreground">
                        (weight {(layer.weight * 100).toFixed(0)}%)
                      </span>
                    </span>
                    <span className="font-mono font-semibold">
                      {layer.score !== null ? `${Math.round(layer.score)}%` : "Fallback"}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${Math.min(100, Math.max(0, layer.score ?? 0))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Plain-Language Reasons
            </h2>
            <ul className="mt-2 space-y-2 text-sm">
              {scan.reasons.map((r, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-border/60 bg-background/50 p-4 text-xs">
            <strong className="text-foreground">Recommended action:</strong>{" "}
            <span className="text-muted-foreground">{scan.recommended_action}</span>
          </div>

          {scan.signals.triggered_rules.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Triggered Rules
              </h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {scan.signals.triggered_rules.map((rule) => (
                  <span
                    key={rule}
                    className="rounded-full border border-border bg-secondary/70 px-2.5 py-0.5 font-mono text-[11px]"
                  >
                    {rule}
                  </span>
                ))}
              </div>
            </div>
          )}

          <p className="text-[11px] text-muted-foreground">{scan.signals.disclaimer}</p>
        </GlassCard>
      </div>
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-80 w-full" />}>
      <ReportsInner />
    </Suspense>
  );
}
