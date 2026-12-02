# CircularDiff – Production Readiness Checklist & Remaining Limitations

Use this checklist before onboarding students and department administrators onto a live university pilot.

---

## 1. Production Readiness Checklist

### A. Supabase Infrastructure & Database
- [ ] Apply `supabase/schema.sql` (or Migrations `001` through `006`) in **SQL Editor**.
- [ ] Confirm private Storage bucket `circular-documents` exists with **Public = OFF**.
- [ ] Confirm `supabase_realtime` publication includes `public.notifications`, `public.feedback`, and `public.circulars`.
- [ ] Verify `public.get_admin_analytics()` and `public.search_published_circulars(text)` functions are deployed.
- [ ] Confirm `public.audit_logs` INSERT policy requires `public.is_admin()` and `public.notifications` INSERT policy requires `public.is_admin()`.

### B. Authentication & Access Control
- [ ] Enable Email Auth provider and configure `Site URL` + `Redirect URLs` (`/#/login`, `/#/reset-password`) in Supabase Auth.
- [ ] Create at least one administrator account via signup and promote its role in `public.profiles` (`role = 'admin'`).
- [ ] Verify a student test account cannot access `/admin/*` routes, view `Draft`/`Pending Review` circulars, read other students' tasks, or insert audit log entries.

### C. Edge Functions & Secrets
- [ ] Deploy all 5 Edge Functions: `process-circular`, `compare-versions`, `ask-assistant`, `translate-circular`, `send-deadline-reminders`.
- [ ] Set secrets: `GEMINI_API_KEY`, `ALLOWED_ORIGINS` (exact production domains), and `REMINDER_CRON_SECRET`.
- [ ] Verify `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are the **only** `VITE_*` secrets in frontend hosting (no service-role, Gemini, or Resend keys in client env).

### D. Scheduled Jobs & Email Delivery (Optional Provider)
- [ ] Enable `pg_cron` and `pg_net` extensions and schedule `circulardiff-daily-deadline-reminders` against `send-deadline-reminders`.
- [ ] If enabling email notifications, verify a sender domain in Resend and set `RESEND_API_KEY` and `EMAIL_FROM` in Supabase Secrets (and Express env if self-hosting `server.ts`).
- [ ] Test a manual run from **Admin Analytics → Run Deadline Reminder Check** and confirm rows appear in `public.reminder_dispatches`.

### E. Hosting, Tests & Backups
- [ ] Deploy frontend to Vercel with `vercel.json` headers and SPA fallback rewrite active.
- [ ] Run `npm run lint`, `npm run build`, and `npm test` cleanly before tagging a release.
- [ ] Establish a weekly `pg_dump` export schedule (or enable Supabase PITR) and document who holds restore credentials.

---

## 2. Verified vs. Unconfigured Services (Honest Status)

| Capability | Status in Codebase | External Setup Still Required for Live Pilot |
|---|---|---|
| Frontend UI, Responsive Layouts & Validation | Verified locally (`tsc`, `vite build`, SSR tests) | Deploy to Vercel or Node host |
| Express `/api/*` Server, Headers & Error Handling | Verified via automated HTTP integration tests | Set `GEMINI_API_KEY` (and optional `RESEND_API_KEY`) on Node host |
| Supabase Auth, PostgreSQL RLS, Private Storage & Realtime | SQL migrations + Edge Functions implemented | Provision Supabase project and set `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` |
| Scheduled Deadline Reminders (`send-deadline-reminders`) | Edge Function & deduplication table implemented | Deploy function, set `REMINDER_CRON_SECRET`, and schedule `pg_cron` job |
| Email Notifications (Resend) | API integration implemented (`server.ts` & `send-deadline-reminders`) | **Unconfigured**: requires `RESEND_API_KEY` + verified domain `EMAIL_FROM` |

---

## 3. Remaining Pilot Limitations

1. **No Scanned PDF OCR**: Only text-selectable PDFs (`.pdf`) and Word documents (`.docx`) are extracted client-side. Scanned image-only PDFs return a validation warning asking the admin to upload a text-based document.
2. **In-App Realtime Alerts Only (No Web Push / VAPID)**: Live alerts arrive inside open browser sessions via Supabase Realtime and optionally via Resend email digests; native OS/mobile background browser push notifications are not implemented.
3. **Resend & Scheduled Cron Are Inactive Until Provisioned**: Email reminders and daily cron runs will not deliver real emails in preview mode until `RESEND_API_KEY`, `EMAIL_FROM`, `REMINDER_CRON_SECRET`, and `pg_cron` are configured in your Supabase project.
4. **No External Monitoring/APM Integration**: Server logs output structured JSON to stdout and client logs use an in-memory bounded ring buffer (100 entries, sensitive keys redacted); external log aggregation (Sentry, Datadog, Logflare) is left to your hosting platform.
5. **Single-University Pilot Scope**: The schema models departments and programmes within one institution (`pcu.edu` pilot) rather than multi-tenant university isolation.
6. **Headless Browser E2E Not Run Here**: Automated tests verify Express HTTP endpoints, React component SSR, workflow/diff/ICS utilities, and logger/validation rules, while visual Chromium rendering checks were not executed in this container because no headless browser binary is installed.
