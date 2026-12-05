-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Team Cargo portal: tables, Row Level Security and sample data.
-- Only signed-in staff (the "authenticated" role) can read or change anything;
-- the public (anon) key on its own sees nothing.
-- Safe to run once on an empty project (Supabase SQL Editor → Run).

begin;

-- ── Staff ────────────────────────────────────────────────────────────────

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  role text not null default 'Admin',
  created_at timestamptz not null default now()
);

-- Every new Auth user gets a profile (name from user metadata, else the email).
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create table public.team_members (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null unique,
  role text not null check (role in ('Admin', 'Recruiter', 'Planner', 'Finance')),
  mfa boolean not null default false,
  last_active_at timestamptz,
  sort int not null default 0
);

create table public.company_settings (
  id int primary key default 1 check (id = 1),
  name text not null,
  kvk text,
  address text,
  email text,
  phone text,
  vat text,
  payment_term_days int not null default 14 check (payment_term_days in (14, 30))
);

create table public.notification_prefs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null,
  enabled boolean not null,
  primary key (user_id, key)
);

-- ── Partners and depots ──────────────────────────────────────────────────

create table public.partners (
  id text primary key,
  name text not null,
  mono text not null,
  account_manager text,
  contract_renews_on date,
  sort int not null default 0
);

create table public.depots (
  id text primary key,
  partner_id text not null references public.partners (id) on delete cascade,
  city text not null,
  district text not null,
  shift_times text not null,
  shift_window text not null,
  contact text,
  sort int not null default 0
);

-- ── Drivers ──────────────────────────────────────────────────────────────

create table public.drivers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text,
  depot_id text references public.depots (id) on delete set null,
  licences text not null default 'B',
  status text not null default 'Available' check (status in ('Working', 'Starting', 'Available', 'On leave')),
  started_on date,
  languages text,
  created_at timestamptz not null default now()
);

create table public.driver_documents (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  doc_type text not null check (doc_type in ('ID card', 'Driving licence', 'Residence permit', 'VOG certificate', 'BSN registration')),
  number_last4 text,
  expires_on date,
  uploaded boolean not null default true,
  renewal_requested_at timestamptz,
  unique (driver_id, doc_type)
);

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  source text not null default 'Website',
  licences text,
  experience text,
  languages text,
  area text,
  note text,
  state text not null default 'new' check (state in ('new', 'invited', 'declined')),
  created_at timestamptz not null default now()
);

-- ── Work ─────────────────────────────────────────────────────────────────

create table public.placements (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  depot_id text not null references public.depots (id) on delete cascade,
  contract_type text not null check (contract_type in ('Agency', 'Fixed-term')),
  starts_on date not null,
  ends_on date
);

-- Drivers a partner asked for, starting on a given day.
create table public.partner_requests (
  id uuid primary key default gen_random_uuid(),
  depot_id text not null references public.depots (id) on delete cascade,
  starts_on date not null,
  needed int not null check (needed >= 0),
  filled int not null default 0 check (filled >= 0)
);

-- Weekly roster: shifts needed and filled per depot per day.
create table public.roster_days (
  depot_id text not null references public.depots (id) on delete cascade,
  day date not null,
  needed int not null default 0 check (needed >= 0),
  filled int not null default 0 check (filled >= 0),
  primary key (depot_id, day)
);

create table public.timesheets (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  week_start date not null,
  hours numeric(4, 1)[] not null check (cardinality(hours) = 7),
  approved boolean not null default false,
  approved_at timestamptz,
  unique (driver_id, week_start)
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  partner_id text not null references public.partners (id),
  period text not null,
  amount numeric(12, 2) not null,
  issued_on date,
  due_on date,
  paid_on date,
  status text not null default 'draft' check (status in ('draft', 'sent', 'paid'))
);

-- ── Rates ────────────────────────────────────────────────────────────────
-- One flat map of every editable number, keyed like "amazon|emp|B|pay".

create table public.rate_values (
  key text primary key,
  value numeric(10, 2) not null,
  updated_at timestamptz not null default now()
);

create table public.rate_overrides (
  id text primary key default gen_random_uuid()::text,
  partner_id text not null references public.partners (id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  contract text not null check (contract in ('ZZP', 'Employed')),
  rate_key text not null,
  pay numeric(10, 2) not null,
  until_on date,
  reason text,
  created_at timestamptz not null default now()
);

create table public.rate_changes (
  id uuid primary key default gen_random_uuid(),
  effective_on date not null,
  partner_id text references public.partners (id) on delete cascade, -- null = all partners
  title text not null,
  created_by text not null,
  changes jsonb not null,
  created_at timestamptz not null default now()
);

create table public.rate_history (
  id uuid primary key default gen_random_uuid(),
  changed_on date not null default current_date,
  changed_by text not null,
  partner_id text references public.partners (id) on delete cascade, -- null = all partners
  text text not null,
  from_value text,
  to_value text,
  created_at timestamptz not null default now()
);

-- ── Reports ──────────────────────────────────────────────────────────────

create table public.report_months (
  month date primary key,
  placed int,
  days_to_place numeric(4, 1),
  active_drivers int
);

create table public.partner_retention (
  partner_id text primary key references public.partners (id) on delete cascade,
  retention_pct int not null
);

-- ── Indexes ──────────────────────────────────────────────────────────────

create index on public.depots (partner_id);
create index on public.drivers (depot_id);
create index on public.drivers (status);
create index on public.driver_documents (expires_on);
create index on public.applications (state, created_at desc);
create index on public.placements (driver_id);
create index on public.placements (depot_id);
create index on public.partner_requests (depot_id, starts_on);
create index on public.roster_days (day);
create index on public.timesheets (week_start);
create index on public.invoices (partner_id);
create index on public.rate_overrides (partner_id);
create index on public.rate_overrides (driver_id);

-- ── Access: signed-in staff only ─────────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array[
    'team_members', 'company_settings', 'partners', 'depots', 'drivers', 'driver_documents',
    'applications', 'placements', 'partner_requests', 'roster_days', 'timesheets', 'invoices',
    'rate_values', 'rate_overrides', 'rate_changes', 'rate_history', 'report_months', 'partner_retention'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "Staff can read" on public.%I for select to authenticated using (true)', t);
    execute format('create policy "Staff can add" on public.%I for insert to authenticated with check (true)', t);
    execute format('create policy "Staff can change" on public.%I for update to authenticated using (true) with check (true)', t);
    execute format('create policy "Staff can remove" on public.%I for delete to authenticated using (true)', t);
  end loop;
end $$;

alter table public.profiles enable row level security;
create policy "Staff can read profiles" on public.profiles for select to authenticated using (true);
create policy "Staff can edit their own profile" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

alter table public.notification_prefs enable row level security;
create policy "Own notification settings" on public.notification_prefs for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke execute on function public.handle_new_user() from anon, authenticated, public;

-- ════════════════════════════════════════════════════════════════════════
-- Sample data (matches the design; "today" is Friday 4 December 2026)
-- ════════════════════════════════════════════════════════════════════════

insert into public.company_settings (name, kvk, address, email, phone, payment_term_days)
values ('Team Cargo', '84820667', 'Poortland 146, 1046 BD Amsterdam', 'info@teamcargo.nl', '+31 6 85352412', 14);

insert into public.team_members (full_name, email, role, mfa, last_active_at, sort) values
  ('Badr Blankendal', 'badr@teamcargo.nl', 'Admin', true, now(), 1),
  ('Fleur Jansen', 'fleur@teamcargo.nl', 'Recruiter', true, now() - interval '12 minutes', 2),
  ('Thomas de Boer', 'thomas@teamcargo.nl', 'Finance', true, now() - interval '1 hour', 3),
  ('Jeroen Visser', 'jeroen@teamcargo.nl', 'Planner', false, now() - interval '1 day', 4),
  ('Lisa Mulder', 'lisa@teamcargo.nl', 'Recruiter', true, now() - interval '3 days', 5);

insert into public.partners (id, name, mono, account_manager, contract_renews_on, sort) values
  ('amazon', 'Amazon', 'AM', 'Fleur Jansen', '2027-03-01', 1),
  ('dpd', 'DPD', 'DP', 'Badr Blankendal', '2027-06-01', 2),
  ('fedex', 'FedEx', 'FX', 'Fleur Jansen', '2027-01-01', 3),
  ('gls', 'GLS', 'GL', 'Thomas de Boer', '2027-09-01', 4),
  ('transmission', 'Transmission', 'TR', 'Badr Blankendal', '2027-04-01', 5);

insert into public.depots (id, partner_id, city, district, shift_times, shift_window, contact, sort) values
  ('amz', 'amazon', 'Amsterdam', 'Westpoort', '07:00 · 10:30', '07:00–15:30', 'Depot lead · ext. 214', 1),
  ('dpd', 'dpd', 'Amsterdam-West', 'Amsterdam-West', '06:00', '06:00–14:30', 'Shift manager · ext. 31', 2),
  ('fdx', 'fedex', 'Schiphol', 'Schiphol', '05:30 · 13:30', '05:30–14:00', 'Operations desk', 3),
  ('gls', 'gls', 'Schiphol', 'Schiphol', '05:30', '05:30–14:00', 'Hub coordinator', 4),
  ('trm', 'transmission', 'Zaandam', 'Zaandam', '08:00', '08:00–16:30', 'Planning office', 5);

insert into public.drivers (full_name, phone, depot_id, licences, status, started_on, languages) values
  ('Ahmed El Idrissi', '+31 6 2841 1290', 'amz', 'B', 'Working', '2024-03-11', 'Arabic, French, English'),
  ('Luca Bianchi', '+31 6 1173 4402', 'dpd', 'C', 'Working', '2023-06-01', 'Italian, English'),
  ('Andrei Popescu', '+31 6 3390 2215', 'gls', 'B', 'Working', '2025-01-06', 'Romanian, English'),
  ('Joana Silva', '+31 6 4402 8813', 'amz', 'B', 'Working', '2024-09-02', 'Portuguese, English'),
  ('Daan de Vries', '+31 6 5518 0034', 'fdx', 'C, CE', 'Working', '2022-02-01', 'Dutch, English'),
  ('Marco Rossi', '+31 6 2210 7781', 'dpd', 'B', 'Starting', '2026-12-05', 'Italian'),
  ('Piotr Nowak', '+31 6 6731 2290', 'gls', 'B', 'Starting', '2026-12-05', 'Polish, English'),
  ('Yusuf Kaya', '+31 6 7720 1145', 'amz', 'B', 'Starting', '2026-12-05', 'Turkish, Dutch'),
  ('Mehmet Demir', '+31 6 8841 3367', 'trm', 'C', 'Working', '2021-04-12', 'Turkish, Dutch'),
  ('Sofia Marino', '+31 6 1902 5528', null, 'B', 'Available', '2026-11-16', 'Italian, English'),
  ('Kwame Asante', '+31 6 3317 6604', null, 'B', 'Available', '2026-11-20', 'English'),
  ('Elena Petrova', '+31 6 9045 1182', 'fdx', 'B', 'On leave', '2023-08-01', 'Bulgarian, English'),
  ('Karim Haddad', '+31 6 4120 7735', 'dpd', 'B', 'Working', '2026-06-22', 'Arabic, Dutch'),
  ('Olga Ivanova', '+31 6 5093 2268', 'amz', 'B', 'Working', '2026-01-01', 'Russian, English'),
  ('Pavel Novak', '+31 6 6281 4407', null, 'B', 'Available', '2026-03-01', 'Czech, English'),
  ('Lucia Ferreira', '+31 6 7342 9916', null, 'B', 'Available', '2025-11-03', 'Portuguese, Spanish');

-- Documents that need attention (as on the Documents page)…
insert into public.driver_documents (driver_id, doc_type, number_last4, expires_on, uploaded)
select d.id, x.doc_type, x.num, x.exp::date, x.up
from (values
  ('Ahmed El Idrissi', 'Residence permit', '4821', '2026-12-10', true),
  ('Luca Bianchi', 'Driving licence', '7730', '2026-12-15', true),
  ('Andrei Popescu', 'VOG certificate', '1904', '2026-12-22', true),
  ('Joana Silva', 'ID card', '6612', '2026-12-27', true),
  ('Daan de Vries', 'Driving licence', '3358', '2027-01-02', true),
  ('Elena Petrova', 'ID card', '9025', '2026-11-28', true),
  ('Mehmet Demir', 'VOG certificate', '5517', '2026-12-01', true),
  ('Kwame Asante', 'BSN registration', null, null, false),
  ('Marco Rossi', 'Driving licence', '2207', '2031-08-14', true),
  ('Piotr Nowak', 'ID card', '6731', '2030-05-03', true)
) as x(name, doc_type, num, exp, up)
join public.drivers d on d.full_name = x.name;

-- …and every other document on file, valid for years (BSN never expires).
insert into public.driver_documents (driver_id, doc_type, number_last4, expires_on)
select d.id, t.doc_type,
  lpad((abs(hashtext(d.full_name || t.doc_type)) % 10000)::text, 4, '0'),
  case when t.doc_type = 'BSN registration' then null
       else date '2028-01-01' + (abs(hashtext(t.doc_type || d.full_name)) % 1600) end
from public.drivers d
cross join (values ('ID card'), ('Driving licence'), ('Residence permit'), ('VOG certificate'), ('BSN registration')) as t(doc_type)
where not exists (select 1 from public.driver_documents x where x.driver_id = d.id and x.doc_type = t.doc_type);

insert into public.applications (full_name, source, licences, experience, languages, area, note, state, created_at) values
  ('Ivan Horvat', 'Website', 'B', '4 years driving', 'Croatian, English', 'Lives in Amsterdam', 'I drove for a parcel company in Zagreb for four years and moved here in October. Looking for full-time work.', 'new', now() - interval '2 hours'),
  ('Fatima Zahra Benali', 'Website', 'B', '2 years driving', 'French, Arabic, English', 'Lives in Almere', 'I have my own BSN and bank account already. I can start next week and prefer early shifts.', 'new', now() - interval '5 hours'),
  ('Lorenzo Greco', 'Referral', 'C, CE', '7 years driving', 'Italian, English', 'Moving in January', 'Truck driver with code 95. My friend Luca works with you and recommended Team Cargo.', 'new', now() - interval '1 day'),
  ('Bartek Kowalski', 'Website', 'B', '1 year driving', 'Polish, English', 'Lives in Zaandam', 'I worked in a warehouse in Zaandam and now want to drive. I have a clean licence.', 'new', now() - interval '1 day 4 hours'),
  ('Nadia Haddad', 'Walk-in', 'B', '3 years driving', 'Arabic, Dutch', 'Lives in Amsterdam', 'I visited your office on Poortland. I need help with my residence permit paperwork.', 'new', now() - interval '2 days'),
  ('Emre Yilmaz', 'Website', 'B', '5 years driving', 'Turkish, Dutch, English', 'Lives in Hoofddorp', 'Experienced delivery driver near Schiphol. Available for weekends and evenings too.', 'new', now() - interval '3 days'),
  ('Kofi Mensah', 'Website', 'B', '2 years driving', 'English', 'Lives in Amsterdam', 'Recently arrived from Ghana with a valid EU work permit. Very motivated.', 'invited', now() - interval '6 days'),
  ('Rafael Gomes', 'Referral', 'B', '6 years driving', 'Portuguese, English', 'Lives in Diemen', 'Courier experience in Lisbon. Joana Silva told me about you.', 'invited', now() - interval '8 days'),
  ('Tomasz Wiśniewski', 'Website', 'B', '3 years driving', 'Polish', 'Lives in Purmerend', 'Can work all days. Have my own transport to depots.', 'invited', now() - interval '9 days'),
  ('Sara Ricci', 'Website', 'B', '1 year driving', 'Italian, English', 'Lives in Amsterdam', 'Looking for part-time work, 3 days a week.', 'invited', now() - interval '10 days'),
  ('Jan Kowal', 'Website', 'AM', 'No experience', 'Polish', 'Lives in Poland', 'Interested in driving work in the Netherlands next year.', 'declined', now() - interval '12 days'),
  ('Omar Farouk', 'Website', 'B', 'Under 1 year', 'Arabic', 'Lives in Rotterdam', 'Looking for work in Rotterdam only.', 'declined', now() - interval '14 days'),
  ('Dina Cruz', 'Walk-in', 'B', '2 years driving', 'Spanish', 'Lives in Madrid', 'Not yet able to relocate.', 'declined', now() - interval '21 days');

insert into public.placements (driver_id, depot_id, contract_type, starts_on, ends_on)
select d.id, x.depot, x.kind, x.s::date, x.e::date
from (values
  ('Ahmed El Idrissi', 'amz', 'Agency', '2024-03-11', null),
  ('Luca Bianchi', 'dpd', 'Fixed-term', '2025-06-01', '2027-05-31'),
  ('Joana Silva', 'amz', 'Agency', '2024-09-02', null),
  ('Andrei Popescu', 'gls', 'Fixed-term', '2026-01-06', '2027-01-05'),
  ('Mehmet Demir', 'trm', 'Agency', '2021-04-12', null),
  ('Elena Petrova', 'fdx', 'Fixed-term', '2025-08-01', '2027-07-31'),
  ('Daan de Vries', 'fdx', 'Fixed-term', '2026-02-01', '2027-01-31'),
  ('Karim Haddad', 'dpd', 'Fixed-term', '2026-06-22', '2026-12-20'),
  ('Olga Ivanova', 'amz', 'Fixed-term', '2026-01-01', '2026-12-31'),
  ('Marco Rossi', 'dpd', 'Fixed-term', '2026-12-05', '2027-06-04'),
  ('Piotr Nowak', 'gls', 'Fixed-term', '2026-12-05', '2027-06-04'),
  ('Yusuf Kaya', 'amz', 'Agency', '2026-12-05', null),
  ('Sofia Marino', 'amz', 'Agency', '2026-12-07', null),
  ('Kwame Asante', 'gls', 'Fixed-term', '2026-12-07', '2027-06-06'),
  ('Pavel Novak', 'gls', 'Fixed-term', '2026-03-01', '2026-09-30'),
  ('Lucia Ferreira', 'dpd', 'Agency', '2025-11-03', '2026-10-31')
) as x(name, depot, kind, s, e)
join public.drivers d on d.full_name = x.name;

insert into public.partner_requests (depot_id, starts_on, needed, filled) values
  ('dpd', '2026-12-05', 3, 1),
  ('gls', '2026-12-06', 2, 0),
  ('amz', '2026-12-07', 6, 4),
  ('fdx', '2026-12-09', 2, 2),
  ('trm', '2026-12-14', 1, 0);

-- Roster for the week of Monday 7 December 2026.
insert into public.roster_days (depot_id, day, needed, filled)
select x.depot, date '2026-12-07' + (w.i - 1)::int, w.need, w.fill
from (values
  ('amz', array[48, 48, 48, 48, 48, 48, 30], array[48, 48, 48, 48, 48, 46, 30]),
  ('dpd', array[30, 30, 30, 30, 30, 24, 0], array[28, 30, 30, 30, 30, 24, 0]),
  ('fdx', array[26, 26, 26, 26, 26, 18, 0], array[26, 26, 26, 26, 26, 18, 0]),
  ('gls', array[20, 20, 20, 20, 20, 16, 12], array[20, 20, 20, 20, 20, 16, 10]),
  ('trm', array[9, 9, 6, 9, 9, 0, 0], array[9, 9, 5, 9, 9, 0, 0])
) as x(depot, needs, fills)
cross join lateral unnest(x.needs, x.fills) with ordinality as w(need, fill, i);

-- Timesheets for week 48 (Monday 23 November 2026).
insert into public.timesheets (driver_id, week_start, hours, approved, approved_at)
select d.id, date '2026-11-23', x.h::numeric(4, 1)[], x.ok, case when x.ok then now() - interval '1 day' end
from (values
  ('Ahmed El Idrissi', '{8.5,8.5,8,9,8.5,0,0}', false),
  ('Luca Bianchi', '{8,8.5,8.5,8,9,6,0}', false),
  ('Joana Silva', '{8,8,8,8,8,0,0}', false),
  ('Andrei Popescu', '{8.5,8.5,0,8.5,8.5,6.5,7}', false),
  ('Daan de Vries', '{8,8,8,8,8,4,0}', false),
  ('Mehmet Demir', '{8,8,8,8,8,0,0}', true),
  ('Karim Haddad', '{9,9,9,8.5,9,0,0}', true),
  ('Olga Ivanova', '{7.5,7.5,7.5,7.5,7.5,0,0}', false)
) as x(name, h, ok)
join public.drivers d on d.full_name = x.name;

insert into public.invoices (number, partner_id, period, amount, issued_on, due_on, paid_on, status) values
  ('TC-2026-1192', 'amazon', 'Week 48', 214880, '2026-11-30', '2026-12-14', null, 'sent'),
  ('TC-2026-1191', 'dpd', 'Week 48', 118320, '2026-11-30', '2026-12-14', null, 'sent'),
  ('TC-2026-1190', 'fedex', 'Week 48', 90140, '2026-11-30', '2026-12-14', null, 'sent'),
  ('TC-2026-1189', 'gls', 'Week 48', 69800, null, null, null, 'draft'),
  ('TC-2026-1188', 'transmission', 'Week 48', 34200, '2026-11-30', '2026-12-14', null, 'sent'),
  ('TC-2026-1187', 'amazon', 'Week 47', 209410, '2026-11-23', '2026-12-07', '2026-12-02', 'paid'),
  ('TC-2026-1183', 'gls', 'Week 46', 48960, '2026-11-15', '2026-11-29', null, 'sent'),
  ('TC-2026-1182', 'dpd', 'Week 47', 115060, '2026-11-23', '2026-12-07', '2026-12-01', 'paid');

insert into public.rate_values (key, value) values
  ('amazon|emp|B|pay', 15.2),
  ('amazon|emp|B|bill', 27.5),
  ('amazon|emp|C|pay', 17.1),
  ('amazon|emp|C|bill', 31),
  ('amazon|emp|CE|pay', 18.4),
  ('amazon|emp|CE|bill', 34.5),
  ('amazon|zzp|b-route|pay', 195),
  ('amazon|zzp|b-route|bill', 235),
  ('amazon|zzp|b-stop|pay', 1.4),
  ('amazon|zzp|b-stop|bill', 1.7),
  ('amazon|zzp|c-route|pay', 240),
  ('amazon|zzp|c-route|bill', 290),
  ('amazon|zzp|ce-route|pay', 280),
  ('amazon|zzp|ce-route|bill', 335),
  ('amazon|sur|overtime|pay', 25),
  ('amazon|sur|overtime|bill', 30),
  ('amazon|sur|night|pay', 20),
  ('amazon|sur|night|bill', 25),
  ('amazon|sur|saturday|pay', 25),
  ('amazon|sur|saturday|bill', 30),
  ('amazon|sur|sunday|pay', 50),
  ('amazon|sur|sunday|bill', 60),
  ('amazon|sur|holiday|pay', 100),
  ('amazon|sur|holiday|bill', 100),
  ('amazon|alw|km|pay', 0.23),
  ('amazon|alw|km|bill', 0.29),
  ('amazon|alw|travel|pay', 6.5),
  ('amazon|alw|travel|bill', 8),
  ('amazon|alw|meal|pay', 9.5),
  ('amazon|alw|meal|bill', 11),
  ('dpd|emp|B|pay', 15.2),
  ('dpd|emp|B|bill', 28.6),
  ('dpd|emp|C|pay', 17.1),
  ('dpd|emp|C|bill', 32.25),
  ('dpd|emp|CE|pay', 18.4),
  ('dpd|emp|CE|bill', 35.9),
  ('dpd|zzp|b-route|pay', 200),
  ('dpd|zzp|b-route|bill', 245),
  ('dpd|zzp|b-stop|pay', 1.45),
  ('dpd|zzp|b-stop|bill', 1.75),
  ('dpd|zzp|c-route|pay', 245),
  ('dpd|zzp|c-route|bill', 300),
  ('dpd|zzp|ce-route|pay', 285),
  ('dpd|zzp|ce-route|bill', 350),
  ('dpd|sur|overtime|pay', 25),
  ('dpd|sur|overtime|bill', 30),
  ('dpd|sur|night|pay', 20),
  ('dpd|sur|night|bill', 25),
  ('dpd|sur|saturday|pay', 25),
  ('dpd|sur|saturday|bill', 30),
  ('dpd|sur|sunday|pay', 50),
  ('dpd|sur|sunday|bill', 60),
  ('dpd|sur|holiday|pay', 100),
  ('dpd|sur|holiday|bill', 100),
  ('dpd|alw|km|pay', 0.23),
  ('dpd|alw|km|bill', 0.29),
  ('dpd|alw|travel|pay', 6.5),
  ('dpd|alw|travel|bill', 8),
  ('dpd|alw|meal|pay', 9.5),
  ('dpd|alw|meal|bill', 11),
  ('gls|emp|B|pay', 15.2),
  ('gls|emp|B|bill', 26.95),
  ('gls|emp|C|pay', 17.1),
  ('gls|emp|C|bill', 30.4),
  ('gls|emp|CE|pay', 18.4),
  ('gls|emp|CE|bill', 33.8),
  ('gls|zzp|b-route|pay', 195),
  ('gls|zzp|b-route|bill', 230),
  ('gls|zzp|b-stop|pay', 1.4),
  ('gls|zzp|b-stop|bill', 1.65),
  ('gls|zzp|c-route|pay', 240),
  ('gls|zzp|c-route|bill', 285),
  ('gls|zzp|ce-route|pay', 280),
  ('gls|zzp|ce-route|bill', 330),
  ('gls|sur|overtime|pay', 25),
  ('gls|sur|overtime|bill', 30),
  ('gls|sur|night|pay', 20),
  ('gls|sur|night|bill', 25),
  ('gls|sur|saturday|pay', 25),
  ('gls|sur|saturday|bill', 30),
  ('gls|sur|sunday|pay', 50),
  ('gls|sur|sunday|bill', 60),
  ('gls|sur|holiday|pay', 100),
  ('gls|sur|holiday|bill', 100),
  ('gls|alw|km|pay', 0.23),
  ('gls|alw|km|bill', 0.29),
  ('gls|alw|travel|pay', 6.5),
  ('gls|alw|travel|bill', 8),
  ('gls|alw|meal|pay', 9.5),
  ('gls|alw|meal|bill', 11),
  ('fedex|emp|B|pay', 15.2),
  ('fedex|emp|B|bill', 29.15),
  ('fedex|emp|C|pay', 17.1),
  ('fedex|emp|C|bill', 32.85),
  ('fedex|emp|CE|pay', 18.4),
  ('fedex|emp|CE|bill', 36.55),
  ('fedex|zzp|b-route|pay', 200),
  ('fedex|zzp|b-route|bill', 250),
  ('fedex|zzp|b-stop|pay', 1.45),
  ('fedex|zzp|b-stop|bill', 1.8),
  ('fedex|zzp|c-route|pay', 245),
  ('fedex|zzp|c-route|bill', 305),
  ('fedex|zzp|ce-route|pay', 290),
  ('fedex|zzp|ce-route|bill', 355),
  ('fedex|sur|overtime|pay', 25),
  ('fedex|sur|overtime|bill', 30),
  ('fedex|sur|night|pay', 20),
  ('fedex|sur|night|bill', 25),
  ('fedex|sur|saturday|pay', 25),
  ('fedex|sur|saturday|bill', 30),
  ('fedex|sur|sunday|pay', 50),
  ('fedex|sur|sunday|bill', 60),
  ('fedex|sur|holiday|pay', 100),
  ('fedex|sur|holiday|bill', 100),
  ('fedex|alw|km|pay', 0.23),
  ('fedex|alw|km|bill', 0.29),
  ('fedex|alw|travel|pay', 6.5),
  ('fedex|alw|travel|bill', 8),
  ('fedex|alw|meal|pay', 9.5),
  ('fedex|alw|meal|bill', 11),
  ('transmission|emp|B|pay', 15.2),
  ('transmission|emp|B|bill', 24.2),
  ('transmission|emp|C|pay', 17.1),
  ('transmission|emp|C|bill', 27.3),
  ('transmission|emp|CE|pay', 18.4),
  ('transmission|emp|CE|bill', 30.35),
  ('transmission|zzp|b-route|pay', 195),
  ('transmission|zzp|b-route|bill', 215),
  ('transmission|zzp|b-stop|pay', 1.4),
  ('transmission|zzp|b-stop|bill', 1.55),
  ('transmission|zzp|c-route|pay', 240),
  ('transmission|zzp|c-route|bill', 265),
  ('transmission|zzp|ce-route|pay', 280),
  ('transmission|zzp|ce-route|bill', 310),
  ('transmission|sur|overtime|pay', 25),
  ('transmission|sur|overtime|bill', 30),
  ('transmission|sur|night|pay', 20),
  ('transmission|sur|night|bill', 25),
  ('transmission|sur|saturday|pay', 25),
  ('transmission|sur|saturday|bill', 30),
  ('transmission|sur|sunday|pay', 50),
  ('transmission|sur|sunday|bill', 60),
  ('transmission|sur|holiday|pay', 100),
  ('transmission|sur|holiday|bill', 100),
  ('transmission|alw|km|pay', 0.23),
  ('transmission|alw|km|bill', 0.29),
  ('transmission|alw|travel|pay', 6.5),
  ('transmission|alw|travel|bill', 8),
  ('transmission|alw|meal|pay', 9.5),
  ('transmission|alw|meal|bill', 11);

insert into public.rate_overrides (id, partner_id, driver_id, contract, rate_key, pay, until_on, reason)
select x.id, x.partner, d.id, x.contract, x.rate, x.pay, x.until::date, x.reason
from (values
  ('o1', 'amazon', 'Piotr Nowak', 'ZZP', 'zzp|b-route', 210, '2027-03-31', 'Long-haul routes'),
  ('o2', 'amazon', 'Yusuf Kaya', 'ZZP', 'zzp|b-stop', 1.55, '2027-06-30', 'Dense city stops'),
  ('o3', 'dpd', 'Marco Rossi', 'ZZP', 'zzp|c-route', 255, '2026-12-31', 'Own truck'),
  ('o4', 'dpd', 'Luca Bianchi', 'Employed', 'emp|B', 16, null, 'Senior driver'),
  ('o5', 'gls', 'Andrei Popescu', 'ZZP', 'zzp|b-route', 200, '2027-02-28', 'Weekend cover'),
  ('o6', 'fedex', 'Elena Petrova', 'Employed', 'emp|CE', 19.25, null, 'ADR certified'),
  ('o7', 'transmission', 'Mehmet Demir', 'ZZP', 'zzp|ce-route', 300, '2027-01-31', 'Night routes')
) as x(id, partner, name, contract, rate, pay, until, reason)
join public.drivers d on d.full_name = x.name;

insert into public.rate_changes (effective_on, partner_id, title, created_by, changes, created_at) values
  ('2027-01-01', null, 'CAO wage increase · employed pay +3.5%', 'Badr Blankendal', '{"amazon|emp|B|pay":15.73,"amazon|emp|C|pay":17.7,"amazon|emp|CE|pay":19.04,"dpd|emp|B|pay":15.73,"dpd|emp|C|pay":17.7,"dpd|emp|CE|pay":19.04,"gls|emp|B|pay":15.73,"gls|emp|C|pay":17.7,"gls|emp|CE|pay":19.04,"fedex|emp|B|pay":15.73,"fedex|emp|C|pay":17.7,"fedex|emp|CE|pay":19.04,"transmission|emp|B|pay":15.73,"transmission|emp|C|pay":17.7,"transmission|emp|CE|pay":19.04}', now() - interval '2 days'),
  ('2027-02-01', 'amazon', 'ZZP per stop · new Amazon contract', 'Fleur Jansen', '{"amazon|zzp|b-stop|pay":1.45,"amazon|zzp|b-stop|bill":1.75}', now() - interval '1 day');

insert into public.rate_history (changed_on, changed_by, partner_id, text, from_value, to_value, created_at) values
  ('2026-11-18', 'Fleur Jansen', 'dpd', 'ZZP C per route · pay', '€240', '€245', '2026-11-18 10:00+01'),
  ('2026-11-02', 'Badr Blankendal', 'transmission', 'Employed B · bill per hour', '€25.00', '€24.20', '2026-11-02 10:00+01'),
  ('2026-10-14', 'Thomas de Boer', null, 'Kilometre allowance · pay', '€0.22', '€0.23', '2026-10-14 10:00+02'),
  ('2026-09-29', 'Fleur Jansen', 'amazon', 'Override added · Yusuf Kaya', null, '€1.55 per stop', '2026-09-29 10:00+02'),
  ('2026-07-01', 'System', null, 'CAO wage increase · employed pay +2.8%', null, null, '2026-07-01 10:00+02');

insert into public.report_months (month, placed, days_to_place, active_drivers)
select make_date(2026, m.i::int, 1), m.placed, m.days, m.active
from unnest(
  array[18, 21, 24, 19, 26, 29, 33, 28, 25, 26, 31, null]::int[],
  array[16, 15, 14, 15, 13, 12, 12, 13, 11, 11, 10, null]::numeric[],
  array[318, 327, 336, 341, 352, 364, 377, 383, 389, 394, 400, 412]::int[]
) with ordinality as m(placed, days, active, i);

insert into public.partner_retention (partner_id, retention_pct) values
  ('fedex', 91), ('amazon', 88), ('transmission', 86), ('dpd', 84), ('gls', 79);

commit;
