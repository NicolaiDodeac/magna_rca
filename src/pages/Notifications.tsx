import { Link } from "react-router-dom";
import { AppShell } from "@/components/shared/AppShell";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { useNotifications } from "@/hooks/useNotifications";
import { ageLabel } from "@/lib/dateUtils";
import { cn } from "@/lib/utils";

export default function Notifications() {
  const { data = [], markRead, markAllRead, isLoading } = useNotifications();
  return (
    <AppShell>
      <div className="container py-6 max-w-3xl">
        <PageHeader
          title="Notifications"
          actions={<Button variant="outline" onClick={markAllRead}>Mark all as read</Button>}
        />
        {isLoading ? <p className="text-muted-foreground text-sm">Loading…</p> : (
          <ul className="rounded-lg border bg-card divide-y">
            {data.length === 0 && <li className="p-6 text-center text-sm text-muted-foreground">No notifications yet</li>}
            {data.map((n) => (
              <li key={n.id} className={cn("p-3 text-sm flex items-center gap-3", !n.read_at && "bg-accent/40")}>
                <span className={cn("h-2 w-2 rounded-full shrink-0", n.read_at ? "bg-muted-foreground/40" : "bg-primary")} />
                <div className="flex-1 min-w-0">
                  <div className="truncate">{n.message}</div>
                  <div className="text-xs text-muted-foreground">{ageLabel(n.created_at)}</div>
                </div>
                {n.rca_id && <Link to={`/rca/${n.rca_id}`} className="text-xs text-primary hover:underline" onClick={() => markRead(n.id)}>Open</Link>}
                {!n.read_at && <Button variant="ghost" size="sm" onClick={() => markRead(n.id)}>Mark read</Button>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </AppShell>
  );
}
