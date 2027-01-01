import Link from "next/link";
import { ShieldCheck } from "lucide-react";

import { GlassCard } from "@/components/cyber-glass/GlassCard";
import { ThemeToggle } from "@/components/cyber-glass/ThemeToggle";
import { Button } from "@/components/ui/button";

export default function TermsOfServicePage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2 font-display text-lg font-bold">
          <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
          <span>PhishGuard</span>
        </Link>
        <ThemeToggle />
      </div>

      <GlassCard className="space-y-6 p-8" tilt={false}>
        <h1 className="font-display text-3xl font-bold tracking-tight">Terms of Service</h1>
        <p className="text-sm text-muted-foreground">Effective Date: December 2026</p>

        <section className="space-y-2 text-sm leading-relaxed text-foreground/90">
          <h2 className="font-display text-lg font-semibold">1. Advisory Security Guidance</h2>
          <p>
            PhishGuard provides automated phishing risk analysis using heuristic rules, machine
            learning classifiers, and optional LLM explanations. Because social engineering evolves
            continuously, PhishGuard cannot guarantee 100% detection accuracy. Verdicts are advisory
            only—always verify urgent financial or credential requests via an independent official
            channel.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-foreground/90">
          <h2 className="font-display text-lg font-semibold">2. Acceptable Use</h2>
          <p>
            You agree not to abuse rate limits, attempt unauthorized access to other users&apos;
            records, or submit unlawful content. Guest mode is limited to 3 free scans per device
            window; verified accounts receive standard usage access.
          </p>
        </section>

        <div className="pt-2">
          <Button asChild variant="outline">
            <Link href="/scan">Back to Scanner</Link>
          </Button>
        </div>
      </GlassCard>
    </div>
  );
}
