-- Admin tools for zone chiefs (in the app: Menu → Admin; on a computer: the web admin).
-- Every function checks the caller is an admin of that zone. A zone always keeps at least one admin.

-- Members of a zone, for its admins: unit, admin or not, when they joined, and their sign-in email
-- (so a chief can tell who is who — shown only to admins, never on scene).
create or replace function public.zone_admin_members(p_group uuid)
returns table (user_id uuid, email text, unit text, is_admin boolean, joined_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_zone_admin(p_group) then raise exception 'Zone admins only'; end if;
  return query
    select m.user_id, u.email::text, m.unit, m.is_admin, m.joined_at
    from zone_members m join auth.users u on u.id = m.user_id
    where m.group_id = p_group order by m.is_admin desc, m.unit, u.email;
end $$;

create or replace function public.zone_set_admin(p_group uuid, p_user uuid, p_admin boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_zone_admin(p_group) then raise exception 'Zone admins only'; end if;
  if not p_admin and (select count(*) from zone_members where group_id = p_group and is_admin and user_id <> p_user) = 0 then
    raise exception 'A zone needs at least one admin — make someone else admin first';
  end if;
  update zone_members set is_admin = p_admin where group_id = p_group and user_id = p_user;
end $$;

create or replace function public.zone_remove_member(p_group uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_zone_admin(p_group) then raise exception 'Zone admins only'; end if;
  if (select is_admin from zone_members where group_id = p_group and user_id = p_user)
     and (select count(*) from zone_members where group_id = p_group and is_admin and user_id <> p_user) = 0 then
    raise exception 'A zone needs at least one admin — make someone else admin first';
  end if;
  delete from zone_members where group_id = p_group and user_id = p_user;
end $$;

-- New invite code (the old one stops working — use it if a code got passed around too far).
create or replace function public.zone_new_invite(p_group uuid)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare c text;
begin
  if not public.is_zone_admin(p_group) then raise exception 'Zone admins only'; end if;
  loop
    c := substr(translate(upper(encode(extensions.gen_random_bytes(9), 'base64')), '+/=0O1IL', ''), 1, 6);
    exit when length(c) = 6 and not exists (select 1 from zone_groups z where z.invite_code = c);
  end loop;
  update zone_groups set invite_code = c where id = p_group;
  return c;
end $$;

create or replace function public.zone_rename(p_group uuid, p_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_zone_admin(p_group) then raise exception 'Zone admins only'; end if;
  if length(trim(p_name)) not between 2 and 60 then raise exception 'Name must be 2–60 characters'; end if;
  update zone_groups set name = trim(p_name) where id = p_group;
end $$;

revoke all on function public.zone_admin_members(uuid), public.zone_set_admin(uuid, uuid, boolean),
  public.zone_remove_member(uuid, uuid), public.zone_new_invite(uuid), public.zone_rename(uuid, text) from public, anon;
grant execute on function public.zone_admin_members(uuid), public.zone_set_admin(uuid, uuid, boolean),
  public.zone_remove_member(uuid, uuid), public.zone_new_invite(uuid), public.zone_rename(uuid, text) to authenticated;
