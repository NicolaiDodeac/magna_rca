import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock, Plus, Wrench } from "lucide-react";
import { AppShell } from "@/components/shared/AppShell";
import { PageHeader } from "@/components/shared/PageHeader";
import { KpiTile } from "@/components/shared/KpiTile";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { rcaService } from "@/services/rcaService";
import { useAuth } from "@/hooks/useAuth";
import { ageDays, ageLabel, ageTone, formatDateTime } from "@/lib/dateUtils";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Tab = "all" | "mine" | "open" | "in_review" | "waiting_verification" | "closed" | "overdue";

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>("all");
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [lineFilter, setLineFilter] = useState<string>("all");

  const { data: rcas = [], isLoading } = useQuery({
    queryKey: ["rcas"],
    queryFn: () => rcaService.listMy(),
  });

  const visible = useMemo(() => rcas.filter((r) => !r.is_draft), [rcas]);

  const lines = useMemo(() => {
    const set = new Set(visible.map((r) => r.line).filter(Boolean) as string[]);
    return Array.from(set).sort();
  }, [visible]);

  const filtered = useMemo(() => {
    return visible.filter((r) => {
      if (lineFilter !== "all" && r.line !== lineFilter) return false;
      if (search && !(`${r.rca_code} ${r.title}`.toLowerCase().includes(search.toLowerCase()))) return false;
      const overdue = r.status !== "closed" && ageDays(r.created_at) > 7;
      switch (tab) {
        case "mine": return r.reported_by === user?.id || r.assigned_pl === user?.id;
        case "open": return r.status === "open";
        case "in_review": return r.status === "in_review";
        case "waiting_verification": return r.status === "waiting_verification";
        case "closed": return r.status === "closed";
        case "overdue": return overdue;
        default: return true;
      }
    });
  }, [visible, tab, search, lineFilter, user]);

  const drafts = useMemo(() => rcas.filter((r) => r.is_draft && r.reported_by === user?.id), [rcas, user]);

  const kpis = useMemo(() => {
    const open = visible.filter((r) => r.status !== "closed").length;
    const overdue = visible.filter((r) => r.status !== "closed" && ageDays(r.created_at) > 7).length;
    const closed30 = visible.filter((r) => r.closed_at && ageDays(r.closed_at) <= 30);
    const avgClosure = (() => {
      const closed = visible.filter((r) => r.closed_at);
      if (!closed.length) return "—";
      const sum = closed.reduce((acc, r) => acc + ageDays(new Date(r.created_at)) - ageDays(new Date(r.closed_at!)), 0);
      return `${Math.max(0, Math.round(sum / closed.length))}d`;
    })();
    return { open, overdue, avgClosure, closed30: closed30.length };
  }, [visible]);

  return (
    <AppShell>
      <div className="container py-6">
        <PageHeader
          title="Issues"
          description="Open and historical Root Cause Analyses across your assigned lines."
          actions={
            <Button onClick={() => navigate("/rca/new")}>
              <Plus className="h-4 w-4 mr-1" /> Raise RCA
            </Button>
          }
        />

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          <KpiTile label="Open" value={kpis.open} icon={Wrench} tone="open" />
          <KpiTile label="Overdue" value={kpis.overdue} icon={AlertTriangle} tone="overdue" />
          <KpiTile label="Avg closure (30d)" value={kpis.avgClosure} icon={Clock} tone="progress" />
          <KpiTile label="Closed (30d)" value={kpis.closed30} icon={CheckCircle2} tone="closed" />
        </div>

        <div className="rounded-lg border bg-card p-3 md:p-4 shadow-elev-sm">
          <div className="flex flex-col md:flex-row gap-2 md:items-center mb-3">
            <Input
              placeholder="Search code or title…"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setParams(p => { if (e.target.value) p.set("q", e.target.value); else p.delete("q"); return p; }); }}
              className="md:max-w-xs"
            />
            <Select value={lineFilter} onValueChange={setLineFilter}>
              <SelectTrigger className="md:w-44"><SelectValue placeholder="All lines" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All lines</SelectItem>
                {lines.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
            <TabsList className="flex flex-wrap h-auto gap-1 bg-transparent p-0">
              <TabsTrigger value="all" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground rounded-full">
                All ({visible.length})
              </TabsTrigger>
              <TabsTrigger value="mine" className="rounded-full">My RCAs</TabsTrigger>
              <TabsTrigger value="open" className="rounded-full">Open</TabsTrigger>
              <TabsTrigger value="in_review" className="rounded-full">In Progress</TabsTrigger>
              <TabsTrigger value="waiting_verification" className="rounded-full">For Validation</TabsTrigger>
              <TabsTrigger value="closed" className="rounded-full">Closed</TabsTrigger>
              <TabsTrigger value="overdue" className="rounded-full text-status-overdue">Overdue</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="mt-4 flex flex-col gap-2">
            {drafts.length > 0 && tab === "all" && (
              <div className="rounded-md border border-dashed p-3">
                <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
                  My drafts ({drafts.length})
                </div>
                <div className="flex flex-col gap-1.5">
                  {drafts.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => navigate(`/rca/${d.id}/edit`)}
                      className="text-left text-sm rounded-md px-3 py-2 hover:bg-accent flex items-center justify-between"
                    >
                      <span className="truncate"><span className="font-mono text-muted-foreground mr-2">{d.rca_code}</span>{d.title}</span>
                      <span className="text-xs text-muted-foreground">{ageLabel(d.created_at)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isLoading ? (
              <div className="text-sm text-muted-foreground py-10 text-center">Loading…</div>
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={Wrench}
                title="No RCAs match"
                description="Try adjusting your filters, or raise a new RCA."
                action={<Button onClick={() => navigate("/rca/new")}><Plus className="h-4 w-4 mr-1" /> Raise RCA</Button>}
              />
            ) : (
              filtered.map((r) => {
                const days = ageDays(r.created_at);
                const tone = ageTone(days);
                const overdue = r.status !== "closed" && days > 7;
                return (
                  <button
                    key={r.id}
                    onClick={() => navigate(`/rca/${r.id}`)}
                    className={cn(
                      "text-left rounded-md border bg-card p-3 hover:bg-accent/40 transition-colors",
                      "border-l-4",
                      tone === "fresh" && "border-l-age-fresh",
                      tone === "warn" && "border-l-age-warn",
                      tone === "late" && "border-l-age-late",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs text-muted-foreground font-mono flex items-center gap-2">
                          <span>{r.rca_code}</span>
                          <span>·</span>
                          <span>{r.line || "—"}</span>
                          {r.machine && <><span>·</span><span>{r.machine}</span></>}
                        </div>
                        <div className="mt-0.5 text-sm font-medium truncate">{r.title}</div>
                        <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                          <StatusBadge status={overdue ? "overdue" : r.status} />
                          <span className="text-xs text-muted-foreground">{formatDateTime(r.created_at)}</span>
                        </div>
                      </div>
                      <div className={cn(
                        "text-xs whitespace-nowrap",
                        tone === "fresh" && "text-age-fresh",
                        tone === "warn" && "text-age-warn",
                        tone === "late" && "text-age-late",
                      )}>
                        {ageLabel(r.created_at)}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
