-- Preplan photos (one per spot — e.g. the department's photo of a shut-off) and preplan PDFs.
-- Files live in the private 'preplan-media' bucket under <preplan id>/<file>. Whoever can see the preplan row
-- can download its files (the preplans table's own RLS decides that); whoever can edit the preplan can upload.
-- Sizes kept small on purpose: the app shrinks photos to ~200 KB before upload; PDFs max 15 MB.

alter table public.preplans
  add column if not exists docs jsonb not null default '[]'::jsonb
  check (jsonb_typeof(docs) = 'array' and jsonb_array_length(docs) <= 6);   -- [{ "path", "bytes", "label" }]

-- docs are content too: changing them sends an approved preplan back to draft.
create or replace function public.preplan_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' and new.status = 'approved' and old.status = 'approved'
     and (new.name, new.kind, new.address, new.lat, new.lng, new.notes, new.spots, new.contacts, new.docs)
         is distinct from (old.name, old.kind, old.address, old.lat, old.lng, old.notes, old.spots, old.contacts, old.docs) then
    new.status := 'draft'; new.approved_by := null; new.approved_at := null;
  end if;
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved') then
    new.approved_at := now(); new.approved_by := auth.uid();
  end if;
  return new;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('preplan-media', 'preplan-media', false, 15728640, array['image/jpeg', 'application/pdf'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- First folder of the path = preplan id. Reading the preplan row through RLS = allowed to read its files.
create or replace function public.preplan_of(path text) returns uuid language sql immutable as $$
  select case when split_part(path, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(path, '/', 1)::uuid end;
$$;

drop policy if exists "preplan media read" on storage.objects;
create policy "preplan media read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'preplan-media' and exists (select 1 from public.preplans p where p.id = public.preplan_of(name)));

drop policy if exists "preplan media write" on storage.objects;
create policy "preplan media write" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'preplan-media' and exists (
    select 1 from public.preplans p where p.id = public.preplan_of(name)
      and (public.is_zone_admin(p.group_id) or p.group_id = '00000000-0000-0000-0000-0000000000be')));

drop policy if exists "preplan media delete" on storage.objects;
create policy "preplan media delete" on storage.objects for delete to anon, authenticated
  using (bucket_id = 'preplan-media' and exists (
    select 1 from public.preplans p where p.id = public.preplan_of(name)
      and (public.is_zone_admin(p.group_id) or p.group_id = '00000000-0000-0000-0000-0000000000be')));

-- Close it before launch (with 0011's lines): drop the open-zone part of the two policies above and the anon role.
