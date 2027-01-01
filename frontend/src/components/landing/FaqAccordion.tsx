"use client";

import React, { useState } from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

const FAQ_ITEMS = [
  {
    q: "How accurate is PhishGuard?",
    a: "PhishGuard combines deterministic security heuristics (lookalike domains, mismatched links, WHOIS age), a supervised NLP classifier (TF-IDF / fine-tuned DistilBERT), and Claude plain-language reasoning. No automated detector is 100% accurate—results are advisory and show calibrated confidence.",
  },
  {
    q: "Does PhishGuard click or open suspicious links on my device?",
    a: "Never. Links are never opened in your browser. When URL inspection runs, it executes server-side in a timeout-limited, SSRF-protected environment checking DNS, WHOIS age, and HEAD-only redirects without downloading arbitrary page payloads.",
  },
  {
    q: "What happens to the messages or screenshots I scan?",
    a: "By default, PhishGuard stores only a SHA-256 cryptographic hash, verdict, and signal metadata—not your raw message text. Signed-in users can optionally enable saved previews in Settings and delete individual scans or their entire account at any time.",
  },
  {
    q: "Can I try PhishGuard without creating an account?",
    a: "Yes. Guest mode includes 3 free scans with no signup required. Creating and verifying a free account unlocks unlimited scans, scan history, CSV exports, and 2FA security.",
  },
  {
    q: "How does screenshot scanning work?",
    a: "Uploaded PNG, JPEG, or WEBP screenshots have EXIF metadata stripped in memory and are processed server-side with Tesseract OCR before running through the full 3-layer phishing analyzer.",
  },
];

export function FaqAccordion() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="space-y-3">
      {FAQ_ITEMS.map((item, idx) => {
        const isOpen = openIndex === idx;
        return (
          <div
            key={item.q}
            className="cyber-glass-panel overflow-hidden rounded-2xl"
          >
            <button
              type="button"
              onClick={() => setOpenIndex(isOpen ? null : idx)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left font-medium text-foreground transition-colors hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{item.q}</span>
              <ChevronDown
                className={cn(
                  "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150",
                  isOpen && "rotate-180",
                )}
                aria-hidden="true"
              />
            </button>
            {isOpen && (
              <div className="border-t border-border/50 px-6 py-4 text-sm leading-relaxed text-muted-foreground">
                {item.a}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
