import type { Database } from "@/integrations/supabase/types";

export type Role = Database["public"]["Enums"]["app_role"];
export type RcaStatus = Database["public"]["Enums"]["rca_status"];

export const STATUS_FLOW: RcaStatus[] = ["open", "in_review", "waiting_verification", "closed"];

export function nextStatus(current: RcaStatus): RcaStatus | null {
  const i = STATUS_FLOW.indexOf(current);
  if (i < 0 || i >= STATUS_FLOW.length - 1) return null;
  return STATUS_FLOW[i + 1];
}

export function statusLabel(s: RcaStatus): string {
  return ({
    open: "Open",
    in_review: "In Progress",
    waiting_verification: "For Validation",
    closed: "Closed",
  } as const)[s];
}

export function canTransition(role: Role | null, _from: RcaStatus): boolean {
  return role === "production_lead" || role === "admin";
}

export function canEditRca(opts: {
  role: Role | null;
  reportedBy: string | null;
  assignedPl: string | null;
  status: RcaStatus;
  isDraft: boolean;
  userId: string | null;
}): boolean {
  const { role, reportedBy, assignedPl, status, isDraft, userId } = opts;
  if (!userId) return false;
  if (role === "admin") return true;
  if (reportedBy === userId && (isDraft || status === "open")) return true;
  if (assignedPl === userId) return true;
  return false;
}

export function canDeleteRca(role: Role | null): boolean {
  return role === "admin";
}

export function canChangeStatus(opts: {
  role: Role | null;
  assignedPl: string | null;
  userId: string | null;
}): boolean {
  if (opts.role === "admin") return true;
  return opts.role === "production_lead" && opts.assignedPl === opts.userId;
}
