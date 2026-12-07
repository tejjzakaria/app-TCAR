-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Whether a driver may send document photos from their files.
--
-- Off (the default): the app only offers its own camera, with a guide drawn
-- over the picture. On: the driver may also pick a photo from the phone.
-- The office sets it per login, next to what the app asks for first.

begin;

alter table public.driver_logins
  add column photo_files boolean not null default false;

-- For the office (Drivers "edit"): allow or stop photos from files.
create function public.driver_login_photo_files(driver uuid, allowed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.may('drivers', 2) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.driver_logins l
  set photo_files = coalesce(driver_login_photo_files.allowed, false)
  where l.driver_id = driver_login_photo_files.driver;
end;
$$;

-- For the office (Drivers "view"): now also whether photos from files are allowed.
create or replace function public.driver_login_docs_state(driver uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.may('drivers', 1) then (
    select jsonb_build_object(
      'asked', coalesce((select jsonb_agg(k order by k) from jsonb_object_keys(l.docs_asked) k), '[]'::jsonb),
      'due', to_jsonb(private.driver_docs_due(l.driver_id)),
      'files', l.photo_files
    )
    from public.driver_logins l where l.driver_id = driver
  ) end
$$;

-- For the app: may the signed-in driver pick photos from their files?
create function public.driver_photo_files()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select l.photo_files from public.driver_logins l where l.driver_id = private.my_driver_id()), false)
$$;

revoke all on function public.driver_login_photo_files(uuid, boolean), public.driver_photo_files() from public, anon;
grant execute on function public.driver_login_photo_files(uuid, boolean), public.driver_photo_files() to authenticated;

commit;
