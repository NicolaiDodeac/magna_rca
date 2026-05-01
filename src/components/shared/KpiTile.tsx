import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

export function KpiTile({
  label, value, icon: Icon, tone = "default", hint,
}: {
  label: string;
  value: string | number;
  icon?: LucideIcon;
  tone?: "default" | "open" | "overdue" | "closed" | "progress";
  hint?: string;
}) {
  const toneClass = {
    default: "text-foreground",
    open: "text-status-open",
    overdue: "text-status-overdue",
    closed: "text-status-closed",
    progress: "text-status-progress",
  }[tone];

  return (
    <div className="rounded-lg border bg-card p-4 shadow-elev-sm">
      <div className="flex items-center justify-between text-xs uppercase tracking-wider text-muted-foreground">
        <span>{label}</span>
        {Icon && <Icon className={cn("h-4 w-4", toneClass)} />}
      </div>
      <div className={cn("mt-2 text-2xl font-bold tabular-nums", toneClass)}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}
