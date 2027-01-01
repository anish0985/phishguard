"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Download,
  KeyRound,
  Loader2,
  LogOut,
  Shield,
  Trash2,
} from "lucide-react";

import { GlassCard } from "@/components/cyber-glass/GlassCard";
import { PasswordStrengthMeter } from "@/components/cyber-glass/PasswordStrengthMeter";
import { ThemeToggle } from "@/components/cyber-glass/ThemeToggle";
import { useAuth, useEffects } from "@/components/providers/app-providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ApiError, apiFetch } from "@/lib/api-client";
import type { TwoFactorSetupResponse, UserPreferences } from "@/types/api";

export default function SettingsPage() {
  const router = useRouter();
  const { user, isLoading, refreshUser, logout, setSession } = useAuth();
  const { reduceEffects, setReduceEffects } = useEffects();

  const [name, setName] = useState("");
  const [language, setLanguage] = useState("en");
  const [saveHistory, setSaveHistory] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [twoFactorSetup, setTwoFactorSetup] = useState<TwoFactorSetupResponse | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [disablePass, setDisablePass] = useState("");
  const [disableCode, setDisableCode] = useState("");

  const [deletePass, setDeletePass] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setLanguage(user.preferences?.language ?? "en");
      setSaveHistory(Boolean(user.preferences?.save_scan_history));
    }
  }, [user]);

  const notify = (msg: string) => {
    setErrorMsg(null);
    setStatusMsg(msg);
  };

  const fail = (err: unknown, fallback: string) => {
    setStatusMsg(null);
    setErrorMsg(err instanceof ApiError ? err.detail : fallback);
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-56" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!user) {
    return (
      <GlassCard className="mx-auto max-w-lg p-8 text-center" tilt={false}>
        <h1 className="font-display text-2xl font-bold">Settings</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          You can toggle theme and reduced effects in guest mode, or sign in to manage 2FA,
          passwords, and privacy settings across devices.
        </p>
        <div className="mt-6 flex items-center justify-center gap-4">
          <ThemeToggle />
          <label className="flex items-center gap-2 text-xs">
            <Switch checked={reduceEffects} onCheckedChange={setReduceEffects} />
            Reduce effects
          </label>
        </div>
        <Button asChild className="mt-6">
          <Link href="/login">Sign in</Link>
        </Button>
      </GlassCard>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("profile");
    try {
      await apiFetch("/users/me", {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
      await refreshUser();
      notify("Profile updated.");
    } catch (err) {
      fail(err, "Could not update profile.");
    } finally {
      setBusy(null);
    }
  };

  const handleUpdatePreferences = async (patch: Partial<UserPreferences>) => {
    try {
      await apiFetch("/users/me/preferences", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      await refreshUser();
      notify("Preferences saved and synced.");
    } catch (err) {
      fail(err, "Failed to update preferences.");
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("password");
    try {
      const res = await apiFetch<{ message: string }>("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
          confirm_password: confirmPassword,
        }),
      });
      notify(res.message);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      fail(err, "Password update failed.");
    } finally {
      setBusy(null);
    }
  };

  const handleStart2FA = async () => {
    setBusy("2fa_setup");
    try {
      const setup = await apiFetch<TwoFactorSetupResponse>("/auth/2fa/setup", {
        method: "POST",
      });
      setTwoFactorSetup(setup);
      setErrorMsg(null);
    } catch (err) {
      fail(err, "Could not initialize 2FA setup.");
    } finally {
      setBusy(null);
    }
  };

  const handleConfirm2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("2fa_verify");
    try {
      const res = await apiFetch<{ message: string }>("/auth/2fa/verify", {
        method: "POST",
        body: JSON.stringify({ code: totpCode }),
      });
      setTwoFactorSetup(null);
      setTotpCode("");
      await refreshUser();
      notify(res.message);
    } catch (err) {
      fail(err, "Invalid 6-digit code.");
    } finally {
      setBusy(null);
    }
  };

  const handleDisable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("2fa_disable");
    try {
      const res = await apiFetch<{ message: string }>("/auth/2fa/disable", {
        method: "POST",
        body: JSON.stringify({ password: disablePass || null, code: disableCode }),
      });
      setDisablePass("");
      setDisableCode("");
      await refreshUser();
      notify(res.message);
    } catch (err) {
      fail(err, "Could not disable 2FA.");
    } finally {
      setBusy(null);
    }
  };

  const handleExportData = async () => {
    setBusy("export");
    try {
      const data = await apiFetch<Record<string, unknown>>("/users/me/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "phishguard-account-export.json";
      a.click();
      URL.revokeObjectURL(url);
      notify("Personal data exported as JSON.");
    } catch (err) {
      fail(err, "Export failed.");
    } finally {
      setBusy(null);
    }
  };

  const handleLogoutAll = async () => {
    setBusy("logout_all");
    try {
      await apiFetch("/auth/logout-all", { method: "POST" });
      setSession(null, null);
      router.push("/login");
    } catch (err) {
      fail(err, "Failed to log out of all devices.");
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirm !== "DELETE") {
      setErrorMsg("Type DELETE in uppercase to confirm account deletion.");
      return;
    }
    setBusy("delete");
    try {
      await apiFetch("/users/me", {
        method: "DELETE",
        body: JSON.stringify({ password: deletePass || null, confirm_text: "DELETE" }),
      });
      await logout();
      router.push("/");
    } catch (err) {
      fail(err, "Account deletion failed.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
          Profile &amp; Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage your security posture, appearance, accessibility, and privacy data controls.
        </p>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-success/40 bg-success/10 px-4 py-3 text-sm text-success">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-2xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
          {errorMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Profile */}
        <GlassCard className="p-6" tilt={false}>
          <h2 className="font-display text-lg font-semibold">Profile</h2>
          <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="settings-email" className="text-xs font-medium text-muted-foreground">
                Email
              </label>
              <Input id="settings-email" value={user.email} disabled />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="settings-name" className="text-xs font-medium">
                Display name
              </label>
              <Input
                id="settings-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                minLength={2}
                required
              />
            </div>
            <Button type="submit" disabled={busy === "profile"}>
              {busy === "profile" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save profile"}
            </Button>
          </form>
        </GlassCard>

        {/* Preferences & Accessibility */}
        <GlassCard className="space-y-5 p-6" tilt={false}>
          <h2 className="font-display text-lg font-semibold">Appearance, Accessibility &amp; Privacy</h2>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">Theme</p>
              <p className="text-xs text-muted-foreground">Syncs across devices when signed in</p>
            </div>
            <ThemeToggle />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">Reduce effects</p>
              <p className="text-xs text-muted-foreground">
                Replaces 3D scenes with lightweight 2D fallback &amp; disables tilt
              </p>
            </div>
            <Switch
              aria-label="Reduce effects"
              checked={reduceEffects}
              onCheckedChange={(val) => void setReduceEffects(val)}
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">Save message previews in history</p>
              <p className="text-xs text-muted-foreground">
                Off by default (stores only SHA-256 hashes when disabled)
              </p>
            </div>
            <Switch
              aria-label="Save message previews in history"
              checked={saveHistory}
              onCheckedChange={(val) => {
                setSaveHistory(val);
                void handleUpdatePreferences({ save_scan_history: val });
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <label htmlFor="settings-lang" className="text-sm font-medium">
              Language
            </label>
            <select
              id="settings-lang"
              value={language}
              onChange={(e) => {
                const next = e.target.value;
                setLanguage(next);
                void handleUpdatePreferences({ language: next });
              }}
              className="h-9 rounded-xl border border-input bg-background/70 px-3 text-xs"
            >
              <option value="en">English (en)</option>
              <option value="es">Espa&ntilde;ol (es)</option>
              <option value="fr">Fran&ccedil;ais (fr)</option>
              <option value="de">Deutsch (de)</option>
            </select>
          </div>
        </GlassCard>

        {/* Change Password */}
        <GlassCard className="p-6" tilt={false}>
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
            <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
            Change Password
          </h2>
          <form onSubmit={handleChangePassword} className="mt-4 space-y-3.5">
            <Input
              type="password"
              placeholder="Current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
            <Input
              type="password"
              placeholder="New password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
            <PasswordStrengthMeter password={newPassword} />
            <Input
              type="password"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
            <Button type="submit" disabled={busy === "password"}>
              {busy === "password" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Update password"}
            </Button>
          </form>
        </GlassCard>

        {/* 2FA (TOTP) */}
        <GlassCard className="space-y-4 p-6" tilt={false}>
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
              <Shield className="h-4 w-4 text-primary" aria-hidden="true" />
              Two-Factor Authentication (TOTP)
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                user.totp_enabled
                  ? "bg-success/15 text-success"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {user.totp_enabled ? "Enabled" : "Disabled"}
            </span>
          </div>

          {!user.totp_enabled && !twoFactorSetup && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Protect your account with an authenticator app (Google Authenticator, 1Password,
                Authy) and single-use backup codes.
              </p>
              <Button onClick={handleStart2FA} disabled={busy === "2fa_setup"}>
                Enable 2FA
              </Button>
            </div>
          )}

          {twoFactorSetup && (
            <div className="space-y-4 rounded-2xl border border-border/70 bg-background/50 p-4">
              <div className="flex flex-col items-center gap-3 sm:flex-row">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={twoFactorSetup.qr_data_uri}
                  alt="Scan this QR code with your authenticator app"
                  className="h-36 w-36 rounded-xl bg-white p-2"
                />
                <div className="space-y-2 text-xs">
                  <p className="font-semibold">1. Scan QR or enter secret:</p>
                  <code className="block break-all rounded-lg bg-muted px-2.5 py-1.5 font-mono text-[11px]">
                    {twoFactorSetup.secret}
                  </code>
                  <p className="font-semibold pt-1">2. Save single-use backup codes:</p>
                  <div className="grid grid-cols-2 gap-1 font-mono text-[11px]">
                    {twoFactorSetup.backup_codes.map((c) => (
                      <span key={c} className="rounded bg-muted px-2 py-0.5">
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <form onSubmit={handleConfirm2FA} className="flex gap-2">
                <Input
                  placeholder="Enter 6-digit code"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  maxLength={6}
                  className="font-mono"
                  required
                />
                <Button type="submit" disabled={busy === "2fa_verify"}>
                  Verify
                </Button>
              </form>
            </div>
          )}

          {user.totp_enabled && (
            <form onSubmit={handleDisable2FA} className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Confirm your password and a valid TOTP or backup code to disable 2FA.
              </p>
              <Input
                type="password"
                placeholder="Current password"
                value={disablePass}
                onChange={(e) => setDisablePass(e.target.value)}
              />
              <Input
                placeholder="6-digit TOTP or backup code"
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value)}
                required
              />
              <Button type="submit" variant="destructive" size="sm" disabled={busy === "2fa_disable"}>
                Disable 2FA
              </Button>
            </form>
          )}
        </GlassCard>
      </div>

      {/* Sessions, Data Export & Account Deletion */}
      <GlassCard className="space-y-5 p-6" tilt={false}>
        <h2 className="font-display text-lg font-semibold">Sessions &amp; Privacy Data Controls</h2>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={handleExportData} disabled={busy === "export"}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Export my data (JSON)
          </Button>
          <Button variant="outline" onClick={handleLogoutAll} disabled={busy === "logout_all"}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Log out of all devices
          </Button>
        </div>

        <form
          onSubmit={handleDeleteAccount}
          className="space-y-3 rounded-2xl border border-danger/35 bg-danger/5 p-4"
        >
          <p className="text-sm font-semibold text-danger">Danger Zone &mdash; Delete Account</p>
          <p className="text-xs text-muted-foreground">
            Permanently deletes your profile, preferences, active sessions, and all saved scans.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              type="password"
              placeholder="Confirm password (if set)"
              value={deletePass}
              onChange={(e) => setDeletePass(e.target.value)}
            />
            <Input
              placeholder='Type "DELETE" to confirm'
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              required
            />
          </div>
          <Button type="submit" variant="destructive" size="sm" disabled={busy === "delete"}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Delete my account permanently
          </Button>
        </form>
      </GlassCard>
    </div>
  );
}
