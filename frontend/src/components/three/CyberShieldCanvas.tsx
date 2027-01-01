"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";

import { useEffects } from "@/components/providers/app-providers";
import {
  CyberShield2DFallback,
  type ShieldVisualState,
} from "@/components/three/CyberShield2DFallback";
import { cn } from "@/lib/utils";

interface CyberShieldCanvasProps {
  children: React.ReactNode;
  fallbackState?: ShieldVisualState;
  fallbackSize?: "sm" | "md" | "lg";
  fallbackScore?: number;
  className?: string;
  cameraPosition?: [number, number, number];
  fov?: number;
}

export function createShieldShape(scale = 1): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, 1.35 * scale);
  s.lineTo(1.02 * scale, 0.92 * scale);
  s.quadraticCurveTo(1.06 * scale, -0.35 * scale, 0, -1.35 * scale);
  s.quadraticCurveTo(-1.06 * scale, -0.35 * scale, -1.02 * scale, 0.92 * scale);
  s.closePath();
  return s;
}

export function useIsDarkTheme(): boolean {
  const [isDark, setIsDark] = useState(true);
  useEffect(() => {
    const check = () => setIsDark(document.documentElement.classList.contains("dark"));
    check();
    const obs = new MutationObserver(check);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return isDark;
}

export function CyberShieldCanvas({
  children,
  fallbackState = "idle",
  fallbackSize = "lg",
  fallbackScore,
  className,
  cameraPosition = [0, 0, 5.2],
  fov = 42,
}: CyberShieldCanvasProps) {
  const { shouldUse2DFallback } = useEffects();
  const containerRef = useRef<HTMLDivElement>(null);
  const [tabVisible, setTabVisible] = useState(true);
  const [inView, setInView] = useState(true);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const onVis = () => setTabVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const isPaused = useMemo(() => !tabVisible || !inView, [tabVisible, inView]);

  if (shouldUse2DFallback || contextLost) {
    return (
      <div
        ref={containerRef}
        aria-hidden="true"
        className={cn("flex items-center justify-center", className)}
      >
        <CyberShield2DFallback
          state={fallbackState}
          size={fallbackSize}
          score={fallbackScore}
        />
      </div>
    );
  }

  return (
    <div ref={containerRef} aria-hidden="true" className={cn("relative", className)}>
      <Canvas
        dpr={[1, 2]}
        frameloop={isPaused ? "never" : "always"}
        camera={{ position: cameraPosition, fov }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", () => setContextLost(true), false);
        }}
      >
        {children}
      </Canvas>
    </div>
  );
}
