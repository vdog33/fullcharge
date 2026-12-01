-- Custom FULLCHARGE notification sounds (bundled in the app from v0.4.0: assets/sounds/*.wav).
-- New zone scene → fc_scene.wav; wind changed → fc_update.wav. Older builds without the files play the iPhone default.
create or replace function public.zone_push() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  title text; body text; snd text; msgs jsonb;
begin
  if tg_op = 'INSERT' then
    snd := 'fc_scene.wav';
    title := 'Zone scene: ' || coalesce(nullif(new.unit, ''), 'unit not set');
    body := coalesce(nullif(new.vehicle, ''), 'Vehicle not set')
      || case when new.place <> '' then ' · ' || new.place else '' end
      || case when new.wind_from_deg is not null then ' · wind from ' || (array['N','NE','E','SE','S','SW','W','NW'])[((round(new.wind_from_deg / 45.0)::int % 8) + 1)] else '' end;
  elsif new.status = 'active' and new.wind_from_deg is distinct from old.wind_from_deg and new.wind_from_deg is not null then
    snd := 'fc_update.wav';
    title := 'Wind changed: ' || coalesce(nullif(new.unit, ''), 'zone scene');
    body := 'Now from ' || (array['N','NE','E','SE','S','SW','W','NW'])[((round(new.wind_from_deg / 45.0)::int % 8) + 1)] || ' · ' || coalesce(nullif(new.vehicle, ''), '');
  else
    return new;
  end if;

  select jsonb_agg(jsonb_build_object(
      'to', t.token, 'title', title, 'body', body, 'sound', snd,
      'priority', 'high', 'interruptionLevel', 'time-sensitive',
      'data', jsonb_build_object('url', '/command?incident=' || new.id::text)))
    into msgs
  from push_tokens t
  where t.zone_alerts
    and t.token is distinct from new.sender_token
    and (new.group_id = '00000000-0000-0000-0000-0000000000be'
         or t.user_id in (select m.user_id from zone_members m where m.group_id = new.group_id));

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
