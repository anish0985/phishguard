"use client";

import React, { useEffect, useState } from "react";

import { useEffects } from "@/components/providers/app-providers";
import type { Verdict } from "@/types/api";

const VERDICT_STROKE: Record<Verdict, string> = {
  safe: "hsl(var(--success))",
  suspicious: "hsl(var(--warning))",
  phishing: "hsl(var(--danger))",
};

export function RiskGauge({
  score,
  verdict,
  confidence,
}: {
  score: number;
  verdict: Verdict;
  confidence: number;
}) {
  const { reduceEffects, prefersReducedMotion } = useEffects();
  const skip = reduceEffects || prefersReducedMotion;
  const [displayScore, setDisplayScore] = useState(skip ? score : 0);

  useEffect(() => {
    if (skip) {
      setDisplayScore(score);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const duration = 850;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplayScore(score * eased);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [score, skip]);

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, displayScore));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center gap-2">
      <div className="relative h-28 w-28" role="img" aria-label={`Risk score ${Math.round(score)} percent`}>
        <svg viewBox="0 0 110 110" className="h-full w-full -rotate-90">
          <circle
            cx="55"
            cy="55"
            r={radius}
            fill="none"
            stroke="hsl(var(--muted))"
            strokeWidth="9"
          />
          <circle
            cx="55"
            cy="55"
            r={radius}
            fill="none"
            stroke={VERDICT_STROKE[verdict]}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-2xl font-bold text-foreground">
            {Math.round(displayScore)}%
          </span>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Risk
          </span>
        </div>
      </div>
      <p className="font-mono text-xs text-muted-foreground">
        Confidence: {(confidence * 100).toFixed(0)}%
      </p>
    </div>
  );
}
