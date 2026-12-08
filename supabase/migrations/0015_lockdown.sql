-- Security advisor follow-up for 0011–0014.
-- 1. Action functions (create / join / admin tools) are for signed-in users only — Postgres lets everyone (PUBLIC)
--    run new functions by default. Each one also checks who's asking, but signed-out callers shouldn't reach them.
--    The is_* / shares_* / preplan_of checks stay callable: row policies run them for every request, signed in or not
--    (they simply answer "no" for a signed-out caller).
-- 2. zone_user_ids (everyone in a zone) is only for the alert trigger — nobody calls it directly.
-- 3. Fixed search_path on the remaining helper functions.
revoke execute on function public.create_department(text), public.join_department(text), public.department_join_zone(uuid, text),
  public.department_leave_zone(uuid, uuid), public.dept_admin_members(uuid), public.dept_set_admin(uuid, uuid, boolean),
  public.dept_remove_member(uuid, uuid), public.dept_new_code(uuid), public.dept_rename(uuid, text), public.my_departments(),
  public.zone_department_list(uuid) from public, anon;
grant execute on function public.create_department(text), public.join_department(text), public.department_join_zone(uuid, text),
  public.department_leave_zone(uuid, uuid), public.dept_admin_members(uuid), public.dept_set_admin(uuid, uuid, boolean),
  public.dept_remove_member(uuid, uuid), public.dept_new_code(uuid), public.dept_rename(uuid, text), public.my_departments(),
  public.zone_department_list(uuid) to authenticated;

revoke execute on function public.zone_user_ids(uuid) from public, anon, authenticated;
revoke execute on function public.zone_push() from public, anon, authenticated;

alter function public.preplan_touch() set search_path = public;
alter function public.preplan_of(text) set search_path = public;
alter function public.zone_incident_touch() set search_path = public;
