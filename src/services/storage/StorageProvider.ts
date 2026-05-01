import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { buildEvidencePath } from "@/lib/storagePath";

export type Evidence = Database["public"]["Tables"]["evidence"]["Row"];
export type EvidenceSection = "General" | `Why${1 | 2 | 3 | 4 | 5}`;

export interface UploadInput {
  rcaId: string;
  rcaCode: string;
  section: EvidenceSection;
  whyId?: string | null;
  file: File;
}

export interface StorageProvider {
  upload(input: UploadInput): Promise<Evidence>;
  getSignedUrl(storagePath: string, expiresIn?: number, opts?: { download?: boolean }): Promise<string>;
  remove(evidence: Pick<Evidence, "id" | "storage_path">): Promise<void>;
}

const BUCKET = "rca-evidence";
const MAX_BYTES = 50 * 1024 * 1024;
const ALLOWED = /^(image\/.+|video\/(mp4|quicktime)|application\/pdf)$/;

function fileTypeBucket(mime: string): string {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime === "application/pdf") return "pdf";
  return "other";
}

export const supabaseStorageProvider: StorageProvider = {
  async upload({ rcaId, rcaCode, section, whyId, file }) {
    if (file.size > MAX_BYTES) throw new Error("File exceeds 50 MB limit");
    if (!ALLOWED.test(file.type)) throw new Error(`Unsupported file type: ${file.type || "unknown"}`);

    const path = buildEvidencePath({ rcaCode, section, fileName: file.name });
    const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type,
    });
    if (upErr) throw upErr;

    const { data: user } = await supabase.auth.getUser();
    const { data, error } = await supabase
      .from("evidence")
      .insert({
        rca_id: rcaId,
        why_id: whyId ?? null,
        section: section === "General" ? "general" : "why",
        file_name: file.name,
        file_type: fileTypeBucket(file.type),
        storage_path: path,
        size_bytes: file.size,
        uploaded_by: user.user?.id ?? null,
      })
      .select()
      .single();
    if (error) {
      // best-effort cleanup
      await supabase.storage.from(BUCKET).remove([path]);
      throw error;
    }
    return data;
  },

  async getSignedUrl(storagePath, expiresIn = 60 * 60, opts) {
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(storagePath, expiresIn, opts?.download ? { download: true } : undefined);
    if (error) throw error;
    return data.signedUrl;
  },

  async remove({ id, storage_path }) {
    await supabase.storage.from(BUCKET).remove([storage_path]);
    await supabase.from("evidence").delete().eq("id", id);
  },
};
