"use client";

import dynamic from "next/dynamic";

import { CyberShield2DFallback } from "@/components/three/CyberShield2DFallback";

export const LazyHeroShieldScene = dynamic(
  () => import("@/components/three/HeroShieldScene").then((m) => m.HeroShieldScene),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[320px] w-full items-center justify-center sm:h-[420px]">
        <CyberShield2DFallback state="idle" size="lg" />
      </div>
    ),
  },
);

export const LazyAuthShieldScene = dynamic(
  () => import("@/components/three/AuthShieldScene").then((m) => m.AuthShieldScene),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-24 w-24 items-center justify-center">
        <CyberShield2DFallback state="idle" size="sm" />
      </div>
    ),
  },
);

export const LazyScannerShieldScene = dynamic(
  () => import("@/components/three/ScannerShieldScene").then((m) => m.ScannerShieldScene),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-52 w-full items-center justify-center">
        <CyberShield2DFallback state="idle" size="md" />
      </div>
    ),
  },
);
