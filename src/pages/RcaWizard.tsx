import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, Check, Loader2 } from "lucide-react";
import { AppShell } from "@/components/shared/AppShell";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { rcaService, type Rca, type WhyEntry } from "@/services/rcaService";
import { useAuth } from "@/hooks/useAuth";
import { fullRcaSchema, type FullRcaValues, buildAutoTitle } from "@/lib/schemas";
import { useDraftAutosave } from "@/hooks/useDraftAutosave";
import { EvidenceUploader } from "@/components/rca/EvidenceUploader";
import { whySection } from "@/lib/storagePath";
import { toast } from "sonner";

const STEPS = [
  "Incident",
  "Description",
  "Immediate action",
  "5 Whys",
  "Corrective & verification",
] as const;

const EMPTY: FullRcaValues = {
  title: "",
  occurred_at: new Date().toISOString().slice(0, 16),
  line: "",
  machine: "",
  detection_method: "",
  description: "",
  immediate_action: "",
  whys: ["", "", "", "", ""],
  corrective_action: "",
  verification_plan: "",
};

export default function RcaWizard() {
  const { id: paramId } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [rca, setRca] = useState<Rca | null>(null);
  const [whys, setWhys] = useState<WhyEntry[]>([]);
  const [bootstrapping, setBootstrapping] = useState(true);

  const form = useForm<FullRcaValues>({
    resolver: zodResolver(fullRcaSchema),
    mode: "onChange",
    defaultValues: EMPTY,
  });

  // Bootstrap: load existing draft or create one
  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        let working = paramId ? await rcaService.getById(paramId) : null;
        if (!working) {
          working = await rcaService.createDraft(user.id);
          navigate(`/rca/${working.id}/edit`, { replace: true });
        }
        setRca(working);
        const ws = await rcaService.getWhys(working.id);
        setWhys(ws);
        form.reset({
          title: working.title && working.title !== "Untitled RCA" ? working.title : "",
          occurred_at: working.occurred_at?.slice(0, 16) || new Date().toISOString().slice(0, 16),
          line: working.line || "",
          machine: working.machine || "",
          detection_method: working.detection_method || "",
          description: working.description || "",
          immediate_action: working.immediate_action || "",
          whys: [1, 2, 3, 4, 5].map((n) => ws.find((w) => w.step_number === n)?.text ?? "") as FullRcaValues["whys"],
          corrective_action: working.corrective_action || "",
          verification_plan: working.verification_plan || "",
        });
      } catch (err) {
        toast.error((err as Error).message);
      } finally {
        setBootstrapping(false);
      }
    })();
    // eslint-disable-next-line
  }, [user, paramId]);

  const watched = form.watch();
  const debouncedSave = useMemo(
    () => async (values: FullRcaValues) => {
      if (!rca) return;
      await rcaService.update(rca.id, {
        title: (values.title || "").trim() || "Draft RCA", // resolved on submit
        occurred_at: values.occurred_at ? new Date(values.occurred_at).toISOString() : null,
        line: values.line || null,
        machine: values.machine || null,
        detection_method: values.detection_method || null,
        description: values.description || null,
        immediate_action: values.immediate_action || null,
        corrective_action: values.corrective_action || null,
        verification_plan: values.verification_plan || null,
      });
      // sync whys: upsert non-empty, delete empty (drafts only)
      for (let i = 0; i < 5; i++) {
        const txt = String(values.whys[i] ?? "").trim();
        if (txt) await rcaService.upsertWhy(rca.id, i + 1, txt);
      }
      const fresh = await rcaService.getWhys(rca.id);
      setWhys(fresh);
    },
    [rca]
  );

  useDraftAutosave(watched, debouncedSave, 4000);

  const next = async () => {
    const fields = STEP_FIELDS[step] as (keyof FullRcaValues)[];
    const ok = await form.trigger(fields as never);
    if (!ok) return;
    if (rca) await debouncedSave(form.getValues());
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  const prev = () => setStep((s) => Math.max(0, s - 1));

  const submit = async () => {
    if (!rca) return;
    const ok = await form.trigger();
    if (!ok) {
      toast.error("Please fix validation errors before submitting");
      return;
    }
    try {
      const values = form.getValues();
      await debouncedSave(values);

      // Resolve final title
      const finalTitle = buildAutoTitle({
        title: values.title,
        line: values.line,
        machine: values.machine,
        description: values.description,
      });
      await rcaService.update(rca.id, { title: finalTitle });

      // Remove any blank Why rows (e.g. created earlier) before submission
      for (let i = 0; i < 5; i++) {
        const txt = String(values.whys[i] ?? "").trim();
        if (!txt) await rcaService.deleteWhy(rca.id, i + 1);
      }

      await rcaService.submit(rca.id);
      toast.success("RCA submitted");
      navigate(`/rca/${rca.id}`);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  // Ensure a Why row exists when the user focuses that field, so evidence
  // can be attached immediately even before they save.
  const ensureWhyRow = async (stepNumber: number) => {
    if (!rca) return;
    const existing = whys.find((w) => w.step_number === stepNumber);
    if (existing) return;
    try {
      await rcaService.ensureWhy(rca.id, stepNumber);
      const fresh = await rcaService.getWhys(rca.id);
      setWhys(fresh);
    } catch {
      /* ignore */
    }
  };

  if (bootstrapping || !rca) {
    return (
      <AppShell>
        <div className="container py-12 grid place-items-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="container py-6 max-w-3xl">
        <PageHeader
          title="New RCA"
          description={
            (
              <>
                <span className="font-mono text-xs">{rca.rca_code}</span> · drafts auto-save every few seconds
              </>
            ) as never as string
          }
        />

        <div className="mb-6">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-2">
            <span>
              Step {step + 1} of {STEPS.length} · {STEPS[step]}
            </span>
            <span>{Math.round(((step + 1) / STEPS.length) * 100)}%</span>
          </div>
          <Progress value={((step + 1) / STEPS.length) * 100} />
        </div>

        <div className="rounded-lg border bg-card p-5 shadow-elev-sm space-y-5">
          {step === 0 && (
            <div className="grid gap-4">
              <Field label="Title (optional — auto-generated if blank)" error={form.formState.errors.title?.message as string | undefined}>
                <Input {...form.register("title")} placeholder="Auto: Line — Machine — Problem" />
              </Field>
              <Field label="Occurred at" error={form.formState.errors.occurred_at?.message}>
                <Input type="datetime-local" {...form.register("occurred_at")} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Line" error={form.formState.errors.line?.message}>
                  <Input {...form.register("line")} placeholder="e.g. Line 3" />
                </Field>
                <Field label="Machine" error={form.formState.errors.machine?.message}>
                  <Input {...form.register("machine")} placeholder="e.g. CR-STM-04" />
                </Field>
              </div>
              <Field label="Detection method" error={form.formState.errors.detection_method?.message}>
                <Input {...form.register("detection_method")} placeholder="Operator alarm, QC inspection, …" />
              </Field>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3">
              <Field label="Problem description" error={form.formState.errors.description?.message}>
                <Textarea
                  rows={6}
                  {...form.register("description")}
                  placeholder="What happened? When? Impact on the line?"
                />
              </Field>
              <div>
                <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-2 block">
                  Supporting evidence
                </Label>
                <EvidenceUploader rcaId={rca.id} rcaCode={rca.rca_code!} section="General" />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <Field label="Immediate action taken" error={form.formState.errors.immediate_action?.message}>
                <Textarea
                  rows={5}
                  {...form.register("immediate_action")}
                  placeholder="Actions taken to contain the issue and resume production."
                />
              </Field>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Why #1 is required. Why #2–#5 are optional — fill what's relevant. Each Why has its own evidence area.
              </p>
              {[0, 1, 2, 3, 4].map((i) => {
                const why = whys.find((w) => w.step_number === i + 1);
                const required = i === 0;
                return (
                  <div key={i} className="rounded-md border p-3 bg-card">
                    <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-1.5 block">
                      Why {i + 1} {required ? <span className="text-destructive">*</span> : <span className="text-muted-foreground/70">(optional)</span>}
                    </Label>
                    <Textarea
                      rows={3}
                      placeholder={required ? "Why did the problem occur?" : "Why did that happen? (optional)"}
                      {...form.register(`whys.${i}` as const, {
                        onBlur: () => {
                          const v = String(form.getValues(`whys.${i}` as const) ?? "").trim();
                          if (v && rca) {
                            rcaService.upsertWhy(rca.id, i + 1, v).then(() => {
                              rcaService.getWhys(rca.id).then(setWhys);
                            });
                          }
                        },
                      })}
                      onFocus={() => ensureWhyRow(i + 1)}
                    />
                    {form.formState.errors.whys?.[i]?.message && (
                      <p className="mt-1 text-xs text-destructive">
                        {form.formState.errors.whys[i]!.message as string}
                      </p>
                    )}
                    <div className="mt-3">
                      <EvidenceUploader
                        rcaId={rca.id}
                        rcaCode={rca.rca_code!}
                        section={whySection(i + 1)}
                        whyId={why?.id ?? null}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {step === 4 && (
            <div className="grid gap-4">
              <Field label="Corrective action (optional)" error={form.formState.errors.corrective_action?.message as string | undefined}>
                <Textarea
                  rows={5}
                  {...form.register("corrective_action")}
                  placeholder="How will the root cause be permanently addressed? (optional)"
                />
              </Field>
              <div>
                <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-2 block">
                  Corrective action evidence
                </Label>
                <EvidenceUploader rcaId={rca.id} rcaCode={rca.rca_code!} section="General" />
              </div>
              <Field label="Verification plan (optional)" error={form.formState.errors.verification_plan?.message as string | undefined}>
                <Textarea
                  rows={4}
                  {...form.register("verification_plan")}
                  placeholder="How will we verify the fix works (metrics, audits, time window)? (optional)"
                />
              </Field>
            </div>
          )}
        </div>

        <div className="mt-5 flex items-center justify-between">
          <Button variant="ghost" onClick={prev} disabled={step === 0}>
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
          {step < STEPS.length - 1 ? (
            <Button onClick={next}>
              Next <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          ) : (
            <Button onClick={submit}>
              <Check className="h-4 w-4 mr-1" /> Submit RCA
            </Button>
          )}
        </div>
      </div>
    </AppShell>
  );
}

const STEP_FIELDS: Array<readonly (keyof FullRcaValues)[]> = [
  ["title", "occurred_at", "line", "machine", "detection_method"],
  ["description"],
  ["immediate_action"],
  ["whys"],
  ["corrective_action", "verification_plan"],
];

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs uppercase tracking-wider text-muted-foreground">{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
