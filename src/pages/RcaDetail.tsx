import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, Download, ExternalLink, Loader2, Trash2 } from "lucide-react";
import { AppShell } from "@/components/shared/AppShell";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { rcaService, type Rca, type WhyEntry } from "@/services/rcaService";
import { useAuth } from "@/hooks/useAuth";
import { ageLabel, formatDateTime } from "@/lib/dateUtils";
import { canChangeStatus, canDeleteRca, canEditRca, nextStatus, statusLabel } from "@/lib/permissions";
import { toast } from "sonner";
import type { Database } from "@/integrations/supabase/types";
import { exportRcaPdf } from "@/services/pdfExport";
import { supabaseStorageProvider } from "@/services/storage/StorageProvider";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";

type Evidence = Database["public"]["Tables"]["evidence"]["Row"];
type Audit = Database["public"]["Tables"]["audit_log"]["Row"];

export default function RcaDetail() {
  const { id } = useParams<{ id: string }>();
  const { user, role } = useAuth();
  const navigate = useNavigate();
  const [rca, setRca] = useState<Rca | null>(null);
  const [whys, setWhys] = useState<WhyEntry[]>([]);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [r, w, e, a] = await Promise.all([
        rcaService.getById(id),
        rcaService.getWhys(id),
        rcaService.getEvidence(id),
        rcaService.getAuditLog(id),
      ]);
      setRca(r);
      // hide empty whys on the submitted detail view
      setWhys((w ?? []).filter((x) => (x.text ?? "").trim().length > 0));
      setEvidence(e);
      setAudit(a);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load(); /* eslint-disable-next-line */
  }, [id]);

  if (loading || !rca) {
    return (
      <AppShell>
        <div className="container py-12 grid place-items-center">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      </AppShell>
    );
  }

  const editable = canEditRca({
    role, reportedBy: rca.reported_by, assignedPl: rca.assigned_pl,
    status: rca.status, isDraft: rca.is_draft, userId: user?.id ?? null,
  });
  const canStatus = canChangeStatus({ role, assignedPl: rca.assigned_pl, userId: user?.id ?? null });
  const next = nextStatus(rca.status);

  const advance = async () => {
    if (!next) return;
    try {
      await rcaService.setStatus(rca.id, next);
      toast.success(`Status → ${statusLabel(next)}`);
      load();
    } catch (err) { toast.error((err as Error).message); }
  };

  const toggleVerification = async (v: boolean) => {
    try { await rcaService.setVerificationCompleted(rca.id, v); load(); }
    catch (err) { toast.error((err as Error).message); }
  };

  const remove = async () => {
    if (!confirm("Delete this RCA permanently?")) return;
    try { await rcaService.remove(rca.id); navigate("/"); }
    catch (err) { toast.error((err as Error).message); }
  };

  const generalEvidence = evidence.filter((e) => e.section === "general" || !e.why_id);
  const evidenceByWhy = (whyId: string | null) => evidence.filter((e) => e.why_id === whyId);

  return (
    <AppShell>
      <div className="container py-6 max-w-5xl">
        <PageHeader
          title={rca.title}
          actions={
            <>
              <Button variant="outline" onClick={() => exportRcaPdf({ rca, whys, evidence, audit })}>
                <Download className="h-4 w-4 mr-1" /> PDF
              </Button>
              {editable && (
                <Button variant="outline" onClick={() => navigate(`/rca/${rca.id}/edit`)}>Edit</Button>
              )}
              {canDeleteRca(role) && (
                <Button variant="destructive" size="icon" onClick={remove}><Trash2 className="h-4 w-4" /></Button>
              )}
            </>
          }
        />

        <div className="rounded-lg border bg-card p-4 mb-4 shadow-elev-sm">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-mono text-xs text-muted-foreground">{rca.rca_code}</span>
            <StatusBadge status={rca.status} />
            <span className="text-muted-foreground">·</span>
            <span>{rca.line || "—"}{rca.machine ? ` / ${rca.machine}` : ""}</span>
            <span className="text-muted-foreground">·</span>
            <span className="text-muted-foreground">{ageLabel(rca.created_at)}</span>
            <span className="flex-1" />
            {canStatus && next && (
              <Button size="sm" onClick={advance}>Move to {statusLabel(next)}</Button>
            )}
          </div>
          {canStatus && (
            <div className="mt-3 flex items-center gap-2 text-sm">
              <Switch checked={rca.verification_completed} onCheckedChange={toggleVerification} id="ver" />
              <label htmlFor="ver" className="text-muted-foreground">
                <CheckCircle2 className="h-4 w-4 inline mr-1" />
                Verification completed
              </label>
            </div>
          )}
        </div>

        <Tabs defaultValue="overview">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="whys">5 Whys & Evidence</TabsTrigger>
            <TabsTrigger value="audit">Audit</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-4 mt-4">
            <Section title="Description">{rca.description}</Section>
            <Section title="Detection method">{rca.detection_method}</Section>
            <Section title="Immediate action">{rca.immediate_action}</Section>
            <Section title="Corrective action">{rca.corrective_action}</Section>
            <Section title="Verification plan">{rca.verification_plan}</Section>
            {generalEvidence.length > 0 && (
              <div className="rounded-md border bg-card p-4">
                <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">General / Corrective evidence</div>
                <EvidenceGrid items={generalEvidence} />
              </div>
            )}
          </TabsContent>

          <TabsContent value="whys" className="mt-4">
            {whys.length === 0 ? (
              <p className="text-sm text-muted-foreground">No Whys recorded.</p>
            ) : (
              <Accordion type="multiple" defaultValue={whys.map((w) => `w${w.step_number}`)} className="rounded-md border bg-card">
                {whys.map((w) => {
                  const items = evidenceByWhy(w.id);
                  return (
                    <AccordionItem key={w.id} value={`w${w.step_number}`}>
                      <AccordionTrigger className="px-3">
                        <span className="flex items-center gap-2">
                          <span className="font-semibold">Why #{w.step_number}</span>
                          <span className="text-xs text-muted-foreground">
                            {items.length > 0 ? `· ${items.length} evidence file${items.length === 1 ? "" : "s"}` : ""}
                          </span>
                        </span>
                      </AccordionTrigger>
                      <AccordionContent className="px-3 space-y-3">
                        <p className="text-sm whitespace-pre-wrap">{w.text}</p>
                        {items.length > 0 && <EvidenceGrid items={items} />}
                      </AccordionContent>
                    </AccordionItem>
                  );
                })}
              </Accordion>
            )}
          </TabsContent>

          <TabsContent value="audit" className="mt-4">
            <ul className="rounded-md border bg-card divide-y">
              {audit.length === 0 && <li className="p-3 text-sm text-muted-foreground">No activity yet</li>}
              {audit.map((a) => (
                <li key={a.id} className="p-3 text-sm flex items-center gap-3">
                  <span className="text-xs text-muted-foreground w-32 shrink-0">{formatDateTime(a.created_at)}</span>
                  <span className="font-medium">{a.action}</span>
                  {a.from_value && <span className="text-muted-foreground text-xs">{a.from_value} → {a.to_value}</span>}
                </li>
              ))}
            </ul>
          </TabsContent>
        </Tabs>
      </div>
    </AppShell>
  );
}

function Section({ title, children }: { title: string; children?: string | null }) {
  return (
    <div className="rounded-md border bg-card p-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">{title}</div>
      <div className="text-sm whitespace-pre-wrap">{children || <span className="text-muted-foreground">—</span>}</div>
    </div>
  );
}

function EvidenceGrid({ items }: { items: Evidence[] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
      {items.map((e) => <EvidenceCard key={e.id} item={e} />)}
    </div>
  );
}

function EvidenceCard({ item }: { item: Evidence }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    supabase.storage.from("rca-evidence").createSignedUrl(item.storage_path, 60 * 30)
      .then(({ data }) => { if (alive && data) setUrl(data.signedUrl); });
    return () => { alive = false; };
  }, [item.storage_path]);

  const open = async () => {
    try {
      const u = url ?? await supabaseStorageProvider.getSignedUrl(item.storage_path);
      window.open(u, "_blank");
    } catch (err) { toast.error((err as Error).message); }
  };

  return (
    <button
      onClick={open}
      className="group relative rounded-md border bg-muted/40 overflow-hidden aspect-square text-left hover:bg-accent/40 transition"
    >
      {item.file_type === "image" && url ? (
        <img src={url} alt={item.file_name} loading="lazy" className="w-full h-full object-cover" />
      ) : item.file_type === "video" && url ? (
        <video src={url} className="w-full h-full object-cover" muted preload="metadata" />
      ) : (
        <div className="w-full h-full grid place-items-center text-xs uppercase tracking-wider text-muted-foreground">
          {item.file_type}
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 p-1 bg-gradient-to-t from-background/90 to-transparent text-[10px] truncate px-1.5 flex items-center gap-1">
        <ExternalLink className="h-3 w-3 shrink-0" />
        <span className="truncate">{item.file_name}</span>
      </div>
    </button>
  );
}
