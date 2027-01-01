"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Bell,
  FileBarChart2,
  History,
  LogOut,
  Menu,
  ScanLine,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserCircle2,
  X,
} from "lucide-react";

import { ThemeToggle } from "@/components/cyber-glass/ThemeToggle";
import { useAuth, useEffects } from "@/components/providers/app-providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/scan", label: "Scan", Icon: ScanLine, adminOnly: false },
  { href: "/history", label: "History", Icon: History, adminOnly: false },
  { href: "/reports", label: "Reports", Icon: FileBarChart2, adminOnly: false },
  { href: "/settings", label: "Settings", Icon: Settings, adminOnly: false },
  { href: "/admin", label: "Admin", Icon: ShieldAlert, adminOnly: true },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { reduceEffects, prefersReducedMotion } = useEffects();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [resendMsg, setResendMsg] = useState<string | null>(null);

  const skipMotion = reduceEffects || prefersReducedMotion;
  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || user?.role === "admin");

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchTerm.trim();
    router.push(q ? `/history?q=${encodeURIComponent(q)}` : "/history");
  };

  const handleResendVerify = async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ message: string }>("/auth/resend-verification", {
        method: "POST",
        body: JSON.stringify({ email: user.email }),
      });
      setResendMsg(res.message);
    } catch {
      setResendMsg("Unable to resend verification right now.");
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 px-2 font-display text-lg font-bold tracking-tight"
          onClick={() => setMobileOpen(false)}
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary ring-1 ring-primary/30">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>PhishGuard</span>
        </Link>

        <nav aria-label="Dashboard navigation" className="space-y-1.5">
          {visibleItems.map(({ href, label, Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                )}
              >
                {active &&
                  (skipMotion ? (
                    <span className="absolute inset-0 rounded-xl bg-primary shadow-glow" />
                  ) : (
                    <motion.span
                      layoutId="sidebar-active-indicator"
                      transition={{ type: "spring", stiffness: 360, damping: 30 }}
                      className="absolute inset-0 rounded-xl bg-primary shadow-glow"
                    />
                  ))}
                <Icon className="relative z-10 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="relative z-10">{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="rounded-2xl border border-border/60 bg-background/50 p-3.5 text-xs">
        {user ? (
          <div className="space-y-1">
            <p className="truncate font-semibold text-foreground">{user.name}</p>
            <p className="truncate text-muted-foreground">{user.email}</p>
            <p className="pt-1 text-[11px] text-muted-foreground">
              {user.totp_enabled ? "2FA Enabled" : "2FA Not Enabled"}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="font-semibold text-foreground">Guest Mode</p>
            <p className="text-muted-foreground">
              3 free scans included. Sign up for unlimited scans &amp; history.
            </p>
            <Button asChild size="sm" className="w-full">
              <Link href="/signup">Create free account</Link>
            </Button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-border/60 bg-card/55 backdrop-blur-xl lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-background/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 border-r border-border bg-card backdrop-blur-xl">
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-muted-foreground hover:text-foreground"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border/60 bg-background/70 px-4 backdrop-blur-xl sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-border bg-card/60 p-2 text-foreground lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <form onSubmit={handleSearch} className="relative hidden w-64 sm:block md:w-80">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                placeholder="Search scan history..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-9 pl-9 text-xs"
                aria-label="Search scan history"
              />
            </form>
          </div>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                className="relative flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card/70 text-foreground transition-colors hover:bg-accent"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {user && !user.is_verified && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-warning" />
                )}
              </button>
              {notifOpen && (
                <div className="cyber-glass-panel absolute right-0 mt-2 w-72 rounded-2xl p-4 text-xs shadow-xl">
                  <p className="font-semibold text-foreground">Security Notices</p>
                  {user && !user.is_verified ? (
                    <div className="mt-2 space-y-2 text-warning">
                      <p>Verify your email address to unlock authenticated scanning.</p>
                      <Button size="sm" variant="outline" onClick={handleResendVerify}>
                        Resend verification email
                      </Button>
                      {resendMsg && <p className="text-foreground">{resendMsg}</p>}
                    </div>
                  ) : (
                    <p className="mt-2 text-muted-foreground">
                      All security checks nominal. Advisory engine active.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Profile Menu */}
            <div className="relative">
              <button
                type="button"
                aria-label="Account menu"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-full border border-border bg-card/70 px-3 py-1.5 text-xs font-medium hover:bg-accent"
              >
                <UserCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
                <span className="hidden sm:inline">{user ? user.name : "Guest"}</span>
              </button>
              {profileOpen && (
                <div className="cyber-glass-panel absolute right-0 mt-2 w-52 rounded-2xl p-2 text-xs shadow-xl">
                  {user ? (
                    <>
                      <Link
                        href="/settings"
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2 rounded-xl px-3 py-2 hover:bg-accent"
                      >
                        <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                        Settings &amp; 2FA
                      </Link>
                      <button
                        type="button"
                        onClick={async () => {
                          setProfileOpen(false);
                          await logout();
                          router.push("/login");
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-danger hover:bg-danger/10"
                      >
                        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                        Sign out
                      </button>
                    </>
                  ) : (
                    <>
                      <Link
                        href="/login"
                        onClick={() => setProfileOpen(false)}
                        className="block rounded-xl px-3 py-2 hover:bg-accent"
                      >
                        Sign in
                      </Link>
                      <Link
                        href="/signup"
                        onClick={() => setProfileOpen(false)}
                        className="block rounded-xl px-3 py-2 font-semibold text-primary hover:bg-accent"
                      >
                        Create free account
                      </Link>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
