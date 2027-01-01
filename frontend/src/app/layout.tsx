import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";

import { AppProviders } from "@/components/providers/app-providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "PhishGuard — Know Before You Click",
  description:
    "AI-powered phishing message, URL, and screenshot detector combining security heuristics, ML classifiers, and plain-language explanations.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="cyber-backdrop min-h-screen">
        <div className="cyber-grid-floor" aria-hidden="true" />
        <AppProviders>
          <div className="relative z-10 min-h-screen">{children}</div>
        </AppProviders>
      </body>
    </html>
  );
}
