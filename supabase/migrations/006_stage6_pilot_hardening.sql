-- Stage 6: Pilot Hardening — Strict RLS on Audit Logs & Notifications, Realtime Tables,
-- Deduplicated Deadline Reminder Dispatches, and Database-Driven Admin Analytics RPC.
-- Safe to run idempotently on databases with 001–005 applied.

-- 1. Tighten RLS on audit_logs & notifications so students cannot forge admin audit entries or spoofed alerts.
drop policy if exists "Authenticated users write audit logs" on public.audit_logs;
drop policy if exists "Admins write audit logs" on public.audit_logs;
create policy "Admins write audit logs" on public.audit_logs
  for insert
  with check (public.is_admin() and auth.uid() = user_id);

drop policy if exists "Admins or owners insert notifications" on public.notifications;
drop policy if exists "Admins insert notifications" on public.notifications;
create policy "Admins insert notifications" on public.notifications
  for insert
  with check (public.is_admin());

-- 2. Ensure Realtime publication covers notifications, feedback, and circulars
do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object or undefined_object then
  null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.feedback;
exception when duplicate_object or undefined_object then
  null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.circulars;
exception when duplicate_object or undefined_object then
  null;
end $$;

-- 3. Reminder dispatches table for idempotent daily deadline reminder execution & email tracking
create table if not exists public.reminder_dispatches (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  source_kind text not null check (source_kind in ('event', 'task')),
  source_id uuid not null,
  reminder_date date not null,
  in_app_sent boolean not null default false,
  email_sent boolean not null default false,
  email_status text not null default 'skipped' check (email_status in ('sent', 'skipped', 'failed', 'unconfigured')),
  error_message text,
  created_at timestamptz not null default now(),
  unique (recipient_id, source_kind, source_id, reminder_date)
);

create index if not exists idx_reminder_dispatches_date
  on public.reminder_dispatches (reminder_date desc, source_kind);

alter table public.reminder_dispatches enable row level security;

drop policy if exists "Admins view reminder dispatches" on public.reminder_dispatches;
create policy "Admins view reminder dispatches" on public.reminder_dispatches
  for select using (public.is_admin());

-- 4. Database-driven Admin Analytics RPC (aggregates across all students without exposing private student task titles)
create or replace function public.get_admin_analytics()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total_circulars integer := 0;
  v_published_circulars integer := 0;
  v_pending_review integer := 0;
  v_draft_circulars integer := 0;
  v_total_views integer := 0;
  v_total_students integer := 0;
  v_unique_readers integer := 0;
  v_total_read_events integer := 0;
  v_engagement_pct numeric := 0;
  v_approved_events integer := 0;
  v_total_linked_tasks integer := 0;
  v_completed_linked_tasks integer := 0;
  v_open_feedback integer := 0;
  v_resolved_feedback integer := 0;
  v_pending_conflicts integer := 0;
  v_dept_rows jsonb := '[]'::jsonb;
  v_cat_rows jsonb := '[]'::jsonb;
  v_monthly_rows jsonb := '[]'::jsonb;
  v_top_circulars jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'Forbidden: Administrator role required to query analytics.'
      using errcode = '42501';
  end if;

  select
    count(*)::integer,
    count(*) filter (where status = 'Published')::integer,
    count(*) filter (where status = 'Pending Review')::integer,
    count(*) filter (where status = 'Draft')::integer,
    coalesce(sum(view_count), 0)::integer
  into
    v_total_circulars,
    v_published_circulars,
    v_pending_review,
    v_draft_circulars,
    v_total_views
  from public.circulars;

  select count(*)::integer into v_total_students
  from public.profiles
  where role = 'student';

  select
    count(distinct cr.student_id)::integer,
    count(*)::integer
  into v_unique_readers, v_total_read_events
  from public.circular_reads cr
  join public.circulars c on c.id = cr.circular_id
  where c.status = 'Published';

  if v_total_students > 0 and v_published_circulars > 0 then
    v_engagement_pct := round((v_total_read_events::numeric / (v_total_students * v_published_circulars)::numeric) * 100, 1);
  else
    v_engagement_pct := 0;
  end if;

  select count(*)::integer into v_approved_events
  from public.extracted_events ee
  join public.circulars c on c.id = ee.circular_id
  where c.status = 'Published'
    and ee.approval_status = 'Approved';

  select
    count(*)::integer,
    count(*) filter (where status = 'Completed')::integer
  into v_total_linked_tasks, v_completed_linked_tasks
  from public.student_tasks
  where circular_id is not null;

  select
    count(*) filter (where status = 'Open')::integer,
    count(*) filter (where status = 'Resolved')::integer
  into v_open_feedback, v_resolved_feedback
  from public.feedback;

  select count(*)::integer into v_pending_conflicts
  from public.circular_conflicts
  where review_status = 'Pending Review';

  select coalesce(
    jsonb_agg(jsonb_build_object('department', sub.dept_name, 'count', sub.cnt) order by sub.cnt desc),
    '[]'::jsonb
  )
  into v_dept_rows
  from (
    select coalesce(d.department_name, 'General') as dept_name, count(*)::integer as cnt
    from public.circulars c
    left join public.departments d on d.id = c.department_id
    group by coalesce(d.department_name, 'General')
  ) sub;

  select coalesce(
    jsonb_agg(jsonb_build_object('category', sub.cat_name, 'count', sub.cnt, 'views', sub.views) order by sub.views desc),
    '[]'::jsonb
  )
  into v_cat_rows
  from (
    select category as cat_name, count(*)::integer as cnt, coalesce(sum(view_count), 0)::integer as views
    from public.circulars
    group by category
  ) sub;

  select coalesce(
    jsonb_agg(jsonb_build_object('month', sub.ym, 'count', sub.cnt) order by sub.ym asc),
    '[]'::jsonb
  )
  into v_monthly_rows
  from (
    select to_char(coalesce(publication_date::date, created_at::date), 'YYYY-MM') as ym, count(*)::integer as cnt
    from public.circulars
    where status = 'Published'
    group by to_char(coalesce(publication_date::date, created_at::date), 'YYYY-MM')
  ) sub;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', sub.id,
        'title', sub.title,
        'referenceNumber', sub.circular_number,
        'viewCount', sub.view_count,
        'readCount', sub.read_count
      )
      order by sub.view_count desc
    ),
    '[]'::jsonb
  )
  into v_top_circulars
  from (
    select
      c.id,
      c.title,
      c.circular_number,
      c.view_count,
      (select count(*)::integer from public.circular_reads cr where cr.circular_id = c.id) as read_count
    from public.circulars c
    order by c.view_count desc
    limit 5
  ) sub;

  return jsonb_build_object(
    'totalCirculars', v_total_circulars,
    'publishedCirculars', v_published_circulars,
    'pendingReview', v_pending_review,
    'draftCirculars', v_draft_circulars,
    'totalViews', v_total_views,
    'totalStudents', v_total_students,
    'uniqueStudentReaders', v_unique_readers,
    'totalReadEvents', v_total_read_events,
    'engagementRatePercent', v_engagement_pct,
    'approvedEvents', v_approved_events,
    'totalLinkedTasks', v_total_linked_tasks,
    'completedLinkedTasks', v_completed_linked_tasks,
    'openFeedback', v_open_feedback,
    'resolvedFeedback', v_resolved_feedback,
    'pendingConflicts', v_pending_conflicts,
    'departmentBreakdown', v_dept_rows,
    'categoryBreakdown', v_cat_rows,
    'monthlyPublished', v_monthly_rows,
    'topCirculars', v_top_circulars,
    'computedAt', now()
  );
end;
$$;
