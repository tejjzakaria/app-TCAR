-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Shift notifications reach drivers sooner.
--
-- A shift change used to wait 2 minutes (to fold quick edits into one
-- message) and then for the next one-minute timer: 2 to 3 minutes. Now it
-- waits 30 seconds and the timer runs every 30 seconds: 30 to 60 seconds.
-- Every new edit of the same shift still restarts the wait, so dragging a
-- shift around still sends one message.

begin;

create or replace function private.push_shift_event(driver uuid, shift uuid, ev text, now_s jsonb, was_s jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  key text := 'shift:' || shift || ':' || driver;
  q public.push_queue;
  next_kind text;
  was jsonb;
begin
  if not private.push_has_phone(driver) then
    return;
  end if;
  select * into q from public.push_queue p
  where p.coalesce_key = key and p.sent_at is null and p.claimed_at is null
  for update;

  if q.id is null then
    if ev = 'shift_changed' and now_s = was_s then
      return;
    end if;
    insert into public.push_queue (driver_id, kind, data, coalesce_key, send_after)
    values (driver, ev, jsonb_build_object('shift', now_s, 'was', was_s), key, now() + interval '30 seconds');
    return;
  end if;

  was := coalesce(q.data -> 'was', q.data -> 'shift');
  next_kind := case
    when q.kind = 'shift_added' and ev = 'shift_cancelled' then null  -- they never heard of it
    when q.kind = 'shift_added' then 'shift_added'
    when ev = 'shift_cancelled' then 'shift_cancelled'
    else 'shift_changed'
  end;
  if next_kind is null or (next_kind = 'shift_changed' and was - 'id' = now_s - 'id') then
    delete from public.push_queue p where p.id = q.id;
    return;
  end if;
  update public.push_queue p
  set kind = next_kind,
      data = jsonb_build_object('shift', now_s, 'was', case when next_kind = 'shift_changed' then was end),
      send_after = now() + interval '30 seconds'
  where p.id = q.id;
end;
$$;

select cron.schedule('push-tick', '30 seconds', 'select private.push_tick()');

commit;
