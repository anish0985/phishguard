import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";

import { cn } from "@/lib/utils";
import type { Verdict } from "@/types/api";

const CONFIG: Record<
  Verdict,
  { label: string; classes: string; Icon: React.ElementType }
> = {
  safe: {
    label: "Safe",
    classes: "border-success/40 bg-success/15 text-success",
    Icon: CheckCircle2,
  },
  suspicious: {
    label: "Suspicious",
    classes: "border-warning/40 bg-warning/15 text-warning",
    Icon: AlertTriangle,
  },
  phishing: {
    label: "Phishing",
    classes: "border-danger/45 bg-danger/15 text-danger",
    Icon: ShieldAlert,
  },
};

export function VerdictBadge({
  verdict,
  className,
}: {
  verdict: Verdict;
  className?: string;
}) {
  const { label, classes, Icon } = CONFIG[verdict];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tracking-wide",
        classes,
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
    </span>
  );
}
