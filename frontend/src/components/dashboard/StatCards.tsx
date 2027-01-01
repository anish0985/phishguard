"use client";

import React, { useEffect, useState } from "react";

import { GlassCard } from "@/components/cyber-glass/GlassCard";
import { useEffects } from "@/components/providers/app-providers";
import type { DashboardStats } from "@/types/api";

function useCountUp(target: number, durationMs = 650, disabled = false): number {
  const [value, setValue] = useState(disabled ? target : 0);

  useEffect(() => {
    if (disabled) {
      setValue(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(target * eased);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs, disabled]);

  return value;
}

export function StatCards({ stats }: { stats: DashboardStats }) {
  const { reduceEffects, prefersReducedMotion } = useEffects();
  const skip = reduceEffects || prefersReducedMotion;

  const scansToday = Math.round(useCountUp(stats.scans_today, 600, skip));
  const threatsBlocked = Math.round(useCountUp(stats.threats_blocked, 700, skip));
  const accuracy = useCountUp(stats.accuracy_feedback_rate ?? 0, 750, skip);

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <GlassCard className="p-5">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Scans Today
        </p>
        <p className="mt-2 font-mono text-3xl font-bold text-foreground">{scansToday}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {stats.total_scans} total recorded scans
        </p>
      </GlassCard>

      <GlassCard className="p-5">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Threats Flagged
        </p>
        <p className="mt-2 font-mono text-3xl font-bold text-danger">{threatsBlocked}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Suspicious or phishing verdicts
        </p>
      </GlassCard>

      <GlassCard className="p-5">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Accuracy Feedback
        </p>
        <p className="mt-2 font-mono text-3xl font-bold text-success">
          {stats.accuracy_feedback_rate !== null ? `${accuracy.toFixed(1)}%` : "N/A"}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Agreement across your reviewed scans
        </p>
      </GlassCard>
    </div>
  );
}
