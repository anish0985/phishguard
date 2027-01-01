"use client";

import React, { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

import { useAuth } from "@/components/providers/app-providers";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { ThemeChoice } from "@/types/api";

const OPTIONS: Array<{ value: ThemeChoice; label: string; Icon: React.ElementType }> = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
];

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const { user } = useAuth();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleSelect = async (next: ThemeChoice) => {
    setTheme(next);
    if (user) {
      try {
        await apiFetch("/users/me/preferences", {
          method: "PATCH",
          body: JSON.stringify({ theme: next }),
        });
      } catch {
        // localStorage already preserves choice via next-themes
      }
    }
  };

  const active = mounted ? ((theme as ThemeChoice) || "system") : "system";

  return (
    <div
      role="group"
      aria-label="Theme mode"
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full border border-border bg-card/70 p-1 backdrop-blur-md",
        className,
      )}
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const isSelected = active === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => handleSelect(value)}
            aria-label={`Switch theme to ${label}`}
            aria-pressed={isSelected}
            title={`${label} theme`}
            className={cn(
              "inline-flex h-7 w-7 items-center justify-center rounded-full text-xs transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              isSelected
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
