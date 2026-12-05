-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Payroll, leave, bank and housing: the rest of what the spreadsheets track.
--
--   pay_codes          ADP pay codes (V160 salary, VU05 Saturday 50%, VM00 fines, ...)
--                        and the template's columns without a code (sick days, ...)
--   payroll_periods    one payroll run per employer, year and period
--   payroll_lines      what goes to ADP: per period, driver and code, a quantity
--                        (hours, days) or an amount
--   leave_balances     holiday and ATV hours per driver and year: entitled,
--                        carried over from last year, adjustments
--   leave_taken        hours taken per month (December can have a second run)
--   leave_summary      view: entitled + carried over + adjustments - taken
--   bank_transactions  the company bank export, matched to partners, settlement
--                        weeks and invoices
--   driver_housing     accommodation provided to a driver, with dates and cost
--   driver_private     + RNI registration dates (BSN for non-residents)
--
-- Who can do what (Admin can always do everything; everyone needs two-step sign-in):
--   pay codes          whole team reads; Finance changes
--   payroll            HR and Finance read; Finance changes
--   leave              HR and Finance read and change
--   bank transactions  Finance only
--   housing            HR and Finance read; HR changes
--
-- Large imports: payroll lines, leave taken and bank transactions log only
-- changes and deletions in the audit log, not every imported row.

begin;

-- ── Pay codes ────────────────────────────────────────────────────────────

create table public.pay_codes (
  code text primary key check (code ~ '^[A-Z0-9-]+$'),
  label text not null,             -- in English, for the app
  adp_label text,                  -- as ADP and the payroll templates call it
  unit text not null check (unit in ('Hours', 'Days', 'Euro')),
  kind text not null check (kind in ('Pay', 'Allowance', 'Deduction', 'Leave', 'Absence', 'Other')),
  is_adp boolean not null default true, -- false: a template column without an ADP code
  active boolean not null default true,
  sort int not null default 0
);

insert into public.pay_codes (code, label, adp_label, unit, kind, is_adp, sort) values
  ('V160',        'Salary 100%',                       'Salaris 100%',                   'Hours', 'Pay',       true,  10),
  ('V161',        'Extra hours 100%',                  'Meeruren 100%',                  'Hours', 'Pay',       true,  20),
  ('VU10',        'Training hours 100%',               'Training 100% uren',             'Hours', 'Pay',       true,  30),
  ('VU05',        'Saturday supplement 50%',           'Zaterdagtoeslag 50%',            'Hours', 'Allowance', true,  40),
  ('VU06',        'Sunday supplement 100%',            'Zondagtoeslag 100%',             'Hours', 'Allowance', true,  50),
  ('VU07',        'Expenses after 18:00 (€3.77)',      'Verblijfkosten 3,77 (> 18:00u)', 'Days',  'Allowance', true,  60),
  ('VU08',        'Expenses before 18:00 (€0.83)',     'Verblijfkosten 0,83 (< 18:00u)', 'Days',  'Allowance', true,  70),
  ('VB04',        'Tax-free bonus',                    'Bonus onbelast',                 'Euro',  'Pay',       true,  80),
  ('VA1H',        'Transition payment',                'Transitievergoeding',            'Euro',  'Pay',       true,  90),
  ('V093',        'Advance',                           'Voorschot',                      'Euro',  'Other',     true, 100),
  ('VM00',        'Traffic fines',                     'Bekeuringen',                    'Euro',  'Deduction', true, 110),
  ('VM01',        'Uniform deposit',                   'Borg bedrijfskleding',           'Euro',  'Deduction', true, 120),
  ('VM02',        'Scanner deduction',                 'Inhouding scanner',              'Euro',  'Deduction', true, 130),
  ('V601',        'Company car deduction',             'Inhouding ER auto',              'Euro',  'Deduction', true, 140),
  ('VU00',        'Holiday hours taken',               'Verlof opnemen',                 'Hours', 'Leave',     true, 150),
  ('VU11',        'ATV hours taken',                   'ATV opname',                     'Hours', 'Leave',     true, 160),
  ('WORKED-DAYS', 'Days worked',                       'Gewerkte dagen',                 'Days',  'Other',     false, 200),
  ('SICK-DAYS',   'Sick days',                         'Ziekte dagen',                   'Days',  'Absence',   false, 210),
  ('SICK-HOURS',  'Sick hours',                        'Ziekte uren',                    'Hours', 'Absence',   false, 220),
  ('WAIT-DAYS',   'Waiting days',                      'Wachtdagen',                     'Days',  'Absence',   false, 230);

-- ── Payroll runs ─────────────────────────────────────────────────────────

create table public.payroll_periods (
  id uuid primary key default gen_random_uuid(),
  employer text not null default 'Team Cargo', -- each employer has its own ADP client number
  adp_client_number text,
  year smallint not null check (year between 2000 and 2100),
  period smallint not null check (period between 1 and 13),
  starts_on date not null,
  ends_on date not null,
  status text not null default 'Open' check (status in ('Open', 'Exported', 'Closed')),
  exported_at timestamptz,
  check (ends_on >= starts_on),
  unique (employer, year, period)
);

create table public.payroll_lines (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null references public.payroll_periods (id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  pay_code text not null references public.pay_codes (code) on update cascade,
  quantity numeric(10, 2),         -- hours or days
  amount numeric(12, 2),           -- euro
  note text,
  source text not null default 'Manual' check (source in ('ADP template', 'Kenjo', 'Shiftbase', 'Charges', 'Manual')),
  created_at timestamptz not null default now(),
  check (quantity is not null or amount is not null),
  unique (period_id, driver_id, pay_code)
);
create index on public.payroll_lines (driver_id);
create index on public.payroll_lines (pay_code);

-- ── Holiday and ATV ──────────────────────────────────────────────────────

create table public.leave_balances (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  year smallint not null check (year between 2000 and 2100),
  kind text not null check (kind in ('Holiday', 'ATV')),
  entitled_hours numeric(7, 2) not null default 0,
  carried_over_hours numeric(7, 2) not null default 0, -- from last year; may be negative
  adjustment_hours numeric(7, 2) not null default 0,   -- paid out, corrections
  note text,
  unique (driver_id, year, kind)
);

create table public.leave_taken (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  kind text not null check (kind in ('Holiday', 'ATV')),
  month date not null check (extract(day from month) = 1), -- first day of the month
  payroll_run smallint not null default 1 check (payroll_run in (1, 2)), -- December has a second run
  hours numeric(6, 2) not null,    -- negative to correct
  unique (driver_id, kind, month, payroll_run)
);
create index on public.leave_taken (driver_id);

-- Balance per driver, year and kind. Reads with the caller's rights, so the
-- same rules as the two tables apply.
create view public.leave_summary with (security_invoker = true) as
select
  b.driver_id,
  b.year,
  b.kind,
  b.entitled_hours,
  b.carried_over_hours,
  b.adjustment_hours,
  coalesce(t.taken, 0)::numeric(7, 2) as taken_hours,
  (b.entitled_hours + b.carried_over_hours + b.adjustment_hours - coalesce(t.taken, 0))::numeric(7, 2) as balance_hours
from public.leave_balances b
left join (
  select driver_id, kind, extract(year from month)::smallint as year, sum(hours) as taken
  from public.leave_taken
  group by 1, 2, 3
) t on t.driver_id = b.driver_id and t.kind = b.kind and t.year = b.year;

-- ── Bank ─────────────────────────────────────────────────────────────────

create table public.bank_transactions (
  id uuid primary key default gen_random_uuid(),
  account text not null,           -- the company account the export came from
  currency text not null default 'EUR',
  booked_on date not null,
  value_on date,
  amount numeric(12, 2) not null,  -- positive in, negative out
  balance_before numeric(14, 2),
  balance_after numeric(14, 2),
  description text,
  partner_id text references public.partners (id) on delete set null, -- the payer, once matched
  period_end date,                 -- the partner's settlement week it pays
  invoice_id uuid references public.invoices (id) on delete set null,
  source_ref text not null,        -- fingerprint of the export row, so an import can run twice
  created_at timestamptz not null default now(),
  unique (source_ref)
);
create index on public.bank_transactions (booked_on);
create index on public.bank_transactions (partner_id, booked_on);
create index on public.bank_transactions (invoice_id);

-- ── Housing ──────────────────────────────────────────────────────────────

create table public.driver_housing (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  location text,                   -- address or name of the accommodation
  starts_on date not null,
  ends_on date,
  weekly_cost numeric(8, 2) check (weekly_cost is null or weekly_cost >= 0), -- withheld from pay
  note text,
  check (ends_on is null or ends_on >= starts_on)
);
create index on public.driver_housing (driver_id);

-- ── RNI registration (BSN for people who do not live in the Netherlands) ─

alter table public.driver_private
  add column rni_registered_on date,
  add column rni_ends_on date,
  add constraint driver_private_rni_check check (rni_ends_on is null or rni_registered_on is null or rni_ends_on >= rni_registered_on);

-- ── Audit ────────────────────────────────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['pay_codes', 'payroll_periods', 'leave_balances', 'driver_housing'] loop
    execute format(
      'create trigger audit after insert or update or delete on public.%I for each row execute function private.audit_row()', t
    );
  end loop;
  -- Imported in thousands: log changes and deletions only.
  foreach t in array array['payroll_lines', 'leave_taken', 'bank_transactions'] loop
    execute format(
      'create trigger audit after update or delete on public.%I for each row execute function private.audit_row()', t
    );
  end loop;
end $$;

-- ── Row Level Security ───────────────────────────────────────────────────

-- read: null = everyone on the team; otherwise these roles (plus Admin).
-- write: roles that may add and change rows; remove: roles that may delete.
create or replace function pg_temp.secure(t text, read text[], write text[], remove text[])
returns void
language plpgsql
as $$
declare
  rule text := case when read is null then '(select private.is_staff())'
                    else format('(select private.has_role(variadic %L::text[]))', read) end;
begin
  execute format('alter table public.%I enable row level security', t);
  execute format('revoke all on public.%I from anon, public', t);
  execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  execute format('create policy "Team can read" on public.%I for select to authenticated using (%s)', t, rule);
  rule := format('(select private.has_role(variadic %L::text[]))', write);
  execute format('create policy "Allowed roles can add" on public.%I for insert to authenticated with check (%s)', t, rule);
  execute format('create policy "Allowed roles can change" on public.%I for update to authenticated using (%s) with check (%s)', t, rule, rule);
  rule := format('(select private.has_role(variadic %L::text[]))', remove);
  execute format('create policy "Allowed roles can remove" on public.%I for delete to authenticated using (%s)', t, rule);
end;
$$;

--                     table                read              write              remove
select pg_temp.secure('pay_codes',          null,             '{Finance}',       '{Finance}');
select pg_temp.secure('payroll_periods',    '{HR,Finance}',   '{Finance}',       '{Finance}');
select pg_temp.secure('payroll_lines',      '{HR,Finance}',   '{Finance}',       '{Finance}');
select pg_temp.secure('leave_balances',     '{HR,Finance}',   '{HR,Finance}',    '{HR,Finance}');
select pg_temp.secure('leave_taken',        '{HR,Finance}',   '{HR,Finance}',    '{HR,Finance}');
select pg_temp.secure('bank_transactions',  '{Finance}',      '{Finance}',       '{Finance}');
select pg_temp.secure('driver_housing',     '{HR,Finance}',   '{HR}',            '{HR}');

drop function pg_temp.secure(text, text[], text[], text[]);

revoke all on public.leave_summary from anon, public;
grant select on public.leave_summary to authenticated;

commit;
