import { useEffect, useState } from "react";
import { Trash2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabaseStorageProvider, type EvidenceSection } from "@/services/storage/StorageProvider";
import { rcaService } from "@/services/rcaService";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";

interface Props {
  rcaId: string;
  rcaCode: string;
  section: EvidenceSection;
  whyId?: string | null;
  disabled?: boolean;
}

export function EvidenceUploader({ rcaId, rcaCode, section, whyId, disabled }: Props) {
  const [items, setItems] = useState<Awaited<ReturnType<typeof rcaService.getEvidence>>>([]);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const all = await rcaService.getEvidence(rcaId);
    setItems(all.filter((e) => e.storage_path.includes(`/${section}/`)));
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [rcaId, section]);

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    setBusy(true);
    try {
      for (const f of files) {
        await supabaseStorageProvider.upload({ rcaId, rcaCode, section, whyId, file: f });
      }
      toast.success(`${files.length} file(s) uploaded`);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const onRemove = async (id: string, storage_path: string) => {
    try {
      await supabaseStorageProvider.remove({ id, storage_path });
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const openSigned = async (path: string) => {
    const url = await supabaseStorageProvider.getSignedUrl(path);
    window.open(url, "_blank");
  };

  return (
    <div className="space-y-2">
      <label
        className={cn(
          "flex items-center gap-2 text-xs rounded-md border border-dashed px-3 py-2 cursor-pointer hover:bg-accent/50 transition",
          disabled && "opacity-50 pointer-events-none"
        )}
      >
        <UploadCloud className="h-4 w-4" />
        <span>{busy ? "Uploading…" : "Add evidence (image, video, PDF — max 50MB)"}</span>
        <input
          type="file"
          multiple
          accept="image/*,video/mp4,video/quicktime,application/pdf"
          className="hidden"
          onChange={onPick}
          disabled={busy || disabled}
        />
      </label>

      {items.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
          {items.map((ev) => (
            <EvidenceThumb key={ev.id} item={ev} onOpen={openSigned} onRemove={() => onRemove(ev.id, ev.storage_path)} />
          ))}
        </div>
      )}
    </div>
  );
}

function EvidenceThumb({ item, onOpen, onRemove }: {
  item: Awaited<ReturnType<typeof rcaService.getEvidence>>[number];
  onOpen: (path: string) => void;
  onRemove: () => void;
}) {
  const [thumb, setThumb] = useState<string | null>(null);

  useEffect(() => {
    if (item.file_type !== "image") return;
    let alive = true;
    supabase.storage.from("rca-evidence").createSignedUrl(item.storage_path, 60 * 30)
      .then(({ data }) => { if (alive && data) setThumb(data.signedUrl); });
    return () => { alive = false; };
  }, [item.storage_path, item.file_type]);

  return (
    <div className="group relative rounded-md border bg-muted/40 overflow-hidden aspect-square">
      <button onClick={() => onOpen(item.storage_path)} className="block w-full h-full">
        {thumb ? (
          <img src={thumb} alt={item.file_name} className="w-full h-full object-cover" loading="lazy" />
        ) : (
          <div className="w-full h-full grid place-items-center text-xs uppercase tracking-wider text-muted-foreground">
            {item.file_type}
          </div>
        )}
      </button>
      <div className="absolute inset-x-0 bottom-0 p-1 bg-gradient-to-t from-background/80 to-transparent text-[10px] truncate px-1.5">
        {item.file_name}
      </div>
      <Button
        size="icon"
        variant="destructive"
        className="absolute top-1 right-1 h-6 w-6 opacity-0 group-hover:opacity-100 transition"
        onClick={onRemove}
        aria-label="Delete evidence"
      >
        <Trash2 className="h-3 w-3" />
      </Button>
    </div>
  );
}
