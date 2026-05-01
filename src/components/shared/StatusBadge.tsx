import { cn } from "@/lib/utils";
import type { Database } from "@/integrations/supabase/types";

type Status = Database["public"]["Enums"]["rca_status"] | "overdue" | "draft";

const META: Record<Status, { label: string; bg: string; text: string; ring: string }> = {
  open: {
    label: "Open",
    bg: "bg-status-open/15",
    text: "text-status-open",
    ring: "ring-status-open/30",
  },
  in_review: {
    label: "In Progress",
    bg: "bg-status-progress/15",
    text: "text-status-progress",
    ring: "ring-status-progress/30",
  },
  waiting_verification: {
    label: "For Validation",
    bg: "bg-status-validation/15",
    text: "text-status-validation",
    ring: "ring-status-validation/30",
  },
  closed: {
    label: "Closed",
    bg: "bg-status-closed/15",
    text: "text-status-closed",
    ring: "ring-status-closed/30",
  },
  overdue: {
    label: "Overdue",
    bg: "bg-status-overdue/15",
    text: "text-status-overdue",
    ring: "ring-status-overdue/30",
  },
  draft: {
    label: "Draft",
    bg: "bg-muted",
    text: "text-muted-foreground",
    ring: "ring-border",
  },
};

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  const m = META[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        m.bg,
        m.text,
        m.ring,
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", m.text.replace("text-", "bg-"))} />
      {m.label}
    </span>
  );
}

export function statusColorVar(status: Status): string {
  switch (status) {
    case "open": return "var(--status-open)";
    case "in_review": return "var(--status-progress)";
    case "waiting_verification": return "var(--status-validation)";
    case "closed": return "var(--status-closed)";
    case "overdue": return "var(--status-overdue)";
    default: return "var(--border)";
  }
}
