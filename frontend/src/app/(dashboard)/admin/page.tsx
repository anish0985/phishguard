"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";

import { GlassCard } from "@/components/cyber-glass/GlassCard";
import { VerdictBadge } from "@/components/cyber-glass/VerdictBadge";
import { useAuth } from "@/components/providers/app-providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, apiFetch } from "@/lib/api-client";
import { formatRelativeDate } from "@/lib/utils";
import type {
  AdminFlaggedResponse,
  AdminModelStatsResponse,
  AdminUsersResponse,
} from "@/types/api";

export default function AdminPage() {
  const { user, isLoading: authLoading } = useAuth();
  const [usersData, setUsersData] = useState<AdminUsersResponse | null>(null);
  const [flaggedData, setFlaggedData] = useState<AdminFlaggedResponse | null>(null);
  const [modelStats, setModelStats] = useState<AdminModelStatsResponse | null>(null);
  const [userSearch, setUserSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retraining, setRetraining] = useState(false);
  const [retrainMsg, setRetrainMsg] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    if (!user || user.role !== "admin") {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const qParam = userSearch.trim() ? `&q=${encodeURIComponent(userSearch.trim())}` : "";
      const [u, f, m] = await Promise.all([
        apiFetch<AdminUsersResponse>(`/admin/users?page=1&page_size=25${qParam}`),
        apiFetch<AdminFlaggedResponse>("/admin/flagged"),
        apiFetch<AdminModelStatsResponse>("/admin/model-stats"),
      ]);
      setUsersData(u);
      setFlaggedData(f);
      setModelStats(m);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to load admin telemetry.");
    } finally {
      setLoading(false);
    }
  }, [user, userSearch]);

  useEffect(() => {
    if (!authLoading) {
      void loadAdminData();
    }
  }, [authLoading, loadAdminData]);

  const handleReviewFeedback = async (id: string, status: "approved" | "rejected") => {
    try {
      await apiFetch(`/admin/feedback/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ review_status: status }),
      });
      await loadAdminData();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to update feedback status.");
    }
  };

  const handleRetrain = async () => {
    setRetraining(true);
    setRetrainMsg(null);
    try {
      const res = await apiFetch<{ message: string }>("/admin/retrain", { method: "POST" });
      setRetrainMsg(res.message);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Retrain failed.");
    } finally {
      setRetraining(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-60" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!user || user.role !== "admin") {
    return (
      <GlassCard className="mx-auto max-w-lg p-8 text-center" tilt={false}>
        <ShieldAlert className="mx-auto h-10 w-10 text-danger" aria-hidden="true" />
        <h1 className="mt-3 font-display text-2xl font-bold">Administrator Access Required</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          You must be signed in with an administrator role to view model stats, flagged scans,
          and user records.
        </p>
        <Button asChild className="mt-5">
          <Link href="/scan">Return to Scanner</Link>
        </Button>
      </GlassCard>
    );
  }

  const baselineMetrics = modelStats?.metrics?.models?.baseline_tfidf_logreg;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            Admin Console
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage users, review flagged feedback, inspect evaluation metrics, and trigger retraining.
          </p>
        </div>

        <Button onClick={handleRetrain} disabled={retraining}>
          {retraining ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Retraining...
            </>
          ) : (
            <>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retrain Baseline Model
            </>
          )}
        </Button>
      </div>

      {retrainMsg && (
        <div className="rounded-2xl border border-success/40 bg-success/10 px-4 py-3 text-sm text-success">
          {retrainMsg}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-2xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      {/* Model Stats */}
      {modelStats && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <GlassCard className="p-5">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Active Model</p>
            <p className="mt-2 font-mono text-lg font-bold text-primary">
              {modelStats.active_model}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {modelStats.total_scans} total platform scans
            </p>
          </GlassCard>
          <GlassCard className="p-5">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Pending Queue</p>
            <p className="mt-2 font-mono text-2xl font-bold text-warning">
              {modelStats.pending_feedback}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              of {modelStats.total_feedback} feedback submissions
            </p>
          </GlassCard>
          <GlassCard className="p-5">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">
              Eval Precision / Recall
            </p>
            <p className="mt-2 font-mono text-2xl font-bold">
              {baselineMetrics
                ? `${(baselineMetrics.precision * 100).toFixed(1)}% / ${(baselineMetrics.recall * 100).toFixed(1)}%`
                : "N/A"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              F1: {baselineMetrics ? (baselineMetrics.f1 * 100).toFixed(1) + "%" : "—"}
            </p>
          </GlassCard>
          <GlassCard className="p-5">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">
              Confusion Matrix (TN/FP/FN/TP)
            </p>
            <p className="mt-2 font-mono text-lg font-bold">
              {baselineMetrics
                ? `${baselineMetrics.confusion_matrix.tn} / ${baselineMetrics.confusion_matrix.fp} / ${baselineMetrics.confusion_matrix.fn} / ${baselineMetrics.confusion_matrix.tp}`
                : "N/A"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {baselineMetrics ? `${baselineMetrics.samples} test samples` : "Run evaluate.py"}
            </p>
          </GlassCard>
        </div>
      )}

      {/* Pending Feedback & Flagged Scans */}
      <div className="grid gap-6 lg:grid-cols-2">
        <GlassCard className="p-6" tilt={false}>
          <h2 className="font-display text-lg font-semibold">Pending Feedback Queue</h2>
          {!flaggedData || flaggedData.pending_feedback.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">No pending user feedback items.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {flaggedData.pending_feedback.map((fb) => (
                <li
                  key={fb.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/50 p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      Suggested:{" "}
                      <span className="uppercase text-primary">{fb.user_verdict}</span>
                    </p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      Scan {fb.scan_id.slice(0, 8)}... &middot; {formatRelativeDate(fb.created_at)}
                    </p>
                    {fb.comment && <p className="mt-1 text-foreground">{fb.comment}</p>}
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleReviewFeedback(fb.id, "approved")}
                    >
                      <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleReviewFeedback(fb.id, "rejected")}
                    >
                      <X className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                      Reject
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>

        <GlassCard className="p-6" tilt={false}>
          <h2 className="font-display text-lg font-semibold">Flagged Scans</h2>
          {!flaggedData || flaggedData.flagged_scans.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">No flagged scans awaiting review.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {flaggedData.flagged_scans.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/50 p-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <VerdictBadge verdict={s.verdict} />
                      <span className="font-mono font-semibold">{Math.round(s.score)}%</span>
                    </div>
                    <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
                      {s.content_preview ?? `sha256:${s.input_hash.slice(0, 18)}`}
                    </p>
                  </div>
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/reports?id=${s.id}`}>Inspect</Link>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>
      </div>

      {/* User Directory */}
      <GlassCard className="space-y-4 p-6" tilt={false}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
            <Users className="h-4 w-4 text-primary" aria-hidden="true" />
            Registered Users ({usersData?.total ?? 0})
          </h2>
          <Input
            type="search"
            placeholder="Filter by email or name..."
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            className="w-full sm:w-64"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border/60 uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="py-2.5 pr-4">Name</th>
                <th className="py-2.5 pr-4">Email</th>
                <th className="py-2.5 pr-4">Role</th>
                <th className="py-2.5 pr-4">Verified</th>
                <th className="py-2.5 pr-4">2FA</th>
                <th className="py-2.5">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {(usersData?.items ?? []).map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-4 font-medium">{u.name}</td>
                  <td className="py-2.5 pr-4 font-mono">{u.email}</td>
                  <td className="py-2.5 pr-4 uppercase">{u.role}</td>
                  <td className="py-2.5 pr-4">{u.is_verified ? "Yes" : "No"}</td>
                  <td className="py-2.5 pr-4">{u.totp_enabled ? "Enabled" : "Off"}</td>
                  <td className="py-2.5 text-muted-foreground">{formatRelativeDate(u.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}
