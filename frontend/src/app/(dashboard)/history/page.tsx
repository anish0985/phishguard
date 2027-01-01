"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";

import { GlassCard } from "@/components/cyber-glass/GlassCard";
import { VerdictBadge } from "@/components/cyber-glass/VerdictBadge";
import { StatCards } from "@/components/dashboard/StatCards";
import { useAuth } from "@/components/providers/app-providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, apiFetch } from "@/lib/api-client";
import { formatRelativeDate } from "@/lib/utils";
import type { ScanInputType, ScanListResponse, ScanResult, Verdict } from "@/types/api";

const TYPE_ICONS: Record<ScanInputType, React.ElementType> = {
  text: FileText,
  url: Link2,
  image: ImageIcon,
};

function escapeCsvCell(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

function HistoryInner() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") ?? "";
  const { user, isLoading: authLoading } = useAuth();

  const [query, setQuery] = useState(initialQuery);
  const [verdictFilter, setVerdictFilter] = useState<Verdict | "">("");
  const [typeFilter, setTypeFilter] = useState<ScanInputType | "">("");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [data, setData] = useState<ScanListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        page_size: String(pageSize),
      });
      if (query.trim()) params.set("q", query.trim());
      if (verdictFilter) params.set("verdict", verdictFilter);
      if (typeFilter) params.set("input_type", typeFilter);

      const res = await apiFetch<ScanListResponse>(`/scans?${params.toString()}`);
      setData(res);
      setSelectedIds(new Set());
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to load scan history.");
    } finally {
      setLoading(false);
    }
  }, [user, page, query, verdictFilter, typeFilter]);

  useEffect(() => {
    if (!authLoading) {
      void loadHistory();
    }
  }, [authLoading, loadHistory]);

  const toggleSelectAll = () => {
    if (!data) return;
    if (selectedIds.size === data.items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(data.items.map((item) => item.id)));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    setDeleting(true);
    try {
      await apiFetch("/scans/bulk-delete", {
        method: "POST",
        body: JSON.stringify({ scan_ids: Array.from(selectedIds) }),
      });
      await loadHistory();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Bulk delete failed.");
    } finally {
      setDeleting(false);
    }
  };

  const handleSingleDelete = async (id: string) => {
    try {
      await apiFetch(`/scans/${id}`, { method: "DELETE" });
      await loadHistory();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Could not delete scan.");
    }
  };

  const handleExportCsv = () => {
    if (!data || data.items.length === 0) return;
    const headers = [
      "ID",
      "Created At",
      "Input Type",
      "Verdict",
      "Score (%)",
      "Confidence",
      "Preview / Hash",
      "Recommended Action",
    ];
    const rows = data.items.map((s: ScanResult) => [
      s.id,
      s.created_at,
      s.input_type,
      s.verdict,
      String(s.score),
      String(s.confidence),
      s.content_preview ?? `sha256:${s.input_hash.slice(0, 16)}`,
      s.recommended_action,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => escapeCsvCell(cell)).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `phishguard-history-page-${page}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (authLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (!user) {
    return (
      <GlassCard className="mx-auto max-w-lg p-8 text-center" tilt={false}>
        <h1 className="font-display text-2xl font-bold">Sign in to view scan history</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Guest scans are ephemeral for privacy. Create a free account to track your scan history,
          analytics, and CSV exports.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Button asChild>
            <Link href="/login">Sign in</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/signup">Create account</Link>
          </Button>
        </div>
      </GlassCard>
    );
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / pageSize)) : 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            Scan History
          </h1>
          <p className="text-sm text-muted-foreground">
            Filter past inspections, export CSV reports, or delete records at any time.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={!data || data.items.length === 0}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV
          </Button>
          {selectedIds.size > 0 && (
            <Button
              variant="destructive"
              size="sm"
              onClick={handleBulkDelete}
              disabled={deleting}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete ({selectedIds.size})
            </Button>
          )}
        </div>
      </div>

      {data && <StatCards stats={data.stats} />}

      {/* Search & Filters */}
      <GlassCard className="p-4" tilt={false}>
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              placeholder="Search saved previews or actions..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>

          <select
            aria-label="Filter by verdict"
            value={verdictFilter}
            onChange={(e) => {
              setVerdictFilter(e.target.value as Verdict | "");
              setPage(1);
            }}
            className="h-11 rounded-xl border border-input bg-background/70 px-3 text-sm text-foreground"
          >
            <option value="">All verdicts</option>
            <option value="safe">Safe</option>
            <option value="suspicious">Suspicious</option>
            <option value="phishing">Phishing</option>
          </select>

          <select
            aria-label="Filter by input type"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as ScanInputType | "");
              setPage(1);
            }}
            className="h-11 rounded-xl border border-input bg-background/70 px-3 text-sm text-foreground"
          >
            <option value="">All input types</option>
            <option value="text">Text / Email</option>
            <option value="url">URL</option>
            <option value="image">Screenshot OCR</option>
          </select>
        </div>
      </GlassCard>

      {/* Error State */}
      {error && (
        <GlassCard className="flex items-center justify-between gap-4 border-danger/40 p-5" tilt={false}>
          <p className="text-sm text-danger">{error}</p>
          <Button size="sm" variant="outline" onClick={loadHistory}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </Button>
        </GlassCard>
      )}

      {/* Loading Skeleton */}
      {loading ? (
        <GlassCard className="space-y-3 p-6" tilt={false}>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </GlassCard>
      ) : !data || data.items.length === 0 ? (
        <GlassCard className="p-10 text-center" tilt={false}>
          <h2 className="font-display text-lg font-semibold">No scans match your filters</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Run a new scan or clear your search filters to view recorded activity.
          </p>
          <Button asChild className="mt-4">
            <Link href="/scan">Scan a message</Link>
          </Button>
        </GlassCard>
      ) : (
        <GlassCard className="overflow-hidden" tilt={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border/60 bg-background/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="w-10 px-4 py-3.5">
                    <input
                      type="checkbox"
                      aria-label="Select all scans on page"
                      checked={selectedIds.size === data.items.length && data.items.length > 0}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 rounded border-border"
                    />
                  </th>
                  <th className="px-4 py-3.5">Type</th>
                  <th className="px-4 py-3.5">Verdict</th>
                  <th className="px-4 py-3.5">Score</th>
                  <th className="px-4 py-3.5">Preview / Hash</th>
                  <th className="px-4 py-3.5">Date</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {data.items.map((item) => {
                  const TypeIcon = TYPE_ICONS[item.input_type];
                  return (
                    <tr key={item.id} className="transition-colors hover:bg-accent/25">
                      <td className="px-4 py-3.5">
                        <input
                          type="checkbox"
                          aria-label={`Select scan ${item.id}`}
                          checked={selectedIds.has(item.id)}
                          onChange={() => toggleOne(item.id)}
                          className="h-4 w-4 rounded border-border"
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium capitalize">
                          <TypeIcon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          {item.input_type}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <VerdictBadge verdict={item.verdict} />
                      </td>
                      <td className="px-4 py-3.5 font-mono font-semibold">
                        {Math.round(item.score)}%
                      </td>
                      <td className="max-w-xs truncate px-4 py-3.5 font-mono text-xs text-muted-foreground">
                        {item.content_preview ?? `sha256:${item.input_hash.slice(0, 18)}...`}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-muted-foreground">
                        {formatRelativeDate(item.created_at)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button asChild variant="ghost" size="sm">
                            <Link href={`/reports?id=${item.id}`} aria-label="View full report">
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleSingleDelete(item.id)}
                            aria-label="Delete scan"
                            className="text-danger hover:bg-danger/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-border/60 px-4 py-3 text-xs text-muted-foreground">
            <span>
              Page {page} of {totalPages} ({data.total} total)
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
              >
                Next
              </Button>
            </div>
          </div>
        </GlassCard>
      )}
    </div>
  );
}

export default function HistoryPage() {
  return (
    <Suspense fallback={<Skeleton className="h-80 w-full" />}>
      <HistoryInner />
    </Suspense>
  );
}
