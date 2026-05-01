import { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import type { Database } from "@/integrations/supabase/types";

type Role = Database["public"]["Enums"]["app_role"];

export function RoleGuard({
  children, roles, fallback = "/login",
}: { children: ReactNode; roles?: Role[]; fallback?: string }) {
  const { user, role, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen grid place-items-center bg-background text-muted-foreground text-sm">
        Loading…
      </div>
    );
  }

  if (!user) return <Navigate to={fallback} state={{ from: location }} replace />;
  if (roles && role && !roles.includes(role)) return <Navigate to="/" replace />;

  return <>{children}</>;
}
