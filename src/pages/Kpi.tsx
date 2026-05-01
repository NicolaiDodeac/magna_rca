import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/shared/AppShell";
import { PageHeader } from "@/components/shared/PageHeader";
import { rcaService } from "@/services/rcaService";
import { ageDays } from "@/lib/dateUtils";

const STATUS_COLORS: Record<string, string> = {
  open: "hsl(var(--status-open))",
  in_review: "hsl(var(--status-progress))",
  waiting_verification: "hsl(var(--status-validation))",
  closed: "hsl(var(--status-closed))",
};

export default function Kpi() {
  const { data: rcas = [] } = useQuery({ queryKey: ["rcas"], queryFn: rcaService.listMy });
  const submitted = useMemo(() => rcas.filter((r) => !r.is_draft), [rcas]);

  const perLine = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of submitted) map.set(r.line || "—", (map.get(r.line || "—") ?? 0) + 1);
    return Array.from(map, ([line, count]) => ({ line, count })).sort((a, b) => b.count - a.count).slice(0, 12);
  }, [submitted]);

  const statusDist = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of submitted) map.set(r.status, (map.get(r.status) ?? 0) + 1);
    return Array.from(map, ([name, value]) => ({ name, value }));
  }, [submitted]);

  const avgClosure = useMemo(() => {
    const closed = submitted.filter((r) => r.closed_at);
    if (!closed.length) return "—";
    const sum = closed.reduce((acc, r) => acc + (ageDays(new Date(r.created_at)) - ageDays(new Date(r.closed_at!))), 0);
    return `${Math.max(0, Math.round(sum / closed.length))}d`;
  }, [submitted]);

  return (
    <AppShell>
      <div className="container py-6">
        <PageHeader title="KPIs" description="Operational health of RCA tracking." />

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          <Card label="Total RCAs">{submitted.length}</Card>
          <Card label="Open">{submitted.filter((r) => r.status !== "closed").length}</Card>
          <Card label="Closed">{submitted.filter((r) => r.status === "closed").length}</Card>
          <Card label="Avg closure">{avgClosure}</Card>
        </div>

        <div className="grid lg:grid-cols-2 gap-4">
          <div className="rounded-lg border bg-card p-4">
            <h3 className="text-sm font-medium mb-3">RCAs per line</h3>
            <div className="h-72">
              <ResponsiveContainer>
                <BarChart data={perLine}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="line" stroke="hsl(var(--muted-foreground))" fontSize={11} />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} allowDecimals={false} />
                  <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
                  <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-lg border bg-card p-4">
            <h3 className="text-sm font-medium mb-3">Status distribution</h3>
            <div className="h-72">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={statusDist} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90} paddingAngle={2}>
                    {statusDist.map((s) => <Cell key={s.name} fill={STATUS_COLORS[s.name] ?? "hsl(var(--muted))"} />)}
                  </Pie>
                  <Legend />
                  <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function Card({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{children}</div>
    </div>
  );
}
