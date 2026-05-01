import { differenceInDays, formatDistanceToNow, format } from "date-fns";

export function ageDays(from: string | Date): number {
  const d = typeof from === "string" ? new Date(from) : from;
  return Math.max(0, differenceInDays(new Date(), d));
}

export function ageLabel(from: string | Date): string {
  return formatDistanceToNow(new Date(from), { addSuffix: true });
}

export function ageTone(days: number): "fresh" | "warn" | "late" {
  if (days <= 3) return "fresh";
  if (days <= 7) return "warn";
  return "late";
}

export function formatDateTime(d: string | Date): string {
  return format(new Date(d), "yyyy-MM-dd HH:mm");
}
