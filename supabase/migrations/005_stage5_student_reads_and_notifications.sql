-- Stage 5: Student Read/Unread Persistence, Full-Text Search, Strict Student RLS, and Automatic Notification Triggers
-- Safe to run on existing databases after 001–004.

-- 1. Persist student Read/Unread status per circular & version
create table if not exists public.circular_reads (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete cascade,
  circular_id uuid not null references public.circulars(id) on delete cascade,
  last_read_version integer not null default 1,
  read_at timestamptz not null default now(),
  unique (student_id, circular_id)
);

create index if not exists idx_circular_reads_student
  on public.circular_reads (student_id, circular_id);

alter table public.circular_reads enable row level security;

drop policy if exists "Students manage own circular reads" on public.circular_reads;
create policy "Students manage own circular reads" on public.circular_reads
  for all
  using (auth.uid() = student_id)
  with check (
    auth.uid() = student_id
    and exists (
      select 1 from public.circulars c
      where c.id = circular_id and c.status = 'Published'
    )
  );

-- 2. Harden Bookmarks & Feedback RLS so students may only bookmark or ask questions on Published circulars
drop policy if exists "Students manage own bookmarks" on public.bookmarks;
create policy "Students manage own bookmarks" on public.bookmarks
  for all
  using (auth.uid() = student_id)
  with check (
    auth.uid() = student_id
    and exists (
      select 1 from public.circulars c
      where c.id = circular_id and c.status = 'Published'
    )
  );

drop policy if exists "Students insert feedback" on public.feedback;
create policy "Students insert feedback" on public.feedback
  for insert
  with check (
    auth.uid() = student_id
    and exists (
      select 1 from public.circulars c
      where c.id = circular_id and c.status = 'Published'
    )
  );

-- 3. Preserve academic_year from signup metadata in handle_new_user()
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

-- 4. Full-Text Search Indexes & Authorized Published Circular Search RPC
create index if not exists idx_circulars_title_fts
  on public.circulars using gin (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(circular_number, '')));

create index if not exists idx_circular_versions_text_fts
  on public.circular_versions using gin (to_tsvector('english', coalesce(extracted_text, '') || ' ' || coalesce(ai_summary, '')));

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

-- 5. Automatic Notifications on New / Revised Published Circulars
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

  -- Trigger only when newly published OR when current_version_id changes on a published circular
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

-- 6. Automatic Notification when Admin Responds to Student Clarification Feedback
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

-- 7. Enable Realtime updates for student notifications & published circulars (safe if already added)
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
