-- CircularDiff Complete PostgreSQL Schema, RLS Policies, Triggers, Storage & Reference Seed Data
-- Run this combined script in the Supabase SQL Editor (or run supabase/migrations/001_*.sql and 002_*.sql in order).
-- To promote a registered user to Admin after they sign up via Supabase Auth, run:
--   update public.profiles set role = 'admin' where email = 'your-admin@university.edu';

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
  processing_status text not null check (processing_status in ('Pending', 'Uploading', 'Extracting Text', 'AI Processing', 'Completed', 'Failed')) default 'Pending',
  processing_error text,
  file_size_bytes bigint,
  mime_type text,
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
  authoritative_circular_id uuid references public.circulars(id) on delete set null,
  resolution_decision text not null check (resolution_decision in ('None', 'Circular A Authoritative', 'Circular B Authoritative', 'Clarification Issued', 'Superseded', 'False Positive')) default 'None',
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

-- 13. Student Read / Unread Circular Status
create table if not exists public.circular_reads (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete cascade,
  circular_id uuid not null references public.circulars(id) on delete cascade,
  last_read_version integer not null default 1,
  read_at timestamptz not null default now(),
  unique (student_id, circular_id)
);

-- Performance Indexes
create index if not exists idx_circulars_status_audience on public.circulars (status, department_id, programme_id, target_semester);
create index if not exists idx_circulars_reference_number on public.circulars (lower(circular_number));
create index if not exists idx_circular_versions_hash on public.circular_versions (file_hash);
create index if not exists idx_extracted_events_date_approval on public.extracted_events (event_date, approval_status);
create index if not exists idx_student_tasks_student on public.student_tasks (student_id, due_date);
create index if not exists idx_notifications_student on public.notifications (student_id, is_read);
create index if not exists idx_feedback_circular on public.feedback (circular_id, status);
create index if not exists idx_conflicts_status_severity on public.circular_conflicts (review_status, severity);
create index if not exists idx_audit_logs_created on public.audit_logs (created_at desc);
create index if not exists idx_circular_reads_student on public.circular_reads (student_id, circular_id);
create index if not exists idx_circulars_title_fts on public.circulars using gin (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(circular_number, '')));
create index if not exists idx_circular_versions_text_fts on public.circular_versions using gin (to_tsvector('english', coalesce(extracted_text, '') || ' ' || coalesce(ai_summary, '')));

-- Enable Row Level Security across all 13 tables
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
alter table public.circular_reads enable row level security;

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
    semester,
    academic_year
  )
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    coalesce(new.email, ''),
    'student',
    v_dept_id,
    v_prog_id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'semester'), ''), 'Semester 6'),
    coalesce(nullif(trim(new.raw_user_meta_data->>'academic_year'), ''), '2026-27')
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

-- Trigger: Preserve historical version numbers and original file paths/hashes
create or replace function public.preserve_circular_version_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.circular_id is distinct from old.circular_id
     or new.version_number is distinct from old.version_number
     or new.file_path is distinct from old.file_path
     or new.file_hash is distinct from old.file_hash
     or new.file_name is distinct from old.file_name
     or new.file_type is distinct from old.file_type then
    raise exception 'Historical circular version numbers and original file records are immutable and cannot be overwritten.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_preserve_circular_version_snapshot on public.circular_versions;
create trigger trg_preserve_circular_version_snapshot
  before update on public.circular_versions
  for each row execute function public.preserve_circular_version_snapshot();

-- RLS Policies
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
  for all using (auth.uid() = student_id)
  with check (
    auth.uid() = student_id
    and exists (
      select 1 from public.circulars c
      where c.id = circular_id and c.status = 'Published'
    )
  );

drop policy if exists "Students manage own circular reads" on public.circular_reads;
create policy "Students manage own circular reads" on public.circular_reads
  for all using (auth.uid() = student_id)
  with check (
    auth.uid() = student_id
    and exists (
      select 1 from public.circulars c
      where c.id = circular_id and c.status = 'Published'
    )
  );

drop policy if exists "Students read own notifications" on public.notifications;
drop policy if exists "Admins or owners insert notifications" on public.notifications;
drop policy if exists "Admins insert notifications" on public.notifications;
drop policy if exists "Students update own notifications" on public.notifications;
drop policy if exists "Students delete own notifications" on public.notifications;
create policy "Students read own notifications" on public.notifications
  for select using (auth.uid() = student_id or public.is_admin());
create policy "Admins insert notifications" on public.notifications
  for insert with check (public.is_admin());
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
  for insert with check (
    auth.uid() = student_id
    and exists (
      select 1 from public.circulars c
      where c.id = circular_id and c.status = 'Published'
    )
  );
create policy "Admins reply to feedback" on public.feedback
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins view audit logs" on public.audit_logs;
drop policy if exists "Authenticated users write audit logs" on public.audit_logs;
drop policy if exists "Admins write audit logs" on public.audit_logs;
create policy "Admins view audit logs" on public.audit_logs
  for select using (public.is_admin());
create policy "Admins write audit logs" on public.audit_logs
  for insert with check (public.is_admin() and auth.uid() = user_id);

-- Authorized Published Circular Search RPC & Automatic Notification Triggers
create or replace function public.search_published_circulars(search_query text)
returns table (circular_id uuid)
language sql
stable
security invoker
set search_path = public
as $$
  select distinct c.id as circular_id
  from public.circulars c
  left join public.circular_versions cv on cv.id = c.current_version_id
  where c.status = 'Published'
    and (
      nullif(trim(search_query), '') is null
      or c.title ilike '%' || trim(search_query) || '%'
      or c.circular_number ilike '%' || trim(search_query) || '%'
      or coalesce(cv.extracted_text, '') ilike '%' || trim(search_query) || '%'
      or coalesce(cv.ai_summary, '') ilike '%' || trim(search_query) || '%'
      or to_tsvector('english', coalesce(c.title, '') || ' ' || coalesce(cv.extracted_text, ''))
         @@ plainto_tsquery('english', trim(search_query))
    );
$$;

create or replace function public.notify_students_on_circular_publish()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_version_count integer := 1;
  v_version_num integer := 1;
  v_version_label text := 'v1.0';
  v_summary text := '';
  v_is_revision boolean := false;
  v_notif_type text := 'New Circular';
  v_notif_title text;
  v_notif_msg text;
  v_is_global_dept boolean := false;
  v_is_global_prog boolean := false;
begin
  if new.status <> 'Published' then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.status = 'Published' and old.current_version_id is not distinct from new.current_version_id then
      return new;
    end if;
  end if;

  select count(*)::integer into v_version_count
  from public.circular_versions
  where circular_id = new.id;

  select
    coalesce(version_number, 1),
    coalesce(version_label, 'v1.0'),
    coalesce(nullif(extracted_metadata->>'studentExplanation', ''), nullif(extracted_metadata->>'shortSummary', ''), ai_summary, new.title)
  into v_version_num, v_version_label, v_summary
  from public.circular_versions
  where id = new.current_version_id
  limit 1;

  v_is_revision := v_version_count > 1 or coalesce(v_version_num, 1) > 1;
  v_notif_type := case when v_is_revision then 'Revised Circular' else 'New Circular' end;
  v_notif_title := case
    when v_is_revision then 'Revised Circular: ' || new.circular_number || ' (' || coalesce(v_version_label, 'v' || v_version_num || '.0') || ')'
    else 'New Circular Published: ' || new.title
  end;
  v_notif_msg := left(coalesce(nullif(v_summary, ''), new.title), 320);

  select exists (
    select 1 from public.departments d
    where d.id = new.department_id and d.department_code in ('ALL', 'REG')
  ) into v_is_global_dept;

  select exists (
    select 1 from public.programmes p
    where p.id = new.programme_id and p.programme_code = 'ALL'
  ) into v_is_global_prog;

  insert into public.notifications (
    student_id,
    title,
    message,
    notification_type,
    related_circular_id,
    is_read
  )
  select
    p.id,
    v_notif_title,
    v_notif_msg,
    v_notif_type,
    new.id,
    false
  from public.profiles p
  where p.role = 'student'
    and (
      new.department_id is null
      or v_is_global_dept
      or p.department_id is null
      or p.department_id = new.department_id
    )
    and (
      new.programme_id is null
      or v_is_global_prog
      or p.programme_id is null
      or p.programme_id = new.programme_id
    )
    and (
      nullif(trim(new.target_semester), '') is null
      or new.target_semester = 'All Semesters'
      or nullif(trim(p.semester), '') is null
      or p.semester = new.target_semester
    )
    and (
      nullif(trim(new.academic_year), '') is null
      or new.academic_year in ('All', 'All Academic Years')
      or nullif(trim(p.academic_year), '') is null
      or p.academic_year = new.academic_year
    )
    and (
      (v_is_revision and coalesce((p.notification_settings->>'revisedCirculars')::boolean, true))
      or (not v_is_revision and coalesce((p.notification_settings->>'newCirculars')::boolean, true))
    );

  return new;
end;
$$;

drop trigger if exists trg_notify_students_on_circular_publish on public.circulars;
create trigger trg_notify_students_on_circular_publish
  after insert or update of status, current_version_id on public.circulars
  for each row execute function public.notify_students_on_circular_publish();

create or replace function public.notify_student_on_feedback_reply()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cir_ref text := 'Circular';
  v_wants_replies boolean := true;
begin
  if new.response is null or trim(new.response) = '' then
    return new;
  end if;
  if old.response is not distinct from new.response then
    return new;
  end if;

  select coalesce((p.notification_settings->>'feedbackReplies')::boolean, true)
  into v_wants_replies
  from public.profiles p
  where p.id = new.student_id;

  if not coalesce(v_wants_replies, true) then
    return new;
  end if;

  select coalesce(c.circular_number, 'Circular')
  into v_cir_ref
  from public.circulars c
  where c.id = new.circular_id;

  insert into public.notifications (
    student_id,
    title,
    message,
    notification_type,
    related_circular_id,
    is_read
  )
  values (
    new.student_id,
    'Clarification Response: ' || v_cir_ref,
    left(trim(new.response), 320),
    'Clarification Response',
    new.circular_id,
    false
  );

  return new;
end;
$$;

drop trigger if exists trg_notify_student_on_feedback_reply on public.feedback;
create trigger trg_notify_student_on_feedback_reply
  after update of response, status on public.feedback
  for each row execute function public.notify_student_on_feedback_reply();

-- Private Supabase Storage bucket for uploaded PDF/DOCX circulars
insert into storage.buckets (id, name, public)
values ('circular-documents', 'circular-documents', false)
on conflict (id) do update set public = false;

drop policy if exists "Authenticated users read circular documents" on storage.objects;
drop policy if exists "Authorized users read circular documents" on storage.objects;
drop policy if exists "Admins upload circular documents" on storage.objects;
drop policy if exists "Admins delete circular documents" on storage.objects;

create policy "Authorized users read circular documents" on storage.objects
  for select using (
    bucket_id = 'circular-documents'
    and (
      public.is_admin()
      or (
        auth.uid() is not null
        and exists (
          select 1
          from public.circular_versions cv
          join public.circulars c on c.id = cv.circular_id
          where cv.file_path = storage.objects.name
            and c.status = 'Published'
        )
      )
    )
  );
create policy "Admins upload circular documents" on storage.objects
  for insert with check (bucket_id = 'circular-documents' and public.is_admin());
create policy "Admins delete circular documents" on storage.objects
  for delete using (bucket_id = 'circular-documents' and public.is_admin());

-- Reference Seed Data: Departments & Programmes
insert into public.departments (department_name, department_code)
values
  ('Computer Science & Engineering', 'CSE'),
  ('Electronics & Communication', 'ECE'),
  ('Registrar & Examination Office', 'REG'),
  ('All Departments', 'ALL')
on conflict (department_code) do nothing;

insert into public.programmes (department_id, programme_name, programme_code)
select d.id, v.programme_name, v.programme_code
from (
  values
    ('CSE', 'B.Tech Computer Science', 'BTCSE'),
    ('CSE', 'M.Tech Artificial Intelligence', 'MTAI'),
    ('ECE', 'B.Tech Electronics', 'BTECE'),
    ('ALL', 'All Programmes', 'ALL')
) as v(dept_code, programme_name, programme_code)
join public.departments d on d.department_code = v.dept_code
on conflict (programme_code) do nothing;

-- Stage 6: Realtime Publication, Reminder Dispatches & Database-Driven Admin Analytics RPC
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
