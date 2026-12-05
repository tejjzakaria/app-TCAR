-- Developer: Zakaria Tejjani
-- Email: zakaria.tejjani@gmail.com
-- Phone: +31682057991
--
-- Which notifications each person has read.
--
-- The bell in the top bar builds its notifications from live data (documents
-- that expire, new applications, unfilled shifts, overdue invoices, review
-- flags). Each one has a stable key, such as "doc:<id>:2026-12-31"; reading it
-- stores that key here, so it stays read on every device.
--
-- Personal screen state, like the notification settings: each person sees and
-- changes only their own rows, and it is not written to the activity log.

begin;

create table public.notification_reads (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 200),
  read_at timestamptz not null default now(),
  primary key (user_id, key)
);

alter table public.notification_reads enable row level security;
revoke all on public.notification_reads from anon, public;
grant select, insert, update, delete on public.notification_reads to authenticated;
create policy "Own notification reads" on public.notification_reads for all to authenticated
  using ((select auth.uid()) = user_id and (select private.is_staff()))
  with check ((select auth.uid()) = user_id and (select private.is_staff()));

commit;
