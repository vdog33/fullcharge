-- Preplan site details in NFPA 1620's groups (site and building · occupants · water supply and fire protection ·
-- special hazards · battery / charging site). Short answers in the chief's own words; keys in src/lib/preplans-core.ts
-- (DETAIL_FIELDS). NOT YET APPLIED — owner approves first. After applying, set DETAILS_LIVE = true in preplans-core.ts.
alter table public.preplans add column if not exists details jsonb not null default '{}'::jsonb;
alter table public.preplans drop constraint if exists preplans_details_check;
alter table public.preplans add constraint preplans_details_check
  check (jsonb_typeof(details) = 'object' and length(details::text) <= 6000);

-- Same rule as before: any edit (now including details) sends an approved preplan back to draft.
create or replace function public.preplan_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' and new.status = 'approved' and old.status = 'approved'
     and (new.name, new.kind, new.address, new.lat, new.lng, new.notes, new.spots, new.contacts, new.details)
         is distinct from (old.name, old.kind, old.address, old.lat, old.lng, old.notes, old.spots, old.contacts, old.details) then
    new.status := 'draft'; new.approved_by := null; new.approved_at := null;
  end if;
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved') then
    new.approved_at := now(); new.approved_by := auth.uid();
  end if;
  return new;
end $$;
