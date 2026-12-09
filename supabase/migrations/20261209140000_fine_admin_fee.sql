-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- An administration fee on every traffic fine (decided 2026-12-09).
--
-- The fine's PDF states an amount; the company adds its own administration
-- fee on top, VAT excluded (no VAT is added to it). The driver pays both.
--
--   company_settings.fine_admin_fee   the fee for new fines (Settings → Fines), default €35
--   driver_charges.admin_fee          the fee this charge carries; set when the
--                                     fine is recorded, so changing the setting
--                                     later leaves recorded fines as they are
--
-- What the driver pays is amount + admin_fee; their instalments
-- (driver_charge_payments) are taken from that total. Waiving a fine (e.g. a
-- dispute the office accepts) waives the fee with it.
--
-- Fines already on file: the open ones (Open, Deducting) get €35; settled,
-- waived and disputed ones keep no fee. Other charges (damage, equipment, …)
-- carry none. The driver app's driver_fines() returns the fee too.

begin;

alter table public.company_settings
  add column fine_admin_fee numeric(8, 2) not null default 35 check (fine_admin_fee >= 0 and fine_admin_fee <= 1000);
comment on column public.company_settings.fine_admin_fee is
  'Administration fee added to every new traffic fine, in euros, VAT excluded.';

-- Existing rows get 0; the default is then dropped, so an insert that leaves
-- the fee out arrives as null and the trigger below fills it in (an explicit 0
-- stays 0).
alter table public.driver_charges
  add column admin_fee numeric(8, 2) not null default 0 check (admin_fee >= 0 and admin_fee <= 1000);
alter table public.driver_charges alter column admin_fee drop default;
comment on column public.driver_charges.admin_fee is
  'The company''s administration fee on this charge, VAT excluded; the driver pays amount + admin_fee.';

update public.driver_charges
set admin_fee = 35
where kind = 'Traffic fine' and status in ('Open', 'Deducting');

-- A new traffic fine gets the company's fee unless the insert names one; other
-- charges get none. A charge changed into a traffic fine gets the fee, one
-- changed away from it loses it (unless the same update sets the fee itself).
create function private.set_fine_admin_fee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  fee numeric := coalesce((select s.fine_admin_fee from public.company_settings s where s.id = 1), 35);
begin
  if tg_op = 'INSERT' then
    if new.admin_fee is null then
      new.admin_fee := case when new.kind = 'Traffic fine' then fee else 0 end;
    end if;
  else
    if new.admin_fee is null then
      new.admin_fee := case when new.kind = 'Traffic fine' then fee else 0 end;
    elsif new.kind is distinct from old.kind and new.admin_fee = old.admin_fee then
      new.admin_fee := case when new.kind = 'Traffic fine' then fee else 0 end;
    end if;
  end if;
  return new;
end
$$;
revoke all on function private.set_fine_admin_fee() from public, anon;

create trigger driver_charges_admin_fee
before insert or update of kind, admin_fee on public.driver_charges
for each row execute function private.set_fine_admin_fee();

-- ── The driver app: the fee next to the fine ─────────────────────────────

create or replace function public.driver_fines()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id,
      'kind', c.kind,
      'occurred_on', c.occurred_on,
      'occurred_at', to_char(c.occurred_at, 'HH24:MI'),
      'amount', c.amount,
      'admin_fee', c.admin_fee,
      'paid', coalesce((select sum(p.amount) from public.driver_charge_payments p where p.charge_id = c.id), 0),
      'status', c.status,
      'description', c.description,
      'location', c.location,
      'plate', coalesce(c.plate, v.plate),
      'reference', c.reference,
      'due_on', c.due_on,
      'file_path', c.file_path,
      'disputed_at', c.disputed_at,
      'dispute_reason', c.dispute_reason
    ) order by c.occurred_on desc nulls last, c.created_at desc), '[]'::jsonb)
  from public.driver_charges c
  left join public.vehicles v on v.id = c.vehicle_id
  where c.driver_id = private.my_driver_id()
$$;
revoke all on function public.driver_fines() from public, anon;
grant execute on function public.driver_fines() to authenticated, service_role;

commit;
