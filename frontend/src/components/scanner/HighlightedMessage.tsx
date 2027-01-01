"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";

import { useEffects } from "@/components/providers/app-providers";
import { cn } from "@/lib/utils";
import type { ScanHighlight } from "@/types/api";

const SEVERITY_CLASSES: Record<ScanHighlight["severity"], string> = {
  high: "border-danger/60 bg-danger/20 text-foreground",
  medium: "border-warning/60 bg-warning/20 text-foreground",
  low: "border-primary/50 bg-primary/15 text-foreground",
};

export function HighlightedMessage({
  text,
  highlights,
}: {
  text: string;
  highlights: ScanHighlight[];
}) {
  const { reduceEffects, prefersReducedMotion } = useEffects();
  const skip = reduceEffects || prefersReducedMotion;

  const sorted = [...highlights]
    .filter((h) => h.start >= 0 && h.end <= text.length && h.start < h.end)
    .sort((a, b) => a.start - b.start);

  const [revealedCount, setRevealedCount] = useState(skip ? sorted.length : 0);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  useEffect(() => {
    if (skip) {
      setRevealedCount(sorted.length);
      return;
    }
    setRevealedCount(0);
    if (sorted.length === 0) return;

    const timer = window.setInterval(() => {
      setRevealedCount((prev) => {
        if (prev >= sorted.length) {
          window.clearInterval(timer);
          return prev;
        }
        return prev + 1;
      });
    }, 180);

    return () => window.clearInterval(timer);
  }, [text, sorted.length, skip]);

  if (!text) return null;

  const segments: Array<{ content: string; highlight?: ScanHighlight; idx?: number }> = [];
  let cursor = 0;
  sorted.forEach((hl, idx) => {
    if (hl.start > cursor) {
      segments.push({ content: text.slice(cursor, hl.start) });
    }
    if (hl.start >= cursor) {
      segments.push({ content: text.slice(hl.start, hl.end), highlight: hl, idx });
      cursor = hl.end;
    }
  });
  if (cursor < text.length) {
    segments.push({ content: text.slice(cursor) });
  }

  const activeHighlight = activeIdx !== null ? sorted[activeIdx] : null;

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-border/70 bg-background/60 p-4 font-mono text-xs leading-relaxed text-foreground whitespace-pre-wrap break-words">
        {segments.map((seg, i) => {
          if (!seg.highlight || typeof seg.idx !== "number") {
            return <React.Fragment key={i}>{seg.content}</React.Fragment>;
          }
          const isVisible = seg.idx < revealedCount;
          return (
            <button
              key={i}
              type="button"
              onMouseEnter={() => setActiveIdx(seg.idx ?? null)}
              onFocus={() => setActiveIdx(seg.idx ?? null)}
              onClick={() =>
                setActiveIdx((prev) => (prev === seg.idx ? null : (seg.idx ?? null)))
              }
              title={seg.highlight.reason}
              className={cn(
                "mx-0.5 inline rounded-md border px-1.5 py-0.5 text-left font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isVisible
                  ? SEVERITY_CLASSES[seg.highlight.severity]
                  : "border-transparent bg-transparent",
              )}
            >
              {seg.content}
            </button>
          );
        })}
      </div>

      {sorted.length > 0 && (
        <div
          aria-live="polite"
          className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-card/60 px-3.5 py-2.5 text-xs"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          {activeHighlight ? (
            <div>
              <span className="font-semibold capitalize text-foreground">
                [{activeHighlight.severity} risk &middot; {activeHighlight.category.replace(/_/g, " ")}]:
              </span>{" "}
              <span className="text-muted-foreground">{activeHighlight.reason}</span>
            </div>
          ) : (
            <p className="text-muted-foreground">
              Hover or select any highlighted word or link above to inspect why it was flagged.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
