-- Departments. A department owns its preplans. Its people join with the department code (personal phones and rig
-- iPads alike). A department joins zones with the zone's invite code; then everyone in the department is in that
-- zone (scenes, alerts) and every zone member gets the department's approved preplans.
--
-- Who sees a preplan:  the owning department's members  +  members of every zone the department is in
--                      (+ anyone on a live scene that uses it, from 0011). Drafts: the department's admins only.
-- Who edits:           the owning department's admins (chiefs).

create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 60),         -- "Vista Fire"
  join_code text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.department_members (
  department_id uuid not null references public.departments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  is_admin boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (department_id, user_id)
);
create table if not exists public.zone_departments (
  group_id uuid not null references public.zone_groups(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, department_id)
);
create index if not exists department_members_user on public.department_members (user_id);
create index if not exists zone_departments_dept on public.zone_departments (department_id);

alter table public.departments enable row level security;
alter table public.department_members enable row level security;
alter table public.zone_departments enable row level security;

create or replace function public.is_dept_member(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from department_members where department_id = d and user_id = auth.uid());
$$;
create or replace function public.is_dept_admin(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from department_members where department_id = d and user_id = auth.uid() and is_admin);
$$;

-- Zone membership now also comes through your department.
create or replace function public.is_zone_member(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from zone_members where group_id = g and user_id = auth.uid())
      or exists (select 1 from zone_departments zd join department_members dm on dm.department_id = zd.department_id
                 where zd.group_id = g and dm.user_id = auth.uid());
$$;
-- Everyone in a zone (direct or through a department) — used for scene alerts.
create or replace function public.zone_user_ids(g uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select user_id from zone_members where group_id = g
  union
  select dm.user_id from zone_departments zd join department_members dm on dm.department_id = zd.department_id where zd.group_id = g;
$$;
-- Can I see this department's approved preplans? (member, or in a zone with it)
create or replace function public.shares_zone_with_dept(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_dept_member(d) or exists (
    select 1 from zone_departments zd where zd.department_id = d and public.is_zone_member(zd.group_id));
$$;

drop policy if exists "members read department" on public.departments;
create policy "members read department" on public.departments for select using (public.shares_zone_with_dept(id));
drop policy if exists "members read dept members" on public.department_members;
create policy "members read dept members" on public.department_members for select using (user_id = auth.uid() or public.is_dept_admin(department_id));
drop policy if exists "leave department" on public.department_members;
create policy "leave department" on public.department_members for delete using (user_id = auth.uid());
drop policy if exists "read zone departments" on public.zone_departments;
create policy "read zone departments" on public.zone_departments for select using (public.is_zone_member(group_id) or public.is_dept_member(department_id));
grant select on public.departments, public.zone_departments to authenticated;
grant select, delete on public.department_members to authenticated;

-- ---- Preplans are owned by a department ----
alter table public.preplans alter column group_id drop not null;   -- kept only for the open beta zone
alter table public.preplans add column if not exists department_id uuid references public.departments(id) on delete cascade;
create index if not exists preplans_dept on public.preplans (department_id, status);
alter table public.preplans drop constraint if exists preplans_owner;
alter table public.preplans add constraint preplans_owner check (department_id is not null or group_id is not null);

drop policy if exists "members read approved preplans" on public.preplans;
create policy "members read approved preplans" on public.preplans for select using (
  (department_id is not null and ((status = 'approved' and public.shares_zone_with_dept(department_id)) or public.is_dept_admin(department_id)))
  or (department_id is null and group_id is not null and ((status = 'approved' and public.is_zone_member(group_id)) or public.is_zone_admin(group_id))));
drop policy if exists "admins add preplans" on public.preplans;
create policy "admins add preplans" on public.preplans for insert with check (
  created_by = auth.uid() and (
    (department_id is not null and public.is_dept_admin(department_id))
    or (department_id is null and group_id is not null and public.is_zone_admin(group_id))));
drop policy if exists "admins edit preplans" on public.preplans;
create policy "admins edit preplans" on public.preplans for update
  using ((department_id is not null and public.is_dept_admin(department_id)) or (department_id is null and public.is_zone_admin(group_id)))
  with check ((department_id is not null and public.is_dept_admin(department_id)) or (department_id is null and public.is_zone_admin(group_id)));
drop policy if exists "admins delete preplans" on public.preplans;
create policy "admins delete preplans" on public.preplans for delete
  using ((department_id is not null and public.is_dept_admin(department_id)) or (department_id is null and public.is_zone_admin(group_id)));

-- Photo / PDF uploads follow the same "can edit" rule.
drop policy if exists "preplan media write" on storage.objects;
create policy "preplan media write" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'preplan-media' and exists (
    select 1 from public.preplans p where p.id = public.preplan_of(name)
      and ((p.department_id is not null and public.is_dept_admin(p.department_id))
        or (p.department_id is null and (public.is_zone_admin(p.group_id) or p.group_id = '00000000-0000-0000-0000-0000000000be')))));
drop policy if exists "preplan media delete" on storage.objects;
create policy "preplan media delete" on storage.objects for delete to anon, authenticated
  using (bucket_id = 'preplan-media' and exists (
    select 1 from public.preplans p where p.id = public.preplan_of(name)
      and ((p.department_id is not null and public.is_dept_admin(p.department_id))
        or (p.department_id is null and (public.is_zone_admin(p.group_id) or p.group_id = '00000000-0000-0000-0000-0000000000be')))));

-- ---- Department functions ----
create or replace function public.new_code() returns text language plpgsql volatile set search_path = public, extensions as $$
declare c text;
begin
  loop
    c := substr(translate(upper(encode(extensions.gen_random_bytes(9), 'base64')), '+/=0O1IL', ''), 1, 6);
    exit when length(c) = 6 and not exists (select 1 from zone_groups z where z.invite_code = c)
                            and not exists (select 1 from departments d where d.join_code = c);
  end loop;
  return c;
end $$;

-- Start a department (you become its admin).
create or replace function public.create_department(p_name text)
returns table (id uuid, join_code text) language plpgsql security definer set search_path = public as $$
declare d uuid; c text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  c := public.new_code();
  insert into departments (name, join_code, created_by) values (trim(p_name), c, auth.uid()) returning departments.id into d;
  insert into department_members (department_id, user_id, is_admin) values (d, auth.uid(), true);
  return query select d, c;
end $$;

-- Join your department with its code (crews, personal phones and rig iPads).
create or replace function public.join_department(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare d uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select x.id into d from departments x where x.join_code = upper(trim(p_code));
  if d is null then raise exception 'No department with that code'; end if;
  insert into department_members (department_id, user_id) values (d, auth.uid()) on conflict do nothing;
  return d;
end $$;

-- A department chief puts the whole department in a zone, with the zone's invite code.
create or replace function public.department_join_zone(p_department uuid, p_zone_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if not public.is_dept_admin(p_department) then raise exception 'Department admins only'; end if;
  select z.id into g from zone_groups z where z.invite_code = upper(trim(p_zone_code));
  if g is null then raise exception 'No zone with that code'; end if;
  insert into zone_departments (group_id, department_id) values (g, p_department) on conflict do nothing;
  return g;
end $$;

-- Take a department out of a zone (its chief, or the zone's admin).
create or replace function public.department_leave_zone(p_department uuid, p_zone uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_dept_admin(p_department) or public.is_zone_admin(p_zone)) then raise exception 'Admins only'; end if;
  delete from zone_departments where group_id = p_zone and department_id = p_department;
end $$;

-- Department admin tools: members (with sign-in email, admins only), admin rights, remove, new code, rename.
create or replace function public.dept_admin_members(p_department uuid)
returns table (user_id uuid, email text, is_admin boolean, joined_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_dept_admin(p_department) then raise exception 'Department admins only'; end if;
  return query select m.user_id, u.email::text, m.is_admin, m.joined_at
    from department_members m join auth.users u on u.id = m.user_id
    where m.department_id = p_department order by m.is_admin desc, u.email;
end $$;
create or replace function public.dept_set_admin(p_department uuid, p_user uuid, p_admin boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_dept_admin(p_department) then raise exception 'Department admins only'; end if;
  if not p_admin and (select count(*) from department_members where department_id = p_department and is_admin and user_id <> p_user) = 0 then
    raise exception 'A department needs at least one admin — make someone else admin first';
  end if;
  update department_members set is_admin = p_admin where department_id = p_department and user_id = p_user;
end $$;
create or replace function public.dept_remove_member(p_department uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_dept_admin(p_department) then raise exception 'Department admins only'; end if;
  if (select is_admin from department_members where department_id = p_department and user_id = p_user)
     and (select count(*) from department_members where department_id = p_department and is_admin and user_id <> p_user) = 0 then
    raise exception 'A department needs at least one admin — make someone else admin first';
  end if;
  delete from department_members where department_id = p_department and user_id = p_user;
end $$;
create or replace function public.dept_new_code(p_department uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not public.is_dept_admin(p_department) then raise exception 'Department admins only'; end if;
  c := public.new_code();
  update departments set join_code = c where id = p_department;
  return c;
end $$;
create or replace function public.dept_rename(p_department uuid, p_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_dept_admin(p_department) then raise exception 'Department admins only'; end if;
  if length(trim(p_name)) not between 2 and 60 then raise exception 'Name must be 2–60 characters'; end if;
  update departments set name = trim(p_name) where id = p_department;
end $$;

-- My departments, with my role and their zones — one call for the app.
create or replace function public.my_departments()
returns table (id uuid, name text, join_code text, is_admin boolean, zones jsonb)
language sql stable security definer set search_path = public as $$
  select d.id, d.name, case when m.is_admin then d.join_code else '' end, m.is_admin,
    coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name) order by g.name)
              from zone_departments zd join zone_groups g on g.id = zd.group_id where zd.department_id = d.id), '[]'::jsonb)
  from department_members m join departments d on d.id = m.department_id
  where m.user_id = auth.uid() order by d.name;
$$;

-- Departments in a zone (for the zone's admins and members).
create or replace function public.zone_department_list(p_zone uuid)
returns table (id uuid, name text) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_zone_member(p_zone) then raise exception 'Zone members only'; end if;
  return query select d.id, d.name from zone_departments zd join departments d on d.id = zd.department_id
    where zd.group_id = p_zone order by d.name;
end $$;

revoke all on function public.new_code() from public, anon, authenticated;
grant execute on function public.create_department(text), public.join_department(text), public.department_join_zone(uuid, text),
  public.department_leave_zone(uuid, uuid), public.dept_admin_members(uuid), public.dept_set_admin(uuid, uuid, boolean),
  public.dept_remove_member(uuid, uuid), public.dept_new_code(uuid), public.dept_rename(uuid, text), public.my_departments(),
  public.zone_department_list(uuid), public.is_dept_member(uuid), public.is_dept_admin(uuid), public.shares_zone_with_dept(uuid) to authenticated;

-- ---- Scene alerts reach department members too (same function as 0008, recipients widened) ----

create or replace function public.zone_push() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  title text; body text; msgs jsonb;
begin
  if tg_op = 'INSERT' then
    title := 'Zone scene: ' || coalesce(nullif(new.unit, ''), 'unit not set');
    body := coalesce(nullif(new.vehicle, ''), 'Vehicle not set')
      || case when new.place <> '' then ' · ' || new.place else '' end
      || case when new.wind_from_deg is not null then ' · wind from ' || (array['N','NE','E','SE','S','SW','W','NW'])[((round(new.wind_from_deg / 45.0)::int % 8) + 1)] else '' end;
  elsif new.status = 'active' and new.wind_from_deg is distinct from old.wind_from_deg and new.wind_from_deg is not null then
    title := 'Wind changed: ' || coalesce(nullif(new.unit, ''), 'zone scene');
    body := 'Now from ' || (array['N','NE','E','SE','S','SW','W','NW'])[((round(new.wind_from_deg / 45.0)::int % 8) + 1)] || ' · ' || coalesce(nullif(new.vehicle, ''), '');
  else
    return new;
  end if;

  select jsonb_agg(jsonb_build_object(
      'to', t.token, 'title', title, 'body', body, 'sound', 'default',
      'priority', 'high', 'interruptionLevel', 'time-sensitive',
      'data', jsonb_build_object('url', '/command?incident=' || new.id::text)))
    into msgs
  from push_tokens t
  where t.zone_alerts
    and t.token is distinct from new.sender_token
    and (new.group_id = '00000000-0000-0000-0000-0000000000be'
         or t.user_id in (select public.zone_user_ids(new.group_id)));

  if msgs is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := msgs,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb);
  end if;
  return new;
exception when others then
  raise warning 'zone_push failed: %', sqlerrm; -- a notification problem must never block a share
  return new;
end $$;

drop trigger if exists zone_push on public.zone_incidents;
create trigger zone_push after insert or update on public.zone_incidents for each row execute function public.zone_push();
