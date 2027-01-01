"use client";

import { Check, Circle } from "lucide-react";

import { evaluatePasswordStrength } from "@/lib/auth-schemas";
import { cn } from "@/lib/utils";

export function PasswordStrengthMeter({ password }: { password: string }) {
  const { score, label, checks } = evaluatePasswordStrength(password);

  const barColors = [
    "bg-muted",
    "bg-danger",
    "bg-danger",
    "bg-warning",
    "bg-primary",
    "bg-success",
  ];

  return (
    <div className="space-y-2 pt-1" aria-live="polite">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">Password strength</span>
        <span className="font-medium text-foreground">{password ? label : "—"}</span>
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {[1, 2, 3, 4, 5].map((level) => (
          <div
            key={level}
            className={cn(
              "h-1.5 rounded-full transition-colors duration-150",
              password && score >= level ? barColors[score] : "bg-muted",
            )}
          />
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        {checks.map((item) => (
          <li
            key={item.label}
            className={cn(
              "flex items-center gap-1.5",
              item.met && "text-success",
            )}
          >
            {item.met ? (
              <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
            ) : (
              <Circle className="h-2.5 w-2.5 shrink-0 opacity-60" aria-hidden="true" />
            )}
            <span>{item.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
