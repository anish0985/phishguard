import Link from "next/link";
import { ShieldCheck } from "lucide-react";

import { GlassCard } from "@/components/cyber-glass/GlassCard";
import { ThemeToggle } from "@/components/cyber-glass/ThemeToggle";
import { Button } from "@/components/ui/button";

export default function PrivacyPolicyPage() {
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
        <h1 className="font-display text-3xl font-bold tracking-tight">Privacy Policy</h1>
        <p className="text-sm text-muted-foreground">Effective Date: December 2026</p>

        <section className="space-y-2 text-sm leading-relaxed text-foreground/90">
          <h2 className="font-display text-lg font-semibold">1. Privacy-by-Default Scan Storage</h2>
          <p>
            By default, PhishGuard computes and stores only a SHA-256 cryptographic hash of your
            submitted text or URL alongside the resulting verdict, score, and triggered security
            signals. Truncated message previews (up to 240 characters) are stored only if you
            explicitly enable &ldquo;Save message previews in history&rdquo; in Settings.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-foreground/90">
          <h2 className="font-display text-lg font-semibold">2. Safe URL &amp; Screenshot Handling</h2>
          <p>
            PhishGuard never opens or renders submitted links on your device. Server-side URL
            checks perform DNS, WHOIS, and HEAD-only redirect verification with strict SSRF and
            timeout limits. Uploaded screenshots have EXIF metadata stripped in memory prior to
            Tesseract OCR processing and are not retained on disk.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-foreground/90">
          <h2 className="font-display text-lg font-semibold">3. Export &amp; Deletion Rights</h2>
          <p>
            You may export all account, preference, scan, and feedback records in JSON format or
            permanently delete your account and associated scans at any time from Settings.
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
