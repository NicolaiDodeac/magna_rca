import { useEffect, useState } from "react";
import { AppShell } from "@/components/shared/AppShell";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import type { Database } from "@/integrations/supabase/types";
import { Trash2 } from "lucide-react";

type Profile = Database["public"]["Tables"]["profiles"]["Row"] & { roles?: string[] };
type Mapping = Database["public"]["Tables"]["line_pl_mapping"]["Row"];
type Role = Database["public"]["Enums"]["app_role"];

export default function Admin() {
  return (
    <AppShell>
      <div className="container py-6 max-w-5xl">
        <PageHeader title="Admin" description="Manage users and line assignments." />
        <Tabs defaultValue="users">
          <TabsList>
            <TabsTrigger value="users">Users & roles</TabsTrigger>
            <TabsTrigger value="mapping">Line → PL mapping</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>
          <TabsContent value="users" className="mt-4"><UsersPanel /></TabsContent>
          <TabsContent value="mapping" className="mt-4"><MappingPanel /></TabsContent>
          <TabsContent value="settings" className="mt-4"><SettingsPanel /></TabsContent>
        </Tabs>
      </div>
    </AppShell>
  );
}

function UsersPanel() {
  const [users, setUsers] = useState<Profile[]>([]);
  const load = async () => {
    const { data: profiles } = await supabase.from("profiles").select("*").order("created_at");
    const { data: roles } = await supabase.from("user_roles").select("user_id, role");
    const byUser = new Map<string, string[]>();
    (roles ?? []).forEach((r) => {
      const arr = byUser.get(r.user_id) ?? [];
      arr.push(r.role);
      byUser.set(r.user_id, arr);
    });
    setUsers((profiles ?? []).map((p) => ({ ...p, roles: byUser.get(p.id) ?? [] })));
  };
  useEffect(() => { load(); }, []);

  const setRole = async (userId: string, role: Role) => {
    await supabase.from("user_roles").delete().eq("user_id", userId);
    const { error } = await supabase.from("user_roles").insert({ user_id: userId, role });
    if (error) toast.error(error.message); else { toast.success("Role updated"); load(); }
  };

  return (
    <div className="rounded-lg border bg-card divide-y">
      <div className="p-3 text-sm text-muted-foreground">
        New users sign up via the standard sign-in page or are invited externally; assign their role here.
      </div>
      {users.map((u) => (
        <div key={u.id} className="p-3 flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium truncate">{u.full_name || u.email}</div>
            <div className="text-xs text-muted-foreground">{u.email}</div>
          </div>
          <Select value={u.roles?.[0] ?? "technician"} onValueChange={(v) => setRole(u.id, v as Role)}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="technician">Technician</SelectItem>
              <SelectItem value="production_lead">Production Lead</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
            </SelectContent>
          </Select>
        </div>
      ))}
    </div>
  );
}

function MappingPanel() {
  const [rows, setRows] = useState<Mapping[]>([]);
  const [allUsers, setAllUsers] = useState<Profile[]>([]);
  const [pls, setPls] = useState<Profile[]>([]);
  const [line, setLine] = useState("");
  const [pl, setPl] = useState<string>("");

  const load = async () => {
    const [{ data: m }, { data: pr }, { data: roles }] = await Promise.all([
      supabase.from("line_pl_mapping").select("*").order("line"),
      supabase.from("profiles").select("*").order("full_name"),
      supabase.from("user_roles").select("user_id, role").eq("role", "production_lead"),
    ]);
    setRows(m ?? []);
    setAllUsers(pr ?? []);
    const plIds = new Set((roles ?? []).map((r) => r.user_id));
    setPls((pr ?? []).filter((p) => plIds.has(p.id)));
  };
  useEffect(() => { load(); }, []);

  const add = async () => {
    if (!line.trim() || !pl) return;
    const { error } = await supabase.from("line_pl_mapping").insert({ line: line.trim(), pl_user_id: pl });
    if (error) toast.error(error.message); else { setLine(""); setPl(""); load(); }
  };
  const remove = async (id: string) => {
    await supabase.from("line_pl_mapping").delete().eq("id", id); load();
  };

  return (
    <div className="rounded-lg border bg-card">
      <div className="p-3 flex flex-wrap items-end gap-2 border-b">
        <div className="flex-1 min-w-32">
          <label className="text-xs uppercase text-muted-foreground">Line</label>
          <Input value={line} onChange={(e) => setLine(e.target.value)} placeholder="Line 3" />
        </div>
        <div className="flex-1 min-w-44">
          <label className="text-xs uppercase text-muted-foreground">Production Lead</label>
          <Select value={pl} onValueChange={setPl}>
            <SelectTrigger><SelectValue placeholder={pls.length ? "Select PL" : "No production leads available"} /></SelectTrigger>
            <SelectContent>
              {pls.map((u) => <SelectItem key={u.id} value={u.id}>{u.full_name || u.email}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <Button onClick={add} disabled={!pls.length}>Add</Button>
      </div>
      {!pls.length && (
        <div className="px-3 py-2 text-xs text-muted-foreground border-b">
          Assign the Production Lead role in the Users tab to make a user selectable here.
        </div>
      )}
      <ul className="divide-y">
        {rows.length === 0 && <li className="p-3 text-sm text-muted-foreground">No mappings yet.</li>}
        {rows.map((r) => {
          const u = allUsers.find((x) => x.id === r.pl_user_id);
          return (
            <li key={r.id} className="p-3 flex items-center gap-3 text-sm">
              <span className="font-mono text-xs w-32 shrink-0">{r.line}</span>
              <span className="flex-1 truncate">{u?.full_name || u?.email || r.pl_user_id}</span>
              <Button variant="ghost" size="icon" onClick={() => remove(r.id)}><Trash2 className="h-4 w-4" /></Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SettingsPanel() {
  const [days, setDays] = useState(7);
  useEffect(() => {
    supabase.from("app_settings").select("overdue_days_threshold").eq("id", 1).maybeSingle()
      .then(({ data }) => { if (data) setDays(data.overdue_days_threshold); });
  }, []);
  const save = async () => {
    const { error } = await supabase.from("app_settings").update({ overdue_days_threshold: days, updated_at: new Date().toISOString() }).eq("id", 1);
    if (error) toast.error(error.message); else toast.success("Settings saved");
  };
  return (
    <div className="rounded-lg border bg-card p-4 max-w-md">
      <label className="text-xs uppercase tracking-wider text-muted-foreground">Overdue threshold (days)</label>
      <div className="flex gap-2 mt-1">
        <Input type="number" min={1} max={60} value={days} onChange={(e) => setDays(Number(e.target.value))} />
        <Button onClick={save}>Save</Button>
      </div>
    </div>
  );
}
