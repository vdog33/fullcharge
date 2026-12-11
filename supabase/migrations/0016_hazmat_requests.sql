-- Request hazmat on a shared scene. Hazmat isn't needed on first arrival (crews handle the fire) — it's called for
-- clean-up / mitigation, often from another agency (e.g. county hazmat contracted from San Diego City). So hazmat
-- doesn't see the whole zone: an officer on a shared scene requests a hazmat team for THAT scene only.
--
--  * A hazmat team is a department whose chief ticked "We're a hazmat team" (departments.is_hazmat).
--  * Anyone who can see the scene can request one; the team's members get an alert and can open that scene
--    (map, zone, wind, cut sheet / preplan, check-ins) until it's cleared or times out. Then access ends.

alter table public.departments add column if not exists is_hazmat boolean not null default false;

create table if not exists public.incident_requests (
  incident_id uuid not null references public.zone_incidents(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete cascade,
  requested_by uuid references auth.users(id) on delete set null,
  sender_token text,                                  -- the requesting phone doesn't alert itself
  created_at timestamptz not null default now(),
  primary key (incident_id, department_id)
);
alter table public.incident_requests enable row level security;

-- A hazmat team member may see a scene their team was requested to, while it's live.
create or replace function public.requested_to_me(i uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from incident_requests r join department_members m on m.department_id = r.department_id
                 join zone_incidents z on z.id = r.incident_id
                 where r.incident_id = i and m.user_id = auth.uid() and z.status = 'active' and z.expires_at > now());
$$;

drop policy if exists "requested hazmat reads incident" on public.zone_incidents;
create policy "requested hazmat reads incident" on public.zone_incidents for select using (public.requested_to_me(id));

-- Check-ins (who's coming) follow scene visibility — hazmat can show they're coming too.
create or replace function public.can_see_incident(i uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from zone_incidents z where z.id = i
    and (z.group_id = '00000000-0000-0000-0000-0000000000be' or is_zone_member(z.group_id)))
    or public.requested_to_me(i);
$$;

-- Who was requested on a scene: visible to anyone who can see the scene.
drop policy if exists "scene viewers see requests" on public.incident_requests;
create policy "scene viewers see requests" on public.incident_requests for select using (public.can_see_incident(incident_id));
grant select on public.incident_requests to authenticated, anon;

-- Hazmat teams to pick from (name only).
create or replace function public.hazmat_teams() returns table (id uuid, name text)
language sql stable security definer set search_path = public as $$
  select d.id, d.name from departments d where d.is_hazmat order by d.name;
$$;

-- Request a team for a scene I can see.
create or replace function public.request_hazmat(p_incident uuid, p_department uuid, p_sender_token text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_see_incident(p_incident) then raise exception 'You can only request hazmat on a scene you can see'; end if;
  if not exists (select 1 from zone_incidents where id = p_incident and status = 'active' and expires_at > now()) then
    raise exception 'This scene has ended';
  end if;
  if not exists (select 1 from departments where id = p_department and is_hazmat) then raise exception 'That is not a hazmat team'; end if;
  insert into incident_requests (incident_id, department_id, requested_by, sender_token)
  values (p_incident, p_department, auth.uid(), p_sender_token) on conflict do nothing;
end $$;

-- A department chief marks the department as a hazmat team (or not).
create or replace function public.dept_set_hazmat(p_department uuid, p_hazmat boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_dept_admin(p_department) then raise exception 'Department admins only'; end if;
  update departments set is_hazmat = p_hazmat where id = p_department;
end $$;

-- my_departments now says whether each is a hazmat team.
drop function if exists public.my_departments();
create or replace function public.my_departments()
returns table (id uuid, name text, join_code text, is_admin boolean, zones jsonb, is_hazmat boolean)
language sql stable security definer set search_path = public as $$
  select d.id, d.name, case when m.is_admin then d.join_code else '' end, m.is_admin,
    coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name) order by g.name)
              from zone_departments zd join zone_groups g on g.id = zd.group_id where zd.department_id = d.id), '[]'::jsonb),
    d.is_hazmat
  from department_members m join departments d on d.id = m.department_id
  where m.user_id = auth.uid() order by d.name;
$$;

-- Alert the requested team (same custom sound as a new zone scene).
create or replace function public.hazmat_push() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare z zone_incidents; msgs jsonb;
begin
  select * into z from zone_incidents where id = new.incident_id;
  select jsonb_agg(jsonb_build_object(
      'to', t.token, 'sound', 'fc_scene.wav', 'priority', 'high', 'interruptionLevel', 'time-sensitive',
      'title', 'Hazmat requested: ' || coalesce(nullif(z.unit, ''), 'zone scene'),
      'body', coalesce(nullif(z.vehicle, ''), 'Vehicle not set') || case when z.place <> '' then ' · ' || z.place else '' end,
      'data', jsonb_build_object('url', '/command?incident=' || z.id::text)))
    into msgs
  from push_tokens t
  where t.zone_alerts and t.token is distinct from new.sender_token
    and t.user_id in (select user_id from department_members where department_id = new.department_id);
  if msgs is not null then
    perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := msgs,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb);
  end if;
  return new;
exception when others then
  raise warning 'hazmat_push failed: %', sqlerrm; -- an alert problem must never block the request
  return new;
end $$;
drop trigger if exists hazmat_push on public.incident_requests;
create trigger hazmat_push after insert on public.incident_requests for each row execute function public.hazmat_push();

revoke execute on function public.hazmat_teams(), public.request_hazmat(uuid, uuid, text), public.dept_set_hazmat(uuid, boolean),
  public.my_departments(), public.hazmat_push() from public, anon;
grant execute on function public.hazmat_teams(), public.request_hazmat(uuid, uuid, text), public.dept_set_hazmat(uuid, boolean),
  public.my_departments() to authenticated;
grant execute on function public.requested_to_me(uuid) to anon, authenticated; -- used by row policies
