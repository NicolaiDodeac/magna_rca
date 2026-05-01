/**
 * Build deterministic Supabase Storage object keys for evidence files.
 * Path format: RCA/{YEAR}/{MONTH}/{RCA-CODE}/{section}/{uuid}-{filename}
 *
 * IMPORTANT: this exact structure is what RLS on storage.objects matches against
 * (storage.foldername(name)[4] = RCA-CODE). Do not change indices without updating RLS.
 */
export function buildEvidencePath(opts: {
  rcaCode: string;
  section: "General" | `Why${1 | 2 | 3 | 4 | 5}`;
  fileName: string;
}): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const safeName = opts.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const uid = crypto.randomUUID().slice(0, 8);
  return `RCA/${year}/${month}/${opts.rcaCode}/${opts.section}/${uid}-${safeName}`;
}

export function whySection(stepNumber: number): `Why${1 | 2 | 3 | 4 | 5}` {
  if (stepNumber < 1 || stepNumber > 5) throw new Error("step out of range");
  return `Why${stepNumber as 1 | 2 | 3 | 4 | 5}`;
}
