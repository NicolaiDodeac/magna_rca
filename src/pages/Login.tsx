import { FormEvent, useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ThemeToggle } from "@/components/shared/ThemeToggle";
import { toast } from "sonner";

export default function Login() {
  const { user, signIn, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  // After sign-in, the layout redirects on next render; this handles the immediate flow too.
  useEffect(() => {
    if (user) {
      const to = (location.state as { from?: Location })?.from?.pathname || "/";
      navigate(to, { replace: true });
    }
  }, [user, navigate, location]);

  if (!loading && user) return <Navigate to="/" replace />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await signIn(email, password);
    setBusy(false);
    if (error) toast.error(error);
  };

  return (
    <div className="min-h-screen grid place-items-center bg-background relative">
      <div className="absolute top-3 right-3"><ThemeToggle /></div>
      <div className="w-full max-w-sm px-6">
        <div className="text-center mb-8">
          <div className="font-mono text-3xl font-bold text-brand">RCA</div>
          <div className="text-xs uppercase tracking-widest text-muted-foreground mt-1">
            5 Why's Tool · Manufacturing
          </div>
        </div>
        <form onSubmit={onSubmit} className="space-y-4 rounded-lg border bg-card p-6 shadow-elev-md">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email" type="email" autoComplete="email" required
              value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password" type="password" autoComplete="current-password" required
              value={password} onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
          <p className="text-xs text-muted-foreground text-center pt-2">
            Accounts are created by an administrator. Contact your admin for access.
          </p>
        </form>
      </div>
    </div>
  );
}
