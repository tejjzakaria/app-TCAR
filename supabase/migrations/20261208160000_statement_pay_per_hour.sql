-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Paying a driver per hour instead of per stop, on statements read from a
-- partner's Excel export (FedEx).
--
--   driver_pay_methods               per driver and partner, from a month on:
--                                    paid per payable stop ('stop', the
--                                    default when there is no row) or per
--                                    hour ('hour'). The latest row on or
--                                    before a statement's last day applies.
--   partner_statement_drivers.hours  the driver's hours on a statement where
--                                    they differ from the Hours page (null:
--                                    the hours registered there for the days
--                                    they drove).
--   partner_statement_descriptions   also lists "Hours" for partners whose
--                                    statements count payable stops, so a
--                                    standard hourly rate can be set there.

create table public.driver_pay_methods (
  id uuid primary key default gen_random_uuid(),
  partner_id text not null references public.partners (id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  valid_from date not null check (extract(day from valid_from) = 1),
  method text not null check (method in ('stop', 'hour')),
  updated_at timestamptz not null default now(),
  unique (partner_id, driver_id, valid_from)
);
create index on public.driver_pay_methods (driver_id);
comment on table public.driver_pay_methods is
  'How a driver is paid on a partner''s statements from valid_from on: per payable stop (''stop'') or per hour (''hour''). No row: per stop.';

create trigger touch before update on public.driver_pay_methods for each row execute function private.touch_updated_at();
create trigger audit after insert or update or delete on public.driver_pay_methods for each row execute function private.audit_row();

alter table public.driver_pay_methods enable row level security;
revoke all on public.driver_pay_methods from anon;
grant select, insert, update, delete on public.driver_pay_methods to authenticated, service_role;

create policy "Can view" on public.driver_pay_methods for select to authenticated
  using ((select private.may('invoicing', 1)));
create policy "Can add" on public.driver_pay_methods for insert to authenticated
  with check ((select private.may('invoicing', 2)));
create policy "Can change" on public.driver_pay_methods for update to authenticated
  using ((select private.may('invoicing', 2))) with check ((select private.may('invoicing', 2)));
create policy "Can remove" on public.driver_pay_methods for delete to authenticated
  using ((select private.may('invoicing', 3)));

alter table public.partner_statement_drivers
  add column if not exists hours numeric(7, 2) check (hours between 0 and 1000);
comment on column public.partner_statement_drivers.hours is
  'The driver''s hours on this statement where they differ from the Hours page; null: the hours registered for the days they drove.';

create or replace view public.partner_statement_descriptions with (security_invoker = true) as
  select s.partner_id, btrim(l.description) as description, min(l.position) as position, count(*) as lines
  from public.partner_statement_lines l
  join public.partner_statement_routes r on r.id = l.route_id
  join public.partner_statements s on s.id = r.statement_id
  where s.partner_id is not null and btrim(l.description) <> ''
  group by s.partner_id, btrim(l.description)
  union all
  select s.partner_id, 'Hours', 1000, 0
  from public.partner_statements s
  where s.partner_id is not null
    and exists (
      select 1 from public.partner_statement_routes r
      join public.partner_statement_lines l on l.route_id = r.id
      where r.statement_id = s.id and l.description = 'Payable stops'
    )
  group by s.partner_id;
