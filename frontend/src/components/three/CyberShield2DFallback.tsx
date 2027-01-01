import React from "react";

import { cn } from "@/lib/utils";

export type ShieldVisualState =
  | "idle"
  | "scanning"
  | "safe"
  | "suspicious"
  | "phishing";

interface CyberShield2DFallbackProps {
  state?: ShieldVisualState;
  score?: number;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const STATE_STROKE: Record<ShieldVisualState, string> = {
  idle: "hsl(var(--primary))",
  scanning: "hsl(var(--primary))",
  safe: "hsl(var(--success))",
  suspicious: "hsl(var(--warning))",
  phishing: "hsl(var(--danger))",
};

export function CyberShield2DFallback({
  state = "idle",
  score,
  size = "lg",
  className,
}: CyberShield2DFallbackProps) {
  const stroke = STATE_STROKE[state];
  const dims =
    size === "sm"
      ? "h-20 w-20"
      : size === "md"
        ? "h-44 w-44"
        : "h-64 w-64 sm:h-80 sm:w-80";

  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative flex items-center justify-center select-none",
        dims,
        className,
      )}
    >
      <div
        className="absolute inset-4 rounded-full opacity-25 blur-2xl transition-colors duration-300"
        style={{ backgroundColor: stroke }}
      />
      <svg
        viewBox="0 0 200 220"
        fill="none"
        className="relative h-full w-full drop-shadow-xl"
      >
        <defs>
          <linearGradient id={`pg-grad-${size}-${state}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.34" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0.06" />
          </linearGradient>
        </defs>
        <path
          d="M100 14L172 44V102C172 150 140 186 100 206C60 186 28 150 28 102V44L100 14Z"
          fill={`url(#pg-grad-${size}-${state})`}
          stroke={stroke}
          strokeWidth="3"
        />
        <path
          d="M100 30L156 54V102C156 141 130 171 100 188C70 171 44 141 44 102V54L100 30Z"
          stroke={stroke}
          strokeOpacity="0.45"
          strokeWidth="1.5"
          strokeDasharray="6 4"
        />
        {state === "phishing" ? (
          <path
            d="M100 42L88 86L114 106L90 146L106 178"
            stroke={stroke}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          <circle
            cx="100"
            cy="104"
            r="26"
            stroke={stroke}
            strokeOpacity="0.65"
            strokeWidth="2.5"
          />
        )}
        {typeof score === "number" && (
          <text
            x="100"
            y="112"
            textAnchor="middle"
            fill="currentColor"
            className="font-mono text-[22px] font-bold"
          >
            {Math.round(score)}%
          </text>
        )}
      </svg>
    </div>
  );
}
