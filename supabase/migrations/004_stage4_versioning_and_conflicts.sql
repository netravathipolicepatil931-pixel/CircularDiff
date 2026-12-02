-- Stage 4 Migration: Immutable Version Preservation & Admin Conflict Authority Fields

-- 1. Add authoritative circular determination columns to circular_conflicts
alter table public.circular_conflicts
  add column if not exists authoritative_circular_id uuid references public.circulars(id) on delete set null,
  add column if not exists resolution_decision text not null default 'None'
    check (resolution_decision in (
      'None',
      'Circular A Authoritative',
      'Circular B Authoritative',
      'Clarification Issued',
      'Superseded',
      'False Positive'
    ));

-- 2. Trigger to preserve immutable version file metadata once inserted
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

-- 3. Additional indexes for conflict review and duplicate lookup
create index if not exists idx_circulars_reference_number on public.circulars (lower(circular_number));
create index if not exists idx_conflicts_status_severity on public.circular_conflicts (review_status, severity);
