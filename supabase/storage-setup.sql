-- One-time Supabase Storage setup for PDF uploads.
--
-- Run this in the Supabase dashboard's SQL editor (Database → SQL Editor).
-- It can't run through Prisma: DATABASE_URL points at the app's own Postgres,
-- which has no `storage` schema — that schema lives in the Supabase project
-- that provides auth. The script is idempotent, so re-running it is safe.

-- The bucket is private: nothing in it is reachable without a signed URL
-- minted server-side for a logged-in owner. The size limit mirrors
-- MAX_PDF_BYTES in lib/limits.ts (25MB) and is the real enforcement point —
-- the client-side check there only exists to fail fast with a nicer message.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pdfs', 'pdfs', false, 26214400, array['application/pdf'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Every object is stored under a first path segment equal to its owner's auth
-- uid (see pdfObjectPath in lib/storage.ts), so "the folder is your uid" is
-- the whole access rule. Without these policies the app's signed-upload and
-- signed-read calls are rejected, since they run as the `authenticated` role
-- rather than as a service key.
drop policy if exists "pdfs_select_own" on storage.objects;
create policy "pdfs_select_own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'pdfs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "pdfs_insert_own" on storage.objects;
create policy "pdfs_insert_own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'pdfs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "pdfs_update_own" on storage.objects;
create policy "pdfs_update_own"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'pdfs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "pdfs_delete_own" on storage.objects;
create policy "pdfs_delete_own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'pdfs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
