-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Drivers set their own phone number in the driver app (decided 2026-12-09).
--
-- A driver without a phone number on file is asked for it on the Today
-- screen (they may skip it), and can change it under Me. It is saved to
-- drivers.phone, the same column the office edits on the driver page.
--
--   driver_set_phone(phone) → the saved number
--
-- The app sends the number in international form (+31612345678; lib/phone.ts
-- e164); anything else is refused here too. Only the signed-in driver's own
-- row changes, and the audit trigger on drivers logs it as usual.

begin;

create function public.driver_set_phone(phone text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.my_driver_id();
  n text := btrim(coalesce(driver_set_phone.phone, ''));
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if n !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'invalid phone number' using errcode = '22023';
  end if;
  update public.drivers set phone = n where id = me;
  return n;
end;
$$;

revoke all on function public.driver_set_phone(text) from public, anon;
grant execute on function public.driver_set_phone(text) to authenticated;

commit;
