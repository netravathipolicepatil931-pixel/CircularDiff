# CircularDiff – Production Deployment & Operations Guide

This guide covers every configuration step required to run CircularDiff in a university pilot across Supabase (Database, Auth, Storage, Realtime, Edge Functions, Scheduled Jobs), Resend (optional email delivery), Vercel (frontend hosting), and Node.js (`server.ts`).

---

## 1. Environment Variables & Secrets

### A. Frontend (Vite Browser Bundle — Public Values Only)
Set these in `.env` locally or in **Vercel → Project Settings → Environment Variables**:

| Variable | Required | Description |
|---|---|---|
| `VITE_SUPABASE_URL` | Yes (Supabase mode) | Supabase Project URL (`https://<project-ref>.supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | Yes (Supabase mode) | Supabase public `anon` key from **Project Settings → API** |

> Never expose `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, or `REMINDER_CRON_SECRET` in `VITE_*` browser variables.

### B. Node.js / Express Server (`server.ts`, when self-hosting Node)
| Variable | Required | Description |
|---|---|---|
| `GEMINI_API_KEY` | Yes (for `/api/*` AI routes) | Google Gemini API key |
| `APP_URL` | Recommended | Public base URL (`https://circulardiff.university.edu`) |
| `PORT` | Optional (default `3000`) | HTTP listen port |
| `RESEND_API_KEY` | Optional | Resend API key for `POST /api/notifications/email` |
| `EMAIL_FROM` | Optional | Verified sender address (e.g., `CircularDiff <notices@university.edu>`) |

### C. Supabase Edge Function Secrets (`supabase secrets set`)
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by Supabase Edge Runtime. Configure the following secrets:

```bash
supabase link --project-ref <your-project-ref>

supabase secrets set GEMINI_API_KEY="your-gemini-api-key"
supabase secrets set ALLOWED_ORIGINS="https://your-vercel-domain.vercel.app,http://localhost:3000"
supabase secrets set REMINDER_CRON_SECRET="$(openssl rand -hex 24)"

# Optional — only if enabling email reminders via Resend:
supabase secrets set RESEND_API_KEY="re_your_resend_key"
supabase secrets set EMAIL_FROM="CircularDiff <notices@your-verified-domain.edu>"
```

---

## 2. Supabase Production Database, RLS & Realtime Setup

1. Open **Supabase Dashboard → SQL Editor** and run `supabase/schema.sql` (which includes Migrations `001` through `006`), **or** apply migrations in sequence:
   - `supabase/migrations/001_initial_schema_and_rls.sql`
   - `supabase/migrations/002_seed_departments_programmes.sql`
   - `supabase/migrations/003_stage3_processing_and_storage.sql`
   - `supabase/migrations/004_stage4_versioning_and_conflicts.sql`
   - `supabase/migrations/005_stage5_student_reads_and_notifications.sql`
   - `supabase/migrations/006_stage6_pilot_hardening.sql`
2. Verify **Storage → Buckets**:
   - Confirm bucket `circular-documents` exists with **Public = OFF** (private).
   - Confirm RLS policies restrict uploads/deletes to admins (`public.is_admin()`) and restrict downloads to admins or students reading `Published` circulars.
3. Verify **Database → Publications (`supabase_realtime`)**:
   - Confirm `public.notifications`, `public.feedback`, and `public.circulars` are enabled in the `supabase_realtime` publication.
4. Verify **Database → Functions**:
   - Confirm `public.get_admin_analytics()` and `public.search_published_circulars(text)` exist.

---

## 3. Supabase Authentication & Admin Onboarding

1. In **Authentication → Providers**, enable **Email** (disable public signups only if you invite students manually; otherwise all signups default safely to `role = 'student'`).
2. In **Authentication → URL Configuration**:
   - **Site URL**: `https://your-vercel-domain.vercel.app`
   - **Redirect URLs**:
     - `https://your-vercel-domain.vercel.app/#/login`
     - `https://your-vercel-domain.vercel.app/#/reset-password`
     - `http://localhost:3000/#/login`
     - `http://localhost:3000/#/reset-password`
3. Sign up the initial administrator email in the app UI, then promote that account in **SQL Editor**:
   ```sql
   update public.profiles
   set role = 'admin'
   where email = 'registrar@university.edu';
   ```

---

## 4. Deploy Supabase Edge Functions

Deploy all five Edge Functions from the repository root:

```bash
supabase functions deploy process-circular
supabase functions deploy compare-versions
supabase functions deploy ask-assistant
supabase functions deploy translate-circular
supabase functions deploy send-deadline-reminders
```

---

## 5. Configure Scheduled Deadline Reminders (`pg_cron` + `pg_net`)

To trigger daily academic deadline and student task reminders automatically at 08:00 IST (02:30 UTC):

1. Enable extensions **`pg_cron`** and **`pg_net`** in **Supabase Dashboard → Database → Extensions**.
2. Schedule the daily job in **SQL Editor** (replace `<project-ref>` and `<REMINDER_CRON_SECRET>` with your exact values):

```sql
select cron.schedule(
  'circulardiff-daily-deadline-reminders',
  '30 2 * * *',
  $$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/send-deadline-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '<REMINDER_CRON_SECRET>'
    ),
    body := '{}'::jsonb
  );
  $$
);
```

3. Verify execution history in `cron.job_run_details` and `public.reminder_dispatches`.
4. Note: Email delivery within `send-deadline-reminders` executes **only** if `RESEND_API_KEY` and a verified `EMAIL_FROM` domain are set in Supabase Secrets AND the student has `emailDigest` enabled in their Notification Preferences. Without Resend configured, in-app reminders are still created and logged.

---

## 6. Vercel Frontend Deployment

`vercel.json` is preconfigured for Vite SPA builds with security headers (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`) and SPA routing fallback.

1. Import the repository into **Vercel**.
2. Keep **Framework Preset** = `Vite`, **Build Command** = `npm run build`, **Output Directory** = `dist`.
3. Add **Environment Variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Deploy. All authenticated AI analysis, version comparison, translation, assistant queries, and reminder dispatches run directly against your Supabase Edge Functions (`https://<project-ref>.supabase.co/functions/v1/*`) — no Node server secrets are exposed to Vercel.
5. Update `ALLOWED_ORIGINS` in Supabase Secrets and **Redirect URLs** in Supabase Auth to match your Vercel URL.

---

## 7. Database Backup & Recovery Guidance

### Automated Supabase Backups
- **Daily Backups / PITR**: On Supabase Pro plans, enable Point-in-Time Recovery (PITR) in **Database → Backups** so PostgreSQL state can be restored to any minute before an accidental deletion. On Free tier, take manual logical backups before every schema migration or bulk upload.

### Manual Logical Database Export (`pg_dump`)
Run from a trusted admin workstation using the direct database connection string from **Project Settings → Database**:

```bash
pg_dump --format=custom --no-owner --no-privileges \
  "postgresql://postgres:<DB_PASSWORD>@db.<project-ref>.supabase.co:5432/postgres" \
  -f "circulardiff-backup-$(date +%Y%m%d).dump"
```

### Restoring from Backup
1. Restore schema and data to a staging Supabase project first to verify integrity:
   ```bash
   pg_restore --clean --if-exists --no-owner --no-privileges \
     -d "postgresql://postgres:<STAGING_DB_PASSWORD>@db.<staging-ref>.supabase.co:5432/postgres" \
     circulardiff-backup-YYYYMMDD.dump
   ```
2. Back up the private `circular-documents` Storage bucket periodically using the Supabase CLI or S3-compatible sync if object versioning/retention is required by university archival rules.
3. Re-verify `public.profiles` admin assignments, `circular_versions.file_path` object existence, and RLS policies after any restore.

---

## 8. Local Development & Verification Commands

```bash
npm install
npm run lint
npm run build
npm test
```
