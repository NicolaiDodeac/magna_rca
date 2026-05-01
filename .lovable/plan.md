
# RCA Management System — Implementation Plan (v1)

A role-based internal web app for tracking Root Cause Analyses on a manufacturing shop floor. Mobile-friendly, structured 5 Whys, evidence storage, in-app notifications, KPI dashboard, PDF export, and a **shared company design system with dark/light mode** — reusable across future internal apps.

## Decisions locked in
- **Auth v1**: Email/password with admin-invited users (Lovable Cloud auth). Roles: Technician, Production Lead, Admin.
- **Evidence storage v1**: Lovable Cloud Storage (Supabase Storage). Storage layer abstracted behind a `StorageProvider` interface so SharePoint/OneDrive can replace it in Phase 2.
- **Notifications v1**: In-app only (bell icon + notifications table). Email is Phase 2.
- **PDF export**: Client-side, built into the app.
- **Microsoft integration**: Phase 2 — not required for v1, must not block v1.
- **Design**: Shared "Resolve" design system, dark + light themes, persistent toggle.

> **v1 implementation constraint:** the company Microsoft tenant currently requires admin approval for third-party app access, so v1 must work entirely on Lovable Cloud — no OneDrive, SharePoint, Outlook, Microsoft Graph, or Entra ID dependencies.

---

## 0. Shared design system (reusable across apps)

Single source of truth in `src/index.css` + `tailwind.config.ts`, structured so it can be lifted into future sibling apps.

**Brand**
- Wordmark in **safety amber** `hsl(28 100% 55%)` (matches the "RESOLVE" reference). RCA app uses its own wordmark, same palette.
- Display font: **Inter**. Mono: JetBrains Mono for IDs/codes.

**Semantic tokens (HSL only)** — defined for `:root` (light) and `.dark`:

```text
--background        light: 0 0% 100%       dark: 222 47% 4%
--foreground        light: 222 47% 11%     dark: 210 40% 98%
--card              light: 0 0% 100%       dark: 222 47% 6%
--muted             light: 210 40% 96%     dark: 217 33% 12%
--muted-foreground  light: 215 16% 47%     dark: 215 20% 65%
--border            light: 214 32% 91%     dark: 217 33% 14%
--primary           28 100% 55%   (safety amber, both themes)
--accent            light: 210 40% 96%     dark: 217 33% 12%
--ring              matches --primary
```

**Status tokens** (badges, row borders, dots — same names across all company apps):
```text
--status-open        0 84% 60%
--status-progress    38 92% 50%
--status-validation  217 91% 60%
--status-closed      142 71% 45%
--status-overdue     0 84% 50%
```

Other: `--radius: 0.625rem`, elevation shadows, `--gradient-brand`. All registered in `tailwind.config.ts` (`colors.status.open`, `colors.brand`, etc.) — components only use semantic classes.

**Reusable primitives** under `src/components/shared/` (shared variants for future apps): `StatusBadge`, `AppShell`, `ThemeToggle`, `PageHeader`, `DataCard`, `EmptyState`, `KpiTile`, `FilterBar`.

## 0b. Dark / light mode toggle

- `next-themes` provider at the root.
- Sun/moon toggle in the top bar (matches the Resolve reference).
- Default: **system**. Choice persisted in `localStorage`.
- All colors driven by semantic tokens — no hard-coded `bg-white`/`bg-black`.
- Sonner toaster + recharts read CSS variables so they re-skin on theme change.

---

## 1. Data model (Lovable Cloud / Postgres)

```text
profiles            user_roles            line_pl_mapping
  id (=auth uid)     id                    id
  full_name          user_id  ───┐         line          (unique)
  email              role        │         pl_user_id
  created_at         (enum)      │
                                 │
rcas                             │       why_entries
  id (PK uuid)                   │         id
  rca_code                       │         rca_id  ──► rcas
  (RCA-YYYY-MM-DD-HHMM)          │         step_number (1..5)
  title                          │         text
  occurred_at                    │         (unique rca_id+step)
  line                           │
  machine                        │       evidence
  reported_by  ──► profiles      │         id
  description                    │         rca_id  ──► rcas
  detection_method               │         why_id   ──► why_entries (nullable for "General")
  immediate_action               │         section ('general' | 'why')
  corrective_action              │         file_name
  verification_plan              │         file_type (image|video|pdf)
  verification_completed bool    │         storage_path  (Supabase Storage object key)
  status (enum)                  │         signed_url_cached (optional)
  assigned_pl  ──► profiles ─────┘         size_bytes
  is_draft bool                            uploaded_by
  created_at / updated_at                  uploaded_at

audit_log                       notifications        app_settings (single row)
  id                              id                   id
  rca_id                          user_id              overdue_days_threshold (default 7)
  actor_id                        rca_id               updated_at
  action                          type
  from_value / to_value           message
  created_at                      read_at
                                  created_at
```

Enums: `app_role` (technician, production_lead, admin), `rca_status` (open, in_review, waiting_verification, closed), `notification_type` (created, status_change, overdue, assigned).

**Key DB logic**
- `generate_rca_code()` — `RCA-YYYY-MM-DD-HHMM`, retries on collision.
- `has_role(uid, role)` SECURITY DEFINER — used by all RLS policies.
- `auto_assign_pl()` — looks up `line_pl_mapping` on insert.
- `audit_rca_changes()` — logs status, assignment, verification.
- `validate_status_transition()` — enforces workflow rules server-side.
- `handle_new_user()` — creates profile + default `technician` role on signup.

**RLS**
- Technicians read/write own RCAs while `is_draft` or `status='open'`.
- PLs read/update RCAs assigned to them or on lines they cover.
- Admins full access. Audit log read-only via triggers.

**Storage path convention** (must match exactly even though it's a flat key):
```
RCA/{YEAR}/{MONTH}/{RCA-CODE}/Why{N}/{filename}
RCA/{YEAR}/{MONTH}/{RCA-CODE}/General/{filename}
```

Bucket `rca-evidence` is **private**; access via short-lived signed URLs. RLS on `storage.objects` mirrors `rcas` access rules using the path's `RCA-CODE` segment.

---

## 2. App structure

```
src/
  pages/ Login, Dashboard, RcaNew, RcaDetail, RcaEdit, Kpi,
         AdminUsers, AdminLineMapping, Notifications
  components/
    shared/ AppShell, ThemeToggle, StatusBadge, KpiTile,
            PageHeader, FilterBar, EmptyState, DataCard
    rca/ WizardShell, Step1..Step5, EvidenceUploader,
         EvidencePreview, AgeIndicator, AuditTimeline,
         RcaTable, RcaCard, RcaFilters
    layout/ RoleGuard, MobileNav
  hooks/ useAuth, useRole, useRcas, useRca, useDraftAutosave,
         useEvidenceUpload, useNotifications, useTheme
  services/
    storage/
      StorageProvider.ts        (interface)
      SupabaseStorageProvider.ts (v1 implementation)
      // Phase 2: SharePointStorageProvider.ts, OneDriveStorageProvider.ts
    rcaService.ts, notificationService.ts, pdfExport.ts
  lib/ schemas.ts (zod), permissions.ts, dateUtils.ts, rcaStatus.ts,
       storagePath.ts (builds RCA/{YEAR}/{MONTH}/{CODE}/Why{N}/ keys)
```

**Top bar** (matches the Resolve reference): wordmark, primary nav (Dashboard, New RCA, KPIs, Admin), global search, notifications bell with unread dot, help, user chip with role, **theme toggle**, menu.

---

## 3. RCA creation wizard

5 validated steps with progress bar:
1. **Incident** — title, datetime, line, machine, detection method.
2. **Problem description** — long text + optional evidence.
3. **Immediate action** — text + optional evidence.
4. **5 Whys** — sequential cards; Why N locked until Why N-1 has text; per-card evidence uploader.
5. **Corrective action & verification plan**.

Behaviour: draft autosave every 4 s + on step change; resumable from Drafts tab; submit flips `is_draft=false`, status `open`, triggers auto-assign + in-app notification.

---

## 4. Evidence storage — v1 Supabase Storage

`SupabaseStorageProvider` is the only path used in v1. Required interface:

```ts
interface StorageProvider {
  upload(rcaCode: string, section: 'general' | `why${1|2|3|4|5}`, file: File): Promise<EvidenceMeta>;
  getSignedUrl(storagePath: string, expiresIn?: number): Promise<string>;
  delete(storagePath: string): Promise<void>;
}
```

Upload flow:
- Client calls `provider.upload(...)` which:
  - builds key `RCA/{YEAR}/{MONTH}/{RCA-CODE}/Why{N}/{uuid}-{filename}`,
  - uploads to private `rca-evidence` bucket,
  - inserts row into `evidence` (file_name, file_type, storage_path, size_bytes, uploaded_by, uploaded_at, rca_id, why_id/section).
- File-type whitelist: image/*, video/mp4, video/quicktime, application/pdf. Max 50 MB.
- Preview: signed URL fetched on demand, cached for the session. `<img>` for images, `<video>` for videos, `<iframe>` for PDFs.
- Download: signed URL with `download` query param.

Microsoft OneDrive / SharePoint are **not used in v1** — Phase 2 will add a `SharePointStorageProvider` implementing the same interface.

---

## 5. Workflow engine

```
open ─► in_review ─► waiting_verification ─► closed
        (PL/Admin only; closing requires corrective_action set + verification_completed=true)
```

Enforced in UI (button visibility) and DB (`validate_status_transition` trigger + RLS). Every transition writes audit log + in-app notification.

---

## 6. Dashboard

Table (TanStack Table on desktop, cards on mobile) styled like the Resolve reference:
- Columns: RCA code, title, line, machine, assigned PL, **status badge with colored left border** matching status token, age (color-coded — green ≤3 d, amber 4–7 d, red >7 d).
- Tabs: All, My RCAs, Open, In Progress, Waiting Verification, Closed, Overdue.
- Filters: line, PL, search by code/title.
- KPI strip: open count, overdue, avg closure 30 d, closed this month.

---

## 7. RCA detail page

- Header: code, title, status badge, age, line/machine, assigned PL, reporter.
- Tabs: Overview · 5 Whys · Evidence gallery · Audit timeline.
- 5 Whys accordion with inline evidence thumbnails.
- Role-aware actions: Edit, Change status, Mark verification complete, Export PDF, Delete (admin).

---

## 8. Notifications — v1 in-app only

Service `notificationService.create(userId, type, rcaId, message)` inserts into `notifications`. Triggers:
- RCA created → assigned PL.
- Status change → creator + PL.
- RCA assigned → new PL.
- Daily `check-overdue-rcas` edge function (pg_cron) → assigned PL when age > `overdue_days_threshold`.

Bell popover lists recent notifications, unread badge, marks read on click. Realtime subscription on `notifications` for the current user.

Email is **Phase 2** and must not block v1.

---

## 9. KPI dashboard (`/kpi`)

Recharts charts that read CSS variables (re-skin on theme change):
- Average closure time (line, last 12 weeks).
- RCAs per line (bar).
- Status distribution (donut, status tokens).
- Top recurring keywords from Why 5 (word frequency, stop-words filtered).
- Date-range + line filter.

---

## 10. PDF export

Client-side `jspdf` + `jspdf-autotable`:
- Cover, description, detection, immediate action, numbered 5 Whys, corrective action, verification, audit summary, evidence appendix listing file names + signed URLs (valid 7 days).
- File name: `{rca_code}.pdf`. Always rendered with the light palette regardless of UI theme.

---

## 11. RBAC

- Route guards via `<RoleGuard roles={[…]}>`.
- UI gates via `permissions.ts`.
- All enforcement also in RLS + triggers.

---

## 12. Admin

- **Users**: list, invite by email (edge function `invite-user` issues temporary password via Supabase admin API), change role, deactivate.
- **Line ↔ PL mapping**: CRUD; consumed by `auto_assign_pl`.
- **Settings**: overdue threshold (default 7 days) in `app_settings`.

---

## Build order
1. Enable Lovable Cloud (already done).
2. Install shared "Resolve" design system + dark/light theming + AppShell + shared primitives.
3. Migration: enums, tables, RLS, triggers, functions, seed `app_settings`, create private `rca-evidence` bucket with RLS.
4. Auth pages (email/password) + role guards + admin-invite edge function.
5. RCA wizard + zod schemas + draft autosave (no uploads yet).
6. `StorageProvider` interface + `SupabaseStorageProvider` + EvidenceUploader + previews (signed URLs).
7. Dashboard table/cards + filters + KPI strip.
8. RCA detail + audit timeline + status transitions.
9. In-app notifications + realtime + overdue cron edge function.
10. KPI dashboard charts.
11. PDF export.
12. Admin pages (users, line→PL mapping, settings).
13. Mobile + theme polish.

## Phase 2 (out of scope for v1)
- `SharePointStorageProvider` / `OneDriveStorageProvider` swap-in.
- Outlook email notifications.
- Microsoft Entra ID SSO login.
- Power Automate webhooks.
- Duplicate RCA / template reuse.
- Advanced root-cause clustering analytics.
