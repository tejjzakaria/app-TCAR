-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Standard rates per partner: what a driver earns per stop, per package and per
-- hour on that partner's statements when the driver has no rates of their own.
-- Dated like driver_rates, so a change applies from a month on and the months
-- before keep the rates they were paid at. A driver's own rates always win.

create table public.partner_rates (
  id uuid primary key default gen_random_uuid(),
  partner_id text not null references public.partners (id) on delete cascade,
  valid_from date not null check (extract(day from valid_from) = 1),
  stop_rate numeric(10, 3) check (stop_rate between 0 and 1000),
  hourly_rate numeric(10, 2) check (hourly_rate between 0 and 1000),
  delivery_normal numeric(10, 3) check (delivery_normal between 0 and 1000),
  delivery_small numeric(10, 3) check (delivery_small between 0 and 1000),
  collection_normal numeric(10, 3) check (collection_normal between 0 and 1000),
  collection_small numeric(10, 3) check (collection_small between 0 and 1000),
  pickup_normal numeric(10, 3) check (pickup_normal between 0 and 1000),
  pickup_small numeric(10, 3) check (pickup_small between 0 and 1000),
  updated_at timestamptz not null default now(),
  unique (partner_id, valid_from)
);
comment on table public.partner_rates is
  'A partner''s standard driver rates from valid_from on; used for drivers without rates of their own. The latest row on or before a month applies.';

create trigger touch before update on public.partner_rates for each row execute function private.touch_updated_at();
create trigger audit after insert or update or delete on public.partner_rates for each row execute function private.audit_row();

alter table public.partner_rates enable row level security;
revoke all on public.partner_rates from anon;
grant select, insert, update, delete on public.partner_rates to authenticated, service_role;

create policy "Can view" on public.partner_rates for select to authenticated
  using ((select private.may('invoicing', 1)));
create policy "Can add" on public.partner_rates for insert to authenticated
  with check ((select private.may('invoicing', 2)));
create policy "Can change" on public.partner_rates for update to authenticated
  using ((select private.may('invoicing', 2))) with check ((select private.may('invoicing', 2)));
create policy "Can remove" on public.partner_rates for delete to authenticated
  using ((select private.may('invoicing', 3)));
