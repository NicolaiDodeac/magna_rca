import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/shared/ThemeProvider";
import { AuthProvider } from "@/hooks/useAuth";
import { RoleGuard } from "@/components/layout/RoleGuard";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import RcaWizard from "./pages/RcaWizard";
import RcaDetail from "./pages/RcaDetail";
import Kpi from "./pages/Kpi";
import NotificationsPage from "./pages/Notifications";
import Admin from "./pages/Admin";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } },
});

const App = () => (
  <ThemeProvider>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <AuthProvider>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/" element={<RoleGuard><Dashboard /></RoleGuard>} />
              <Route path="/rca/new" element={<RoleGuard><RcaWizard /></RoleGuard>} />
              <Route path="/rca/:id/edit" element={<RoleGuard><RcaWizard /></RoleGuard>} />
              <Route path="/rca/:id" element={<RoleGuard><RcaDetail /></RoleGuard>} />
              <Route path="/kpi" element={<RoleGuard><Kpi /></RoleGuard>} />
              <Route path="/notifications" element={<RoleGuard><NotificationsPage /></RoleGuard>} />
              <Route path="/admin" element={<RoleGuard roles={["admin"]}><Admin /></RoleGuard>} />
              <Route path="/index" element={<Navigate to="/" replace />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </AuthProvider>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  </ThemeProvider>
);

export default App;
