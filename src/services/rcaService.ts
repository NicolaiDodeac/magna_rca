import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { FullRcaValues } from "@/lib/schemas";

export type Rca = Database["public"]["Tables"]["rcas"]["Row"];
export type WhyEntry = Database["public"]["Tables"]["why_entries"]["Row"];
export type RcaInsert = Database["public"]["Tables"]["rcas"]["Insert"];
export type RcaUpdate = Database["public"]["Tables"]["rcas"]["Update"];

export const rcaService = {
  async createDraft(reportedBy: string, partial: Partial<FullRcaValues> = {}): Promise<Rca> {
    const { data, error } = await supabase
      .from("rcas")
      .insert({
        reported_by: reportedBy,
        title: (partial.title || "").trim() || "Draft RCA",
        is_draft: true,
        status: "open",
        occurred_at: partial.occurred_at || null,
        line: partial.line || null,
        machine: partial.machine || null,
        detection_method: partial.detection_method || null,
        description: partial.description || null,
        immediate_action: partial.immediate_action || null,
        corrective_action: partial.corrective_action || null,
        verification_plan: partial.verification_plan || null,
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async update(id: string, updates: RcaUpdate): Promise<Rca> {
    const { data, error } = await supabase
      .from("rcas")
      .update(updates)
      .eq("id", id)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async upsertWhy(rcaId: string, stepNumber: number, text: string): Promise<WhyEntry> {
    const { data, error } = await supabase
      .from("why_entries")
      .upsert({ rca_id: rcaId, step_number: stepNumber, text }, { onConflict: "rca_id,step_number" })
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async deleteWhy(rcaId: string, stepNumber: number): Promise<void> {
    await supabase.from("why_entries").delete().eq("rca_id", rcaId).eq("step_number", stepNumber);
  },

  /** Ensure a Why row exists (so evidence can be linked to it). Idempotent. */
  async ensureWhy(rcaId: string, stepNumber: number): Promise<WhyEntry> {
    const existing = await supabase
      .from("why_entries")
      .select("*")
      .eq("rca_id", rcaId)
      .eq("step_number", stepNumber)
      .maybeSingle();
    if (existing.data) return existing.data;
    const { data, error } = await supabase
      .from("why_entries")
      .insert({ rca_id: rcaId, step_number: stepNumber, text: "" })
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async getWhys(rcaId: string): Promise<WhyEntry[]> {
    const { data, error } = await supabase
      .from("why_entries")
      .select("*")
      .eq("rca_id", rcaId)
      .order("step_number");
    if (error) throw error;
    return data ?? [];
  },

  async submit(id: string): Promise<Rca> {
    return this.update(id, { is_draft: false });
  },

  async listMy(): Promise<Rca[]> {
    const { data, error } = await supabase
      .from("rcas")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data ?? [];
  },

  async getById(id: string): Promise<Rca | null> {
    const { data, error } = await supabase.from("rcas").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    return data;
  },

  async getEvidence(rcaId: string) {
    const { data, error } = await supabase
      .from("evidence")
      .select("*")
      .eq("rca_id", rcaId)
      .order("uploaded_at", { ascending: true });
    if (error) throw error;
    return data ?? [];
  },

  async getAuditLog(rcaId: string) {
    const { data, error } = await supabase
      .from("audit_log")
      .select("*")
      .eq("rca_id", rcaId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data ?? [];
  },

  async setStatus(id: string, status: Database["public"]["Enums"]["rca_status"]): Promise<Rca> {
    return this.update(id, { status });
  },

  async setVerificationCompleted(id: string, value: boolean): Promise<Rca> {
    return this.update(id, { verification_completed: value });
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from("rcas").delete().eq("id", id);
    if (error) throw error;
  },
};
