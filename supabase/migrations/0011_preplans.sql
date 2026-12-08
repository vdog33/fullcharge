-- Preplans: target hazards (e.g. SDG&E Melrose facility) and charging / battery sites.
-- A chief writes the preplan: the site on the map, marked spots (shut-offs, battery rooms, chargers, Knox box…),
-- facility contacts and notes. On scene it shows on the map and takes the cut sheet's place in command view.
--
-- Who sees what:
--   * A preplan belongs to one zone group. Members of that zone see it once it's APPROVED.
--   * Zone admins (the chiefs) add, edit and approve. Drafts are seen only by the zone's admins.
--   * Department-only preplans and per-department keys come with the department/zone key work (backend list);
--     until then the zone group is the owner.
-- Content is the chief's own words — FULLCHARGE never writes or edits preplan text.

create table if not exists public.preplans (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.zone_groups(id) on delete cascade,
  kind text not null default 'target_hazard' check (kind in ('target_hazard', 'charging', 'bess', 'other')),
  name text not null check (length(trim(name)) between 2 and 80),           -- "SDG&E Melrose"
  address text not null default '' check (length(address) <= 160),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  notes text not null default '' check (length(notes) <= 4000),
  -- [{ "id", "kind", "label", "lat", "lng", "note" }] — kinds in src/lib/preplans-core.ts
  spots jsonb not null default '[]'::jsonb check (jsonb_typeof(spots) = 'array' and jsonb_array_length(spots) <= 60),
  -- [{ "label": "Control room 24/7", "phone": "+17605550100" }]  — roles, not personal names
  contacts jsonb not null default '[]'::jsonb check (jsonb_typeof(contacts) = 'array' and jsonb_array_length(contacts) <= 12),
  status text not null default 'draft' check (status in ('draft', 'approved')),
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists preplans_group on public.preplans (group_id, status);

alter table public.preplans enable row level security;

create or replace function public.is_zone_admin(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from zone_members where group_id = g and user_id = auth.uid() and is_admin);
$$;

drop policy if exists "members read approved preplans" on public.preplans;
create policy "members read approved preplans" on public.preplans for select
  using ((status = 'approved' and public.is_zone_member(group_id)) or public.is_zone_admin(group_id));
-- Departments coming in from outside the zone (mutual / auto aid): they don't get the zone's preplans — only the one
-- that's on a live scene they can see. While a shared incident points at a preplan (vehicle_ref = 'preplan:<id>'),
-- anyone who can read that incident can read that preplan. When the scene ends or times out, access ends with it.
-- (zone_incidents' own RLS decides who can see the incident, so this follows any later cross-zone scene sharing.)
drop policy if exists "scene viewers read its preplan" on public.preplans;
create policy "scene viewers read its preplan" on public.preplans for select using (
  status = 'approved' and exists (
    select 1 from public.zone_incidents i
    where i.vehicle_ref = 'preplan:' || preplans.id::text and i.status = 'active' and i.expires_at > now()));

drop policy if exists "admins add preplans" on public.preplans;
create policy "admins add preplans" on public.preplans for insert
  with check (public.is_zone_admin(group_id) and created_by = auth.uid());
drop policy if exists "admins edit preplans" on public.preplans;
create policy "admins edit preplans" on public.preplans for update
  using (public.is_zone_admin(group_id)) with check (public.is_zone_admin(group_id));
drop policy if exists "admins delete preplans" on public.preplans;
create policy "admins delete preplans" on public.preplans for delete using (public.is_zone_admin(group_id));

-- Any edit sends the preplan back to draft unless that same update approves it — so an approved preplan
-- can't change on scene without a chief looking at it again.
create or replace function public.preplan_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' and new.status = 'approved' and old.status = 'approved'
     and (new.name, new.kind, new.address, new.lat, new.lng, new.notes, new.spots, new.contacts)
         is distinct from (old.name, old.kind, old.address, old.lat, old.lng, old.notes, old.spots, old.contacts) then
    new.status := 'draft'; new.approved_by := null; new.approved_at := null;
  end if;
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved') then
    new.approved_at := now(); new.approved_by := auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists preplan_touch on public.preplans;
create trigger preplan_touch before insert or update on public.preplans for each row execute function public.preplan_touch();

grant select, insert, update, delete on public.preplans to authenticated;
grant execute on function public.is_zone_admin(uuid) to authenticated;

-- BETA ONLY: the open test zone (0007) has no admins, so anyone on the beta can add, edit and approve
-- test preplans there. Never put a real facility's contacts in the open zone.
drop policy if exists "open zone preplans read" on public.preplans;
create policy "open zone preplans read" on public.preplans for select to anon, authenticated
  using (group_id = '00000000-0000-0000-0000-0000000000be');
drop policy if exists "open zone preplans write" on public.preplans;
create policy "open zone preplans write" on public.preplans for all to anon, authenticated
  using (group_id = '00000000-0000-0000-0000-0000000000be') with check (group_id = '00000000-0000-0000-0000-0000000000be');
grant select, insert, update, delete on public.preplans to anon;

-- Close it before launch:
--   drop policy "open zone preplans read" on public.preplans;
--   drop policy "open zone preplans write" on public.preplans;
--   revoke select, insert, update, delete on public.preplans from anon;
