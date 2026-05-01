
-- ============ ENUMS ============
CREATE TYPE public.app_role AS ENUM ('technician', 'production_lead', 'admin');
CREATE TYPE public.rca_status AS ENUM ('open', 'in_review', 'waiting_verification', 'closed');
CREATE TYPE public.notification_type AS ENUM ('created', 'status_change', 'overdue', 'assigned');
CREATE TYPE public.evidence_section AS ENUM ('general', 'why');

-- ============ PROFILES ============
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  email TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- ============ USER ROLES ============
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.current_user_has_any_role(_roles public.app_role[])
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = ANY(_roles))
$$;

-- ============ LINE → PL MAPPING ============
CREATE TABLE public.line_pl_mapping (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  line TEXT NOT NULL UNIQUE,
  pl_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.line_pl_mapping ENABLE ROW LEVEL SECURITY;

-- ============ APP SETTINGS ============
CREATE TABLE public.app_settings (
  id INT PRIMARY KEY DEFAULT 1,
  overdue_days_threshold INT NOT NULL DEFAULT 7,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT singleton CHECK (id = 1)
);
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO public.app_settings (id, overdue_days_threshold) VALUES (1, 7);

-- ============ RCAS ============
CREATE TABLE public.rcas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rca_code TEXT UNIQUE,
  title TEXT NOT NULL,
  occurred_at TIMESTAMPTZ,
  line TEXT,
  machine TEXT,
  reported_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  description TEXT,
  detection_method TEXT,
  immediate_action TEXT,
  corrective_action TEXT,
  verification_plan TEXT,
  verification_completed BOOLEAN NOT NULL DEFAULT false,
  status public.rca_status NOT NULL DEFAULT 'open',
  assigned_pl UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  is_draft BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ
);
CREATE INDEX idx_rcas_status ON public.rcas(status);
CREATE INDEX idx_rcas_assigned_pl ON public.rcas(assigned_pl);
CREATE INDEX idx_rcas_reported_by ON public.rcas(reported_by);
CREATE INDEX idx_rcas_line ON public.rcas(line);
ALTER TABLE public.rcas ENABLE ROW LEVEL SECURITY;

-- ============ WHY ENTRIES ============
CREATE TABLE public.why_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rca_id UUID NOT NULL REFERENCES public.rcas(id) ON DELETE CASCADE,
  step_number INT NOT NULL CHECK (step_number BETWEEN 1 AND 5),
  text TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (rca_id, step_number)
);
ALTER TABLE public.why_entries ENABLE ROW LEVEL SECURITY;

-- ============ EVIDENCE ============
CREATE TABLE public.evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rca_id UUID NOT NULL REFERENCES public.rcas(id) ON DELETE CASCADE,
  why_id UUID REFERENCES public.why_entries(id) ON DELETE CASCADE,
  section public.evidence_section NOT NULL DEFAULT 'general',
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  size_bytes BIGINT,
  uploaded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_evidence_rca ON public.evidence(rca_id);
ALTER TABLE public.evidence ENABLE ROW LEVEL SECURITY;

-- ============ AUDIT LOG ============
CREATE TABLE public.audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rca_id UUID NOT NULL REFERENCES public.rcas(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  from_value TEXT,
  to_value TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_rca ON public.audit_log(rca_id);
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- ============ NOTIFICATIONS ============
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rca_id UUID REFERENCES public.rcas(id) ON DELETE CASCADE,
  type public.notification_type NOT NULL,
  message TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user ON public.notifications(user_id, read_at);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;

-- ============ COMMON FUNCTIONS ============
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_rcas_updated BEFORE UPDATE ON public.rcas FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_why_updated BEFORE UPDATE ON public.why_entries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_line_pl_updated BEFORE UPDATE ON public.line_pl_mapping FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ NEW USER → PROFILE + DEFAULT ROLE ============
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email), NEW.email);
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'technician');
  RETURN NEW;
END $$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============ RCA CODE GENERATOR ============
CREATE OR REPLACE FUNCTION public.generate_rca_code()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  candidate TEXT;
  attempts INT := 0;
BEGIN
  IF NEW.rca_code IS NOT NULL THEN RETURN NEW; END IF;
  LOOP
    candidate := 'RCA-' || to_char(now(), 'YYYY-MM-DD-HH24MI');
    IF attempts > 0 THEN
      candidate := candidate || '-' || lpad(attempts::text, 2, '0');
    END IF;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.rcas WHERE rca_code = candidate);
    attempts := attempts + 1;
    IF attempts > 99 THEN RAISE EXCEPTION 'Could not allocate RCA code'; END IF;
  END LOOP;
  NEW.rca_code := candidate;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_rca_code BEFORE INSERT ON public.rcas FOR EACH ROW EXECUTE FUNCTION public.generate_rca_code();

-- ============ AUTO ASSIGN PL ============
CREATE OR REPLACE FUNCTION public.auto_assign_pl()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pl UUID;
BEGIN
  IF NEW.assigned_pl IS NULL AND NEW.line IS NOT NULL THEN
    SELECT pl_user_id INTO pl FROM public.line_pl_mapping WHERE line = NEW.line LIMIT 1;
    IF pl IS NOT NULL THEN NEW.assigned_pl := pl; END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_rca_auto_assign BEFORE INSERT OR UPDATE OF line ON public.rcas
  FOR EACH ROW EXECUTE FUNCTION public.auto_assign_pl();

-- ============ STATUS TRANSITION VALIDATION ============
CREATE OR REPLACE FUNCTION public.validate_status_transition()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.status = NEW.status THEN RETURN NEW; END IF;
  -- valid forward transitions
  IF NOT (
    (OLD.status = 'open' AND NEW.status = 'in_review') OR
    (OLD.status = 'in_review' AND NEW.status = 'waiting_verification') OR
    (OLD.status = 'waiting_verification' AND NEW.status = 'closed') OR
    (public.has_role(auth.uid(), 'admin'))
  ) THEN
    RAISE EXCEPTION 'Invalid status transition: % → %', OLD.status, NEW.status;
  END IF;
  IF NEW.status = 'closed' THEN
    IF NEW.corrective_action IS NULL OR length(trim(NEW.corrective_action)) = 0 THEN
      RAISE EXCEPTION 'Corrective action required to close';
    END IF;
    IF NEW.verification_completed = false THEN
      RAISE EXCEPTION 'Verification must be completed to close';
    END IF;
    NEW.closed_at := now();
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_rca_status_validate BEFORE UPDATE OF status ON public.rcas
  FOR EACH ROW EXECUTE FUNCTION public.validate_status_transition();

-- ============ AUDIT TRIGGER ============
CREATE OR REPLACE FUNCTION public.audit_rca_changes()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.is_draft = false THEN
    INSERT INTO public.audit_log (rca_id, actor_id, action, to_value)
    VALUES (NEW.id, auth.uid(), 'created', NEW.status::text);
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.is_draft = true AND NEW.is_draft = false THEN
      INSERT INTO public.audit_log (rca_id, actor_id, action, to_value)
      VALUES (NEW.id, auth.uid(), 'submitted', NEW.status::text);
    END IF;
    IF OLD.status IS DISTINCT FROM NEW.status THEN
      INSERT INTO public.audit_log (rca_id, actor_id, action, from_value, to_value)
      VALUES (NEW.id, auth.uid(), 'status_change', OLD.status::text, NEW.status::text);
    END IF;
    IF OLD.assigned_pl IS DISTINCT FROM NEW.assigned_pl THEN
      INSERT INTO public.audit_log (rca_id, actor_id, action, from_value, to_value)
      VALUES (NEW.id, auth.uid(), 'assigned', OLD.assigned_pl::text, NEW.assigned_pl::text);
    END IF;
    IF OLD.verification_completed = false AND NEW.verification_completed = true THEN
      INSERT INTO public.audit_log (rca_id, actor_id, action, to_value)
      VALUES (NEW.id, auth.uid(), 'verification_completed', 'true');
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_rca_audit AFTER INSERT OR UPDATE ON public.rcas
  FOR EACH ROW EXECUTE FUNCTION public.audit_rca_changes();

-- ============ NOTIFICATION HELPERS ============
CREATE OR REPLACE FUNCTION public.notify_rca_events()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.is_draft = true AND NEW.is_draft = false AND NEW.assigned_pl IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, rca_id, type, message)
    VALUES (NEW.assigned_pl, NEW.id, 'created', 'New RCA ' || NEW.rca_code || ' assigned to you');
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF NEW.reported_by IS NOT NULL AND NEW.reported_by <> COALESCE(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid) THEN
      INSERT INTO public.notifications (user_id, rca_id, type, message)
      VALUES (NEW.reported_by, NEW.id, 'status_change',
        'RCA ' || NEW.rca_code || ' status changed to ' || NEW.status::text);
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.assigned_pl IS DISTINCT FROM NEW.assigned_pl AND NEW.assigned_pl IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, rca_id, type, message)
    VALUES (NEW.assigned_pl, NEW.id, 'assigned', 'You have been assigned to RCA ' || NEW.rca_code);
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_rca_notify AFTER UPDATE ON public.rcas
  FOR EACH ROW EXECUTE FUNCTION public.notify_rca_events();

-- ============ RLS POLICIES ============
-- profiles: everyone authenticated can read; users update self; admins update any
CREATE POLICY "profiles_select_auth" ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "profiles_update_self" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id);
CREATE POLICY "profiles_admin_all" ON public.profiles FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- user_roles: users see own; admins manage
CREATE POLICY "roles_select_self" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "roles_admin_all" ON public.user_roles FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- line_pl_mapping: all authenticated read; admins manage
CREATE POLICY "line_pl_select" ON public.line_pl_mapping FOR SELECT TO authenticated USING (true);
CREATE POLICY "line_pl_admin" ON public.line_pl_mapping FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- app_settings: all read; admin write
CREATE POLICY "settings_select" ON public.app_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "settings_admin" ON public.app_settings FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- rcas
CREATE POLICY "rcas_select" ON public.rcas FOR SELECT TO authenticated USING (
  reported_by = auth.uid()
  OR assigned_pl = auth.uid()
  OR public.current_user_has_any_role(ARRAY['production_lead','admin']::public.app_role[])
);
CREATE POLICY "rcas_insert" ON public.rcas FOR INSERT TO authenticated WITH CHECK (
  reported_by = auth.uid()
);
CREATE POLICY "rcas_update_own_draft" ON public.rcas FOR UPDATE TO authenticated USING (
  reported_by = auth.uid() AND (is_draft = true OR status = 'open')
) WITH CHECK (reported_by = auth.uid());
CREATE POLICY "rcas_update_pl" ON public.rcas FOR UPDATE TO authenticated USING (
  assigned_pl = auth.uid() OR public.has_role(auth.uid(), 'admin')
);
CREATE POLICY "rcas_delete_admin" ON public.rcas FOR DELETE TO authenticated USING (
  public.has_role(auth.uid(), 'admin')
);

-- why_entries
CREATE POLICY "why_select" ON public.why_entries FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.rcas r WHERE r.id = rca_id AND (
    r.reported_by = auth.uid() OR r.assigned_pl = auth.uid()
    OR public.current_user_has_any_role(ARRAY['production_lead','admin']::public.app_role[])
  ))
);
CREATE POLICY "why_modify" ON public.why_entries FOR ALL TO authenticated USING (
  EXISTS (SELECT 1 FROM public.rcas r WHERE r.id = rca_id AND (
    (r.reported_by = auth.uid() AND (r.is_draft = true OR r.status = 'open'))
    OR r.assigned_pl = auth.uid()
    OR public.has_role(auth.uid(), 'admin')
  ))
) WITH CHECK (
  EXISTS (SELECT 1 FROM public.rcas r WHERE r.id = rca_id AND (
    (r.reported_by = auth.uid() AND (r.is_draft = true OR r.status = 'open'))
    OR r.assigned_pl = auth.uid()
    OR public.has_role(auth.uid(), 'admin')
  ))
);

-- evidence
CREATE POLICY "evidence_select" ON public.evidence FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.rcas r WHERE r.id = rca_id AND (
    r.reported_by = auth.uid() OR r.assigned_pl = auth.uid()
    OR public.current_user_has_any_role(ARRAY['production_lead','admin']::public.app_role[])
  ))
);
CREATE POLICY "evidence_modify" ON public.evidence FOR ALL TO authenticated USING (
  EXISTS (SELECT 1 FROM public.rcas r WHERE r.id = rca_id AND (
    (r.reported_by = auth.uid() AND (r.is_draft = true OR r.status = 'open'))
    OR r.assigned_pl = auth.uid()
    OR public.has_role(auth.uid(), 'admin')
  ))
) WITH CHECK (uploaded_by = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- audit_log: read-only via app; insert via triggers (security definer)
CREATE POLICY "audit_select" ON public.audit_log FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.rcas r WHERE r.id = rca_id AND (
    r.reported_by = auth.uid() OR r.assigned_pl = auth.uid()
    OR public.current_user_has_any_role(ARRAY['production_lead','admin']::public.app_role[])
  ))
);

-- notifications
CREATE POLICY "notif_select_own" ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "notif_update_own" ON public.notifications FOR UPDATE TO authenticated USING (user_id = auth.uid());

-- ============ STORAGE BUCKET ============
INSERT INTO storage.buckets (id, name, public) VALUES ('rca-evidence', 'rca-evidence', false)
  ON CONFLICT (id) DO NOTHING;

-- Storage policies: only access objects under RCA/.../{RCA-CODE}/...
-- Path format: RCA/{YEAR}/{MONTH}/{RCA-CODE}/{section}/{filename}
-- We match by RCA-CODE at index 4 (1-based) of the path.
CREATE POLICY "evidence_storage_select" ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'rca-evidence' AND EXISTS (
    SELECT 1 FROM public.rcas r
    WHERE r.rca_code = (storage.foldername(name))[4]
      AND (r.reported_by = auth.uid() OR r.assigned_pl = auth.uid()
           OR public.current_user_has_any_role(ARRAY['production_lead','admin']::public.app_role[]))
  )
);
CREATE POLICY "evidence_storage_insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'rca-evidence' AND EXISTS (
    SELECT 1 FROM public.rcas r
    WHERE r.rca_code = (storage.foldername(name))[4]
      AND ((r.reported_by = auth.uid() AND (r.is_draft = true OR r.status = 'open'))
           OR r.assigned_pl = auth.uid()
           OR public.has_role(auth.uid(), 'admin'))
  )
);
CREATE POLICY "evidence_storage_delete" ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'rca-evidence' AND EXISTS (
    SELECT 1 FROM public.rcas r
    WHERE r.rca_code = (storage.foldername(name))[4]
      AND ((r.reported_by = auth.uid() AND (r.is_draft = true OR r.status = 'open'))
           OR r.assigned_pl = auth.uid()
           OR public.has_role(auth.uid(), 'admin'))
  )
);
