"use client";

import React from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";

import { GlassCard } from "@/components/cyber-glass/GlassCard";
import { ThemeToggle } from "@/components/cyber-glass/ThemeToggle";
import { LazyAuthShieldScene } from "@/components/three/LazyShieldScenes";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col justify-between px-4 py-6 sm:px-6">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Link href="/" className="flex items-center gap-2 font-display text-base font-bold">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/15 text-primary ring-1 ring-primary/30">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>PhishGuard</span>
        </Link>
        <ThemeToggle />
      </header>

      <main className="mx-auto my-8 flex w-full max-w-md flex-col items-center">
        <div className="mb-3 flex h-24 w-24 items-center justify-center">
          <LazyAuthShieldScene className="h-24 w-24" />
        </div>
        <GlassCard className="w-full p-6 sm:p-8" tilt={false}>
          {children}
        </GlassCard>
      </main>

      <footer className="mx-auto flex w-full max-w-5xl items-center justify-center gap-5 text-xs text-muted-foreground">
        <Link href="/privacy" className="hover:text-foreground">
          Privacy
        </Link>
        <Link href="/terms" className="hover:text-foreground">
          Terms
        </Link>
        <Link href="/scan" className="hover:text-foreground">
          Guest Scanner
        </Link>
      </footer>
    </div>
  );
}
