import { z } from "zod";

export const incidentSchema = z.object({
  title: z.string().trim().max(200).optional().or(z.literal("")),
  occurred_at: z.string().min(1, "Date and time required"),
  line: z.string().trim().min(1, "Line required").max(100),
  machine: z.string().trim().min(1, "Machine required").max(100),
  detection_method: z.string().trim().min(1, "Detection method required").max(200),
});

export const descriptionSchema = z.object({
  description: z.string().trim().min(10, "Describe the problem (min 10 chars)").max(4000),
});

export const immediateActionSchema = z.object({
  immediate_action: z.string().trim().min(5, "Immediate action required").max(2000),
});

// Why #1 mandatory; #2-5 optional
export const whysSchema = z.object({
  whys: z.tuple([
    z.string().trim().min(3, "Why #1 must be at least 3 characters").max(1000),
    z.string().trim().max(1000).optional().or(z.literal("")),
    z.string().trim().max(1000).optional().or(z.literal("")),
    z.string().trim().max(1000).optional().or(z.literal("")),
    z.string().trim().max(1000).optional().or(z.literal("")),
  ]),
});

// Corrective + verification optional
export const correctiveSchema = z.object({
  corrective_action: z.string().trim().max(4000).optional().or(z.literal("")),
  verification_plan: z.string().trim().max(2000).optional().or(z.literal("")),
});

export type IncidentValues = z.infer<typeof incidentSchema>;
export type DescriptionValues = z.infer<typeof descriptionSchema>;
export type ImmediateActionValues = z.infer<typeof immediateActionSchema>;
export type WhysValues = z.infer<typeof whysSchema>;
export type CorrectiveValues = z.infer<typeof correctiveSchema>;

export const fullRcaSchema = incidentSchema
  .merge(descriptionSchema)
  .merge(immediateActionSchema)
  .merge(whysSchema)
  .merge(correctiveSchema);
export type FullRcaValues = z.infer<typeof fullRcaSchema>;

/**
 * Build a useful auto-title when the user hasn't entered one.
 * Uses Line — Machine — first sentence of description.
 */
export function buildAutoTitle(values: {
  title?: string | null;
  line?: string | null;
  machine?: string | null;
  description?: string | null;
}): string {
  const manual = (values.title ?? "").trim();
  if (manual) return manual;
  const parts: string[] = [];
  if (values.line?.trim()) parts.push(values.line.trim());
  if (values.machine?.trim()) parts.push(values.machine.trim());
  const desc = (values.description ?? "").trim();
  if (desc) {
    const firstSentence = desc.split(/[.!?\n]/)[0].trim();
    const snippet = firstSentence.length > 90 ? firstSentence.slice(0, 87) + "…" : firstSentence;
    if (snippet) parts.push(snippet);
  }
  const result = parts.join(" — ");
  return result || "RCA";
}
