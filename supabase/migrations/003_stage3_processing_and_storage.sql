-- CircularDiff Migration 003: Stage 3 Processing Status, File Metadata & Hardened Private Storage Access
-- Safe to re-run (idempotent) in Supabase SQL Editor.

alter table public.circular_versions
  add column if not exists processing_status text not null default 'Pending',
  add column if not exists processing_error text,
  add column if not exists file_size_bytes bigint,
  add column if not exists mime_type text;

alter table public.circular_versions
  drop constraint if exists circular_versions_processing_status_check;

alter table public.circular_versions
  add constraint circular_versions_processing_status_check
  check (processing_status in ('Pending', 'Uploading', 'Extracting Text', 'AI Processing', 'Completed', 'Failed'));

-- Ensure private storage bucket exists and stays non-public
insert into storage.buckets (id, name, public)
values ('circular-documents', 'circular-documents', false)
on conflict (id) do update set public = false;

-- Restrict student downloads from private bucket to Published circulars only; admins can read all
drop policy if exists "Authenticated users read circular documents" on storage.objects;
drop policy if exists "Authorized users read circular documents" on storage.objects;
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
