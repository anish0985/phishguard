"use client";

import React, { useRef, useState } from "react";

import { useEffects } from "@/components/providers/app-providers";
import { cn } from "@/lib/utils";

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  tilt?: boolean;
  children: React.ReactNode;
}

export function GlassCard({
  tilt = true,
  className,
  children,
  ...props
}: GlassCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const { reduceEffects, prefersReducedMotion } = useEffects();
  const [transform, setTransform] = useState("");
  const [glare, setGlare] = useState({ x: 50, y: 50, opacity: 0 });

  const tiltEnabled = tilt && !reduceEffects && !prefersReducedMotion;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!tiltEnabled || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    // Clamp tilt to max 6 degrees per Cyber-Glass specification
    const rotateY = (px - 0.5) * 12; // -6 to +6 deg
    const rotateX = (0.5 - py) * 12; // -6 to +6 deg
    setTransform(
      `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`,
    );
    setGlare({ x: px * 100, y: py * 100, opacity: 1 });
  };

  const handleMouseLeave = () => {
    if (!tiltEnabled) return;
    setTransform("");
    setGlare((prev) => ({ ...prev, opacity: 0 }));
  };

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        transform: transform || undefined,
        transition: transform
          ? "transform 80ms ease-out"
          : "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)",
      }}
      className={cn(
        "cyber-glass-panel relative overflow-hidden rounded-[20px]",
        className,
      )}
      {...props}
    >
      {tiltEnabled && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-200"
          style={{
            opacity: glare.opacity,
            background: `radial-gradient(420px circle at ${glare.x}% ${glare.y}%, hsl(var(--glass-highlight) / 0.14), transparent 55%)`,
          }}
        />
      )}
      <div className="relative z-10">{children}</div>
    </div>
  );
}
