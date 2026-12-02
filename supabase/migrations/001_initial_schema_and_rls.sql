-- CircularDiff Migration 001: Core Schema, Functions, Triggers, Storage & Row Level Security
-- Safe to re-run (idempotent) in Supabase SQL Editor.

create extension if not exists "pgcrypto";

-- 1. Departments
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  department_name text not null unique,
  department_code text not null unique,
  created_at timestamptz not null default now()
);

-- 2. Programmes
create table if not exists public.programmes (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id) on delete cascade,
  programme_name text not null,
  programme_code text not null unique,
  created_at timestamptz not null default now()
);

-- 3. Profiles (linked 1:1 to auth.users; credentials remain exclusively in Supabase Auth)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  role text not null check (role in ('admin', 'student')) default 'student',
  department_id uuid references public.departments(id) on delete set null,
  programme_id uuid references public.programmes(id) on delete set null,
  semester text default 'Semester 6',
  academic_year text not null default '2026-27',
  preferred_language text not null check (preferred_language in ('English', 'Kannada', 'Hindi')) default 'English',
  notification_settings jsonb not null default '{"newCirculars":true,"revisedCirculars":true,"deadlineReminders":true,"feedbackReplies":true,"emailDigest":false}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Circulars
create table if not exists public.circulars (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  circular_number text not null,
  category text not null,
  priority text not null check (priority in ('Standard', 'High', 'Urgent')) default 'Standard',
  department_id uuid references public.departments(id) on delete set null,
  programme_id uuid references public.programmes(id) on delete set null,
  target_semester text default 'All Semesters',
  academic_year text not null default '2026-27',
  target_audience text not null default 'All Students',
  current_version_id uuid,
  status text not null check (status in ('Draft', 'Processing', 'Pending Review', 'Published', 'Rejected', 'Archived')) default 'Pending Review',
  publication_date date not null default current_date,
  effective_date date not null default current_date,
  duplicate_warning text,
  view_count integer not null default 0,
  related_circular_ids uuid[] not null default '{}',
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text not null default 'Administrator',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Circular Versions (immutable document snapshots + extracted text & AI metadata)
create table if not exists public.circular_versions (
  id uuid primary key default gen_random_uuid(),
  circular_id uuid not null references public.circulars(id) on delete cascade,
  version_number integer not null check (version_number >= 1),
  version_label text not null default 'v1.0',
  file_path text not null,
  file_name text not null default 'circular.pdf',
  file_type text not null check (file_type in ('PDF', 'DOCX', 'TEXT')) default 'PDF',
  file_hash text,
  extracted_text text not null default '',
  ai_summary text not null default '',
  change_note text not null default 'Initial circular upload.',
  extracted_metadata jsonb not null default '{}'::jsonb,
  uploaded_by uuid references auth.users(id) on delete set null,
  uploaded_by_name text not null default 'Administrator',
  published_at timestamptz,
  uploaded_at timestamptz not null default now(),
  unique (circular_id, version_number)
);

alter table public.circulars
  drop constraint if exists fk_circulars_current_version;
alter table public.circulars
  add constraint fk_circulars_current_version
  foreign key (current_version_id) references public.circular_versions(id) on delete set null;

-- 6. Extracted Events (requires admin approval before appearing on student calendars)
create table if not exists public.extracted_events (
  id uuid primary key default gen_random_uuid(),
  circular_id uuid not null references public.circulars(id) on delete cascade,
  circular_version_id uuid not null references public.circular_versions(id) on delete cascade,
  event_title text not null,
  event_type text not null,
  event_date date not null,
  event_time text,
  location text,
  page_reference text default 'Page 1',
  description text default '',
  approval_status text not null check (approval_status in ('Pending', 'Approved', 'Rejected')) default 'Pending'
);

-- 7. Student Tasks
create table if not exists public.student_tasks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete cascade,
  circular_id uuid references public.circulars(id) on delete set null,
  linked_circular_ref text,
  title text not null,
  description text default '',
  due_date date not null,
  due_time text,
  category text not null check (category in ('Exam', 'Submission', 'Fee Deadline', 'Event', 'Personal')) default 'Submission',
  priority text not null check (priority in ('Low', 'Medium', 'High')) default 'Medium',
  status text not null check (status in ('Pending', 'Completed')) default 'Pending',
  created_at timestamptz not null default now()
);

-- 8. Bookmarks
create table if not exists public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete cascade,
  circular_id uuid not null references public.circulars(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (student_id, circular_id)
);

-- 9. Notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  message text not null,
  notification_type text not null,
  related_circular_id uuid references public.circulars(id) on delete set null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- 10. Circular Conflicts
create table if not exists public.circular_conflicts (
  id uuid primary key default gen_random_uuid(),
  circular_a_id uuid not null references public.circulars(id) on delete cascade,
  circular_b_id uuid not null references public.circulars(id) on delete cascade,
  conflict_description text not null,
  severity text not null check (severity in ('Low', 'Medium', 'High')) default 'Medium',
  statement_a text not null default '',
  statement_b text not null default '',
  page_ref_a text not null default 'Page 1',
  page_ref_b text not null default 'Page 1',
  review_status text not null check (review_status in ('Pending Review', 'Confirmed', 'Dismissed', 'Resolved')) default 'Pending Review',
  admin_notes text default '',
  detected_by text not null check (detected_by in ('rule', 'gemini')) default 'rule',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- 11. Student Feedback
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete cascade,
  student_name text not null default 'Student',
  student_email text not null default '',
  circular_id uuid not null references public.circulars(id) on delete cascade,
  message text not null,
  response text,
  status text not null check (status in ('Open', 'Replied', 'Resolved')) default 'Open',
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

-- 12. Audit Logs
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  user_name text not null default 'System',
  action text not null,
  entity_type text not null,
  entity_id text not null,
  details text not null default '',
  created_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_circulars_status_audience on public.circulars (status, department_id, programme_id, target_semester);
create index if not exists idx_circular_versions_hash on public.circular_versions (file_hash);
create index if not exists idx_extracted_events_date_approval on public.extracted_events (event_date, approval_status);
create index if not exists idx_student_tasks_student on public.student_tasks (student_id, due_date);
create index if not exists idx_notifications_student on public.notifications (student_id, is_read);
create index if not exists idx_feedback_circular on public.feedback (circular_id, status);
create index if not exists idx_audit_logs_created on public.audit_logs (created_at desc);

-- Enable Row Level Security across all 12 tables
alter table public.departments enable row level security;
alter table public.programmes enable row level security;
alter table public.profiles enable row level security;
alter table public.circulars enable row level security;
alter table public.circular_versions enable row level security;
alter table public.extracted_events enable row level security;
alter table public.student_tasks enable row level security;
alter table public.bookmarks enable row level security;
alter table public.notifications enable row level security;
alter table public.circular_conflicts enable row level security;
alter table public.feedback enable row level security;
alter table public.audit_logs enable row level security;

-- Helper: Admin Role Check (hardened search_path)
create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- Helper: Safe view counter increment for published circulars
create or replace function public.increment_circular_view(target_circular_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.circulars
  set view_count = view_count + 1
  where id = target_circular_id
    and (status = 'Published' or public.is_admin());
end;
$$;

-- Trigger: Auto-provision student profile on Supabase Auth signup (never trusts client role)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dept_id uuid;
  v_prog_id uuid;
begin
  begin
    v_dept_id := nullif(new.raw_user_meta_data->>'department_id', '')::uuid;
  exception when others then
    v_dept_id := null;
  end;
  begin
    v_prog_id := nullif(new.raw_user_meta_data->>'programme_id', '')::uuid;
  exception when others then
    v_prog_id := null;
  end;

  insert into public.profiles (
    id,
    full_name,
    email,
    role,
    department_id,
    programme_id,
    semester
  )
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    coalesce(new.email, ''),
    'student',
    v_dept_id,
    v_prog_id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'semester'), ''), 'Semester 6')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Trigger: Block non-admin self-promotion of profile role
create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    if auth.uid() is not null and not public.is_admin() then
      raise exception 'Only administrators or database operators may change user roles.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_role_escalation on public.profiles;
create trigger trg_prevent_profile_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_role_escalation();

-- Drop & recreate RLS policies cleanly
drop policy if exists "Public read departments" on public.departments;
drop policy if exists "Admins manage departments" on public.departments;
create policy "Public read departments" on public.departments
  for select using (true);
create policy "Admins manage departments" on public.departments
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Public read programmes" on public.programmes;
drop policy if exists "Admins manage programmes" on public.programmes;
create policy "Public read programmes" on public.programmes
  for select using (true);
create policy "Admins manage programmes" on public.programmes
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Users view own profile or admins view all" on public.profiles;
drop policy if exists "Users insert own student profile" on public.profiles;
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users view own profile or admins view all" on public.profiles
  for select using (auth.uid() = id or public.is_admin());
create policy "Users insert own student profile" on public.profiles
  for insert with check (auth.uid() = id and role = 'student');
create policy "Users update own profile" on public.profiles
  for update using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

drop policy if exists "Students read published audience circulars" on public.circulars;
drop policy if exists "Students read published circulars" on public.circulars;
drop policy if exists "Admins manage circulars" on public.circulars;
create policy "Students read published circulars" on public.circulars
  for select using (
    public.is_admin()
    or (auth.uid() is not null and status = 'Published')
  );
create policy "Admins manage circulars" on public.circulars
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Versions follow circular read rules" on public.circular_versions;
drop policy if exists "Admins manage circular versions" on public.circular_versions;
create policy "Versions follow circular read rules" on public.circular_versions
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.circulars c
      where c.id = circular_id and c.status = 'Published'
    )
  );
create policy "Admins manage circular versions" on public.circular_versions
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Approved events visible to students" on public.extracted_events;
drop policy if exists "Admins manage extracted events" on public.extracted_events;
create policy "Approved events visible to students" on public.extracted_events
  for select using (
    public.is_admin()
    or (
      approval_status = 'Approved'
      and exists (
        select 1 from public.circulars c
        where c.id = circular_id and c.status = 'Published'
      )
    )
  );
create policy "Admins manage extracted events" on public.extracted_events
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Students manage own tasks" on public.student_tasks;
create policy "Students manage own tasks" on public.student_tasks
  for all using (auth.uid() = student_id) with check (auth.uid() = student_id);

drop policy if exists "Students manage own bookmarks" on public.bookmarks;
create policy "Students manage own bookmarks" on public.bookmarks
  for all using (auth.uid() = student_id) with check (auth.uid() = student_id);

drop policy if exists "Students read own notifications" on public.notifications;
drop policy if exists "Admins or owners insert notifications" on public.notifications;
drop policy if exists "Students update own notifications" on public.notifications;
drop policy if exists "Students delete own notifications" on public.notifications;
create policy "Students read own notifications" on public.notifications
  for select using (auth.uid() = student_id or public.is_admin());
create policy "Admins or owners insert notifications" on public.notifications
  for insert with check (public.is_admin() or auth.uid() = student_id);
create policy "Students update own notifications" on public.notifications
  for update using (auth.uid() = student_id) with check (auth.uid() = student_id);
create policy "Students delete own notifications" on public.notifications
  for delete using (auth.uid() = student_id);

drop policy if exists "Admins manage conflicts" on public.circular_conflicts;
create policy "Admins manage conflicts" on public.circular_conflicts
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Students view and create own feedback" on public.feedback;
drop policy if exists "Students insert feedback" on public.feedback;
drop policy if exists "Admins reply to feedback" on public.feedback;
create policy "Students view and create own feedback" on public.feedback
  for select using (auth.uid() = student_id or public.is_admin());
create policy "Students insert feedback" on public.feedback
  for insert with check (auth.uid() = student_id);
create policy "Admins reply to feedback" on public.feedback
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins view audit logs" on public.audit_logs;
drop policy if exists "Authenticated users write audit logs" on public.audit_logs;
create policy "Admins view audit logs" on public.audit_logs
  for select using (public.is_admin());
create policy "Authenticated users write audit logs" on public.audit_logs
  for insert with check (auth.uid() = user_id);

-- Private Supabase Storage bucket for uploaded PDF/DOCX circulars
insert into storage.buckets (id, name, public)
values ('circular-documents', 'circular-documents', false)
on conflict (id) do nothing;

drop policy if exists "Authenticated users read circular documents" on storage.objects;
drop policy if exists "Admins upload circular documents" on storage.objects;
drop policy if exists "Admins delete circular documents" on storage.objects;

create policy "Authenticated users read circular documents" on storage.objects
  for select using (bucket_id = 'circular-documents' and auth.role() = 'authenticated');
create policy "Admins upload circular documents" on storage.objects
  for insert with check (bucket_id = 'circular-documents' and public.is_admin());
create policy "Admins delete circular documents" on storage.objects
  for delete using (bucket_id = 'circular-documents' and public.is_admin());
