"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  BrainCircuit,
  EyeOff,
  FileSearch,
  Lock,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Terminal,
  Upload,
} from "lucide-react";

import { GlassCard } from "@/components/cyber-glass/GlassCard";
import { ThemeToggle } from "@/components/cyber-glass/ThemeToggle";
import { FaqAccordion } from "@/components/landing/FaqAccordion";
import { LandingInteractiveDemo } from "@/components/landing/LandingInteractiveDemo";
import { useAuth, useEffects } from "@/components/providers/app-providers";
import { LazyHeroShieldScene } from "@/components/three/LazyShieldScenes";
import { Button } from "@/components/ui/button";

const STEPS = [
  {
    step: "01",
    title: "Paste or Upload",
    desc: "Drop in an SMS, email, WhatsApp message, suspicious URL, or screenshot.",
    Icon: Upload,
  },
  {
    step: "02",
    title: "3-Layer Hybrid Inspection",
    desc: "Deterministic lookalike & URL heuristics run alongside ML classification and Claude.",
    Icon: BrainCircuit,
  },
  {
    step: "03",
    title: "Plain-Language Verdict",
    desc: "Get an instant 0–100% risk score, highlighted risky spans, and clear next steps.",
    Icon: ShieldCheck,
  },
];

const FEATURES = [
  {
    title: "Lookalike & Homoglyph Defense",
    desc: "Catches Levenshtein typosquats, Punycode IDN tricks, URL shorteners, and mismatched anchor links.",
    Icon: FileSearch,
  },
  {
    title: "Supervised NLP + DistilBERT",
    desc: "Trained across SMS Spam, phishing email corpora, and malicious URL feeds with calibrated scoring.",
    Icon: Terminal,
  },
  {
    title: "Claude Plain-Language Reasons",
    desc: "Translates opaque security signals into 3–5 clear, non-jargon explanations you can act on.",
    Icon: Sparkles,
  },
  {
    title: "Screenshot OCR (Tesseract)",
    desc: "Strips EXIF metadata and extracts text from SMS or chat screenshots right on the server.",
    Icon: ScanLine,
  },
  {
    title: "Zero-Execution URL Sandbox",
    desc: "Inspects DNS, WHOIS domain age, and redirects safely without ever opening links on your device.",
    Icon: EyeOff,
  },
  {
    title: "Enterprise-Grade Account Security",
    desc: "Argon2id hashing, rotating httpOnly cookies, TOTP 2FA with backup codes, and audit logs.",
    Icon: Lock,
  },
];

export default function LandingPage() {
  const { user } = useAuth();
  const { reduceEffects, prefersReducedMotion } = useEffects();
  const skipMotion = reduceEffects || prefersReducedMotion;

  const revealProps = skipMotion
    ? {}
    : {
        initial: { opacity: 0, y: 20 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.18 },
        transition: { duration: 0.45, ease: "easeOut" },
      };

  return (
    <div className="min-h-screen">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-border/50 bg-background/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary ring-1 ring-primary/30">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>PhishGuard</span>
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
            <a href="#how-it-works" className="transition-colors hover:text-foreground">
              How it works
            </a>
            <a href="#live-demo" className="transition-colors hover:text-foreground">
              Live demo
            </a>
            <a href="#features" className="transition-colors hover:text-foreground">
              Features
            </a>
            <a href="#faq" className="transition-colors hover:text-foreground">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            {user ? (
              <Button asChild size="sm">
                <Link href="/scan">Dashboard</Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                  <Link href="/login">Log in</Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/scan">Scan a message</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* 3D Cyber-Glass Hero */}
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-6 sm:pt-20">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3.5 py-1 text-xs font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Hybrid AI Security Console
              </div>
              <h1 className="font-display text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
                <span className="bg-gradient-to-r from-foreground via-primary to-sky-400 bg-clip-text text-transparent">
                  Know before you click.
                </span>
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                Paste any suspicious SMS, email, WhatsApp message, URL, or screenshot. PhishGuard
                combines security heuristics, machine learning, and plain-language AI explanations
                to expose threats in seconds.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button asChild size="lg">
                  <Link href="/scan">Scan a message</Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <a href="#how-it-works">See how it works</a>
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                3 free scans as a guest &middot; No links executed on your device &middot; Advisory AI scoring
              </p>
            </div>

            <div className="lg:col-span-6">
              <GlassCard className="p-4 sm:p-6" tilt={false}>
                <LazyHeroShieldScene className="h-[310px] w-full sm:h-[400px]" />
              </GlassCard>
            </div>
          </div>
        </section>

        {/* How It Works in 3 Steps */}
        <motion.section
          id="how-it-works"
          className="mx-auto max-w-6xl px-4 py-16 sm:px-6"
          {...revealProps}
        >
          <div className="mb-10 max-w-2xl">
            <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
              How it works in 3 steps
            </h2>
            <p className="mt-2 text-muted-foreground">
              Calm, explainable protection designed for everyday users and security teams alike.
            </p>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {STEPS.map(({ step, title, desc, Icon }) => (
              <GlassCard key={step} className="p-6">
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-xs font-semibold text-muted-foreground">
                    STEP {step}
                  </span>
                </div>
                <h3 className="mt-5 font-display text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{desc}</p>
              </GlassCard>
            ))}
          </div>
        </motion.section>

        {/* Live Demo */}
        <motion.section
          id="live-demo"
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6"
          {...revealProps}
        >
          <LandingInteractiveDemo />
        </motion.section>

        {/* Features */}
        <motion.section
          id="features"
          className="mx-auto max-w-6xl px-4 py-16 sm:px-6"
          {...revealProps}
        >
          <div className="mb-10 max-w-2xl">
            <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Defense-in-depth detection
            </h2>
            <p className="mt-2 text-muted-foreground">
              Six tightly integrated layers work together so obvious and subtle lures are caught alike.
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ title, desc, Icon }) => (
              <GlassCard key={title} className="p-6">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary/12 text-primary">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 font-display text-base font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{desc}</p>
              </GlassCard>
            ))}
          </div>
        </motion.section>

        {/* Privacy Promise */}
        <motion.section
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6"
          {...revealProps}
        >
          <GlassCard className="p-8 sm:p-10" tilt={false}>
            <div className="grid items-center gap-8 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-8">
                <h2 className="font-display text-2xl font-bold tracking-tight">
                  Our Privacy &amp; Honesty Promise
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                  PhishGuard hashes scanned inputs by default unless you explicitly opt in to saved
                  history. We never fetch suspicious URLs from your browser, never sell your data,
                  and never claim 100% detection certainty—always showing calibrated confidence.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 lg:col-span-4 lg:justify-end">
                <Button asChild variant="outline">
                  <Link href="/privacy">Read Privacy Policy</Link>
                </Button>
                <Button asChild>
                  <Link href="/signup">Create Free Account</Link>
                </Button>
              </div>
            </div>
          </GlassCard>
        </motion.section>

        {/* FAQ */}
        <motion.section
          id="faq"
          className="mx-auto max-w-4xl px-4 py-16 sm:px-6"
          {...revealProps}
        >
          <h2 className="mb-8 text-center font-display text-2xl font-bold tracking-tight sm:text-3xl">
            Frequently Asked Questions
          </h2>
          <FaqAccordion />
        </motion.section>
      </main>

      <footer className="border-t border-border/50 bg-background/60 backdrop-blur-lg">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>PhishGuard Security Console</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/scan" className="hover:text-foreground">
              Scanner
            </Link>
            <Link href="/privacy" className="hover:text-foreground">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-foreground">
              Terms of Service
            </Link>
            <Link href="/login" className="hover:text-foreground">
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
