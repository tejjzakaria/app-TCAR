<!-- Developer: Zakaria Tejjani | zakaria.tejjani@gmail.com | +31682057991 -->

# Environments: local dev, staging, production

The portal has two Supabase projects. They share **schema only, never data**.

| Environment | Supabase project | App runs on | Supabase URL and key come from |
| --- | --- | --- | --- |
| Local dev | **staging** (`qspyaliwswkbxjhjpkry`) | `npm run dev` on :3000 | `.env.local` (never committed) |
| Staging | **staging** (`qspyaliwswkbxjhjpkry`) | https://app-tcar-staging.vercel.app (the `staging` git branch) | Vercel → Settings → Environment Variables → **Preview, branch `staging`** |
| Production | **production** (`yvfuiebivlmnlaupfgyj`) | Vercel Production deployment | Vercel → Settings → Environment Variables → **Production** |

Staging is the project `app-tcar-staging` (region eu-central-1; production is in eu-west-1). It is a second project on the Free plan, not a Supabase branch: branching needs the Pro plan. A Free project pauses after 7 days without traffic. Restore it from the dashboard (Project → Restore). This keeps the data.

## Variables

The app reads its database from environment variables only (`lib/supabase/env.ts`). `.env.example` lists every variable.

| Variable | Per environment | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes | `sb_publishable_…`. Safe in the browser, because RLS protects the data. |
| `OPENAI_API_KEY` | can be shared | Server-only |
| `PII_ENCRYPTION_KEY` | **yes, different** | Staging gets a new key. Production keeps its current key. |

`NEXT_PUBLIC_*` values are baked into the build. After you change one, restart `npm run dev` or redeploy on Vercel. Changing the value alone does nothing to a deployment that already exists.

No Supabase secret key (`sb_secret_…` / `service_role`) goes into any env file or into Vercel. The app never uses it. The Edge Functions get it from Supabase itself. `npm run import` asks for it in the terminal.

## One-time setup of staging

You do the steps marked 🔑, because they involve accounts or secrets.

1. 🔑 **Create the project.** ✅ Done on 2026-12-06: `app-tcar-staging`. The Free plan allows 2 active projects, so `routehq` was paused to make room.
2. **Apply the schema.** ✅ Done on 2026-12-06: all 21 migrations. To run it again on a new project, see [Applying migrations](#applying-migrations):
   ```bash
   npx supabase@3.5.0 login
   npm run db:migrate -- --project=qspyaliwswkbxjhjpkry --apply
   ```
   This also creates the storage buckets `partner-statements` and `driver-documents` with their policies. On a new project the first migrations add demo rows, and `clean_slate` removes them again. What remains is the company details, the five partner companies and a demo team list with no sign-in accounts.
3. **Configure auth.** ✅ Done on 2026-12-06: Site URL `https://app-tcar-staging.vercel.app`, redirect URLs `http://localhost:3000/**`, `https://app-tcar-staging.vercel.app/**` and `https://app-tcar-git-staging-skafandri2.vercel.app/**`, sign-ups off, TOTP on. For reference, the general recipe: Go to Authentication → URL Configuration:
   - Site URL: the staging address, e.g. `https://<staging-alias>.vercel.app`
   - Redirect URLs:
     `http://localhost:3000/**`
     `https://<staging-alias>.vercel.app/**`
     `https://*-<vercel-team-slug>.vercel.app/**` (lets every Preview deployment work)

   Then check these settings. Production is the reference for each one:
   - Authentication → Sign In / Providers: Email enabled, "Allow new users to sign up" **off**. Access is by invitation only.
   - Authentication → Multi-Factor: TOTP enabled. The app requires the authenticator code (aal2).
   - Authentication → Emails: if production has custom templates or SMTP, copy them.
4. **Add the first admin.** ✅ Done on 2026-12-06 for zakaria.tejjani@gmail.com (full access, authenticator set up). For anyone else:
   1. 🔑 Authentication → Users → Add user → create the user with your own email and a password.
   2. Run this in SQL Editor on the **staging** project:
      ```sql
      insert into public.team_members (full_name, email, full_access, sort)
      values ('Your name', lower('you@example.com'), true, 0)
      on conflict (email) do update set full_access = true, active = true;
      ```
   3. Sign in on staging and set up the authenticator app when `/mfa` asks for it.
   After that, invite more test users from Settings → Team in the staging app.
5. **Deploy the Edge Functions** (only needed for invites and texted links). ✅ Deployed on 2026-12-06, with no secrets set:
   ```bash
   npx supabase@3.5.0 functions deploy invite-member send-links --remote=qspyaliwswkbxjhjpkry --no-verify-jwt --use-api
   ```
   Secrets (Edge Functions → Secrets on the **staging** project): set `LINK_BASE_URL` to the staging address. **Leave the Twilio secrets unset on staging.** Then no text messages go out from staging, and `send-links` fails with an error instead.
6. 🔑 **Point local dev at staging.** ✅ Done on 2026-12-06. The production values were moved to `.env.prod.local`, which is git-ignored and not loaded by Next.js; keep it for Vercel Production. Copy the staging URL and publishable key into `.env.local`. Generate a new `PII_ENCRYPTION_KEY` for staging (see the command in `.env.example`). Restart `npm run dev`.
7. **Vercel.** ✅ Done on 2026-12-06. Team `skafandri2`, project `app-tcar`.
   - **Production:** https://app-tcar.vercel.app deploys from `main`. The four variables are set for "Production and Preview" with the **production** values.
   - **Staging:** https://app-tcar-staging.vercel.app deploys from the `staging` git branch. Three variables override the production values for that branch only (Preview, branch `staging`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `PII_ENCRYPTION_KEY`, all with the **staging** values. `OPENAI_API_KEY` is shared. On 2026-12-06 the built JavaScript was checked: the staging site references only the staging project, and the production site only the production project.
   - **Other Preview deployments** (any other branch) still get the production values. Don't open preview branches against production data; push to `staging` instead.
   - **Updating staging:** `git push origin main:staging` (or merge into `staging`). Each new commit on the branch deploys and moves the domain. A commit that Vercel has already built for `main` doesn't deploy again on its own: use Deployments → ⋯ → Create Deployment → `staging`.
   - **Vercel Authentication:** turned **off** on 2026-12-06 (Settings → Deployment Protection), so the client can open the staging link without a Vercel account. This makes every Preview deployment public, not only staging. The app itself still asks for a sign-in and the authenticator code. Preview deployments of other branches use production data, so keep them rare, or turn the protection back on when the client's testing ends.

   Redeploy after you change any variable.

## Applying migrations

The rule: **staging first, then production.** A migration reaches production only after it has run on staging and been checked there.

There are two ways to apply them. Both write to the same history table (`supabase_migrations.schema_migrations`), so you can switch between them.

**`npm run db:migrate`** (`scripts/db/migrate.ts`) sends each pending migration over HTTPS through `supabase db query`. It needs only `npx supabase@3.5.0 login`: no database password, no secret key. Use it on networks that block the Postgres ports. On 2026-12-06 the dev machine's network refused 5432 and 6543, so `db push` hung at "Initialising login role". Without `--apply` it is a dry run. For production it also needs `--production`.

```bash
npm run db:migrate -- --project=qspyaliwswkbxjhjpkry            # staging: list pending
npm run db:migrate -- --project=qspyaliwswkbxjhjpkry --apply    # staging: apply
# test the app against staging, then:
npm run db:migrate -- --project=yvfuiebivlmnlaupfgyj            # production: list pending
npm run db:migrate -- --project=yvfuiebivlmnlaupfgyj --apply --production
```

**`supabase db push`** connects to Postgres directly, so it needs port 5432 open. Pass `--remote=<ref>` explicitly every time. **Do not run `supabase link`.** A linked project becomes the default target, and a command that forgets `--remote=<ref>` would then hit it. The CLI also remembers the last project you passed to `--remote=<ref>` (in `supabase/.temp/`, git-ignored). So a bare `--remote` with no ref goes to whichever project was used last. Always write the ref.

```bash
# 1. Write the migration: supabase/migrations/<yyyymmddhhmmss>_<name>.sql
# 2. Staging: see what is pending, then apply it
npx supabase@3.5.0 migration list --remote=qspyaliwswkbxjhjpkry
npx supabase@3.5.0 db push --remote=qspyaliwswkbxjhjpkry --dry-run
npx supabase@3.5.0 db push --remote=qspyaliwswkbxjhjpkry
# 3. Test the app against staging (local dev or the Preview deployment)
# 4. Production: the same, after the one-time step below
npx supabase@3.5.0 db push --remote=yvfuiebivlmnlaupfgyj --dry-run
npx supabase@3.5.0 db push --remote=yvfuiebivlmnlaupfgyj
```

The CLI records applied migrations in `supabase_migrations.schema_migrations` in each database. `db push` only runs files that are not in that table yet.

### One-time step on production (before its first `db push` or `db:migrate`)

✅ Done on 2026-12-06. Production's schema was first compared object by object with staging (tables, columns, functions, policies, triggers), and the 21 migrations were recorded with the SQL below. `20261206140000_driver_app` was then applied with `db:migrate --production`. Keep the steps for reference.

Production's migrations were pasted into the SQL Editor, so its migration history table is empty. **Do not run either tool on production before fixing that.** Both would run every migration again, including `clean_slate`, which deletes data. `db:migrate` refuses to run while a database has tables but no history. Mark the existing migrations as applied first. This writes only to the history table and does not change the schema. `migration repair` needs port 5432. Where that port is blocked, run the equivalent in the production SQL Editor:

```sql
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text not null primary key, statements text[], name text);
insert into supabase_migrations.schema_migrations (version, name)
select split_part(f, '_', 1), substring(f from position('_' in f) + 1)
from unnest(array[
  '20261204120000_portal', '20261204180000_partner_statements', '20261204200000_statement_layouts',
  '20261205090000_drop_rates', '20261205160000_clean_slate', '20261205180000_multi_partner_drivers',
  '20261205200000_security', '20261205220000_back_office', '20261205230000_payroll_leave_bank_housing',
  '20261205240000_activity_log', '20261205250000_driver_flags', '20261205260000_service_role_access',
  '20261205270000_notification_reads', '20261205280000_member_permissions', '20261205290000_drop_reports',
  '20261205300000_planning', '20261205310000_planning_usual_routes', '20261205320000_planning_board',
  '20261205330000_planning_confirm_hours', '20261206100000_statement_driver_rates', '20261206120000_statement_route_rates'
]) as f
on conflict (version) do nothing;
```

Or with the CLI, where 5432 is open:

```bash
npx supabase@3.5.0 migration list --remote=yvfuiebivlmnlaupfgyj   # read-only: shows the remote history column empty
npx supabase@3.5.0 migration repair --status applied --remote=yvfuiebivlmnlaupfgyj \
  20261204120000 20261204180000 20261204200000 20261205090000 20261205160000 \
  20261205180000 20261205200000 20261205220000 20261205230000 20261205240000 \
  20261205250000 20261205260000 20261205270000 20261205280000 20261205290000 \
  20261205300000 20261205310000 20261205320000 20261205330000 20261206100000 \
  20261206120000
npx supabase@3.5.0 migration list --remote=yvfuiebivlmnlaupfgyj   # all 21 local and remote; db push --dry-run says up to date
```

Only list migrations that production really has. Check with `migration list` first.

If you prefer to keep pasting into the SQL Editor for production, that still works. Paste on staging first, then on production. In that case never run `db push` against production.

## Driver app (`/driver`)

Drivers sign in with an **email and a password that the office sets**. Nothing is texted or emailed. On the driver's page in the portal, go to **Driver app** and fill in:
- **Login email:** usually the driver's work email, never a team member's email.
- **Password:** type one or press Generate.

**Create login** then calls the `invite-driver` Edge Function. It makes a confirmed sign-in account and links it in `driver_logins`. **Copy login** puts the app address, email and password on the clipboard, ready to send to the driver. The same dialog changes the email or sets a new password, and **Remove access** deletes the account.

| | Staging | Production |
| --- | --- | --- |
| Migrations `20261206140000_driver_app`, `20261206160000_driver_app_password` | ✅ 2026-12-06 | ✅ 2026-12-06 |
| `invite-driver` function (email + password) | ✅ deployed | ✅ deployed |
| Site URL | `https://app-tcar-staging.vercel.app` | `https://app-tcar.vercel.app` (redirects: localhost and `https://app-tcar.vercel.app/**`) |

### Van check and clock (step 2)

Before a shift the driver opens **Start van check** on Today:
1. **Scan the van.** Only the QR sticker on the windshield, with the app's camera: no reading the plate and no typing it. The sticker holds `TEAMCARGO:<plate>:<code>`, where the code is the van's own random `vehicles.qr_code`, so only a sticker printed from Fleet starts a check (`driver_van_check_scan`); any other QR code is refused and the driver is told why. Only the van planned for the shift is accepted: another van's sticker is refused, and the office changes the van on the Planning page when needed (a shift without a planned van takes any van, flagged for the office). Clocking in is refused when the office changed the van after the check, so the driver scans the new one. On phones without a built-in barcode reader (iPhone) the app reads the picture in small windows, so jsQR sees one of the sticker's three codes at a time (`app/driver/check/qr-reader.ts`). Old stickers (just the plate) keep working for a van until its new sticker is scanned once (`vehicles.qr_scanned_at`). The old `driver_van_check_start` refuses `plate` and `typed`; earlier checks with those methods stay as they were.
2. **Six photos:** front, back, both sides, interior, and the dashboard with the mileage. Then the driver says whether there is new damage, with a note.
3. **Clock in.** A timer runs on Today. **Clock out** asks for the break.

Where it shows in the portal:
- **Fleet → Van checks:** the last 60 days, with the photos, the damage and the clock times. **Fleet → Vehicles:** **QR codes (n)** downloads a PDF with a windshield sticker for each van shown that is Active or Off road, four to an A4 sheet (landscape) with dashed cut lines; a van's ⋯ menu has **QR code (PDF)** for one. A sticker shows the plate in large type, the make and model, the kind of vehicle, and the same QR code three times, so a damaged code leaves others to scan; its texts come from the fleet dictionaries, the portal's language first and the other one under it. The QR code is no link: a link would open the browser, where the driver is not signed in. The PDF is made in the browser (`lib/fleet/qr-sign.ts`, fonts in `public/fonts/sign`) from the codes the `vanQrCodes` action reads. Stickers from the first version (a link with `?van=`) no longer scan.
- **Planning → Confirm hours:** a shift the driver clocked in and out fills in with those times, and shows "Driver app: 06:47–15:31".

Tables `van_checks` and `shift_clocks`; photos are in the private bucket `van-checks`. Drivers write only through the `driver_*` functions, and may upload only into their own open check's folder.

| | Staging | Production |
| --- | --- | --- |
| Migration `20261206180000_driver_van_check` | ✅ 2026-12-06 | ✅ 2026-12-06 |

### Hours, documents, sick and Me (step 3)

The driver app now has five tabs: Today, Shifts, Hours, Documents, Me.
- **Hours:** this week per day (approved or waiting), the eight weeks before it (waiting, approved, or paid once the payroll period is exported or closed), and payslips. Clocked shifts the office has not confirmed count as waiting.
- **Payslips:** Payroll adds them on the driver's page in the portal (**Payslips**: month, net pay, paid on, the PDF). They go to the private bucket `payslips`, one folder per driver, and the driver can open only their own.
- **Documents:** what is on file, with a warning for a document that expired, expires within 30 days, is missing or was asked for. The driver photographs it (both sides for an ID card, licence or residence permit) and sends it for review. The office reviews it on **Documents → Sent by drivers**: accept with the dates (it goes on file) or send it back with a reason the driver sees. Photos go to `driver-documents` under `app/<driver id>/`.
- **Call in sick:** from Today. The day (today up to two weeks ahead), when they expect to be back, a note and whether to call back. The planned shifts in that time are cancelled straight away. The driver can undo it for two hours, or until the office handles it, and the shifts go back on the plan. The report shows on top of **Planning** until someone marks it handled, and in the bell.
- **Me:** WhatsApp and call the office, common questions, their details (phone, email, last digits of the bank account, licence), the notifications switch for this phone, the shift reminder switch, language and sign out.

Tables `payslips`, `document_submissions`, `sick_reports`, and `driver_logins.shift_reminders`.

| | Staging | Production |
| --- | --- | --- |
| Migration `20261206220000_driver_hours_documents_sick` | ✅ 2026-12-06 | ✅ 2026-12-06 |

### Push notifications (step 4)

Drivers turn notifications on from a card on Today or the switch on Me. On an iPhone this works only once the app is on the Home Screen (iOS 16.4 or later). What they get:
- **Shift reminders:** at 19:00 the evening before, and an hour before the start if they have not clocked in. Only when the reminder switch on Me is on.
- **Schedule:** the week is published; a shift is added, changed or cancelled in a published week. Changes within two minutes go out as one message. The driver's own changes (calling in sick) and confirming hours send nothing.
- **Documents:** sent back (with the reason) or accepted; 30, 14, 7, 1 and 0 days before one expires (at 09:00).
- **Pay:** hours of a week approved (one message per week, 5 minutes after the last approval); a new payslip.

How it runs:
- `push_subscriptions` holds one row per phone; `push_queue` holds what is waiting. Triggers fill the queue. The pg_cron job `push-tick` runs `private.push_tick()` every 30 seconds: it adds the reminders and, when something is due, calls the Edge Function **`push-send`** through pg_net. Messages, published weeks, documents and payslips are sent at once. A shift change waits 30 seconds (each new edit of that shift restarts the wait, so a burst of edits is one message), hours approved 5 minutes. Reminders, shift news and messages go out with high urgency, so a phone shows them at once. The rest may wait until the phone wakes. Migration `20261207200000_push_faster` (staging ✅ 2026-12-07, production ✅ 2026-12-07).
- `push-send` writes each message in the phone's language (English or Dutch) and sends it with Web Push. Phones that are gone are deleted; failures are tried again (5 times at most).
- **VAPID keys:** `push-send` makes them on its first run and stores them, with its own address, in `private.push_settings`. Nobody types a key anywhere. Never change them by hand: every phone would have to turn notifications on again.
- The service worker is `public/driver/sw.js` (scope `/driver/`). It only shows notifications and opens the right screen; it caches nothing.

Deploy and first run, per project (the first call makes the keys; until then nothing is sent):

```bash
npx supabase functions deploy push-send --remote=<ref> --no-verify-jwt --use-api
curl -s -X POST https://<ref>.supabase.co/functions/v1/push-send -H 'Content-Type: application/json' -d '{}'
```

| | Staging | Production |
| --- | --- | --- |
| Migration `20261207090000_driver_push` | ✅ 2026-12-06 | ✅ 2026-12-06 |
| Edge Function `push-send` (deployed and run once) | ✅ 2026-12-06 | ✅ 2026-12-06 |

### Driver app ↔ portal links

What the driver app showed that the office could not act on, and what the office did that never reached the app:
- **Hours:** weekly timesheets count in the driver app, with the portal's Hours rule: a driver and depot with a timesheet for a week keeps the timesheet only, so its shifts are not counted twice. Approving a timesheet sends the same "hours approved" notification as shifts.
- **Payroll** (new page, area Payroll): payroll periods with their status. A period that is **Exported** or **Closed** makes the driver app show the weeks that end in it as "Paid". `exported_at` is filled in by the database when a period leaves Open, and cleared when it is opened again. Adding needs Payroll "Edit"; deleting "Edit + delete".
- **Van checks:** new damage or not the planned van shows in the bell (Fleet "Edit", last two weeks) until someone clicks **Mark handled** on **Fleet → Van checks** (filter "Needs follow-up"). `handled_at` and `handled_by` are the only columns the office may change.
- **Bank account:** people who may edit private details can add or change a driver's IBAN on the driver page. It is stored encrypted; the audit log records the change without the number.

Part 2 (migration `20261207150000_driver_portal_links_2`):
- **Office texts:** the office name, WhatsApp number (falls back to the phone), when hours are approved (day and time), the sick-report time, the swap notice and the document check time come from **Settings → Company → Driver app** (`company_settings`), not from the code. The app reads them through `driver_me().office`.
- **App use:** opening the app writes `driver_app_seen` (at most every five minutes, kept out of the audit log). The driver page shows when they last opened it, how many phones get notifications and the reminder switch. The drivers list has a phone icon and a **Driver app** filter (`driver_app_overview()`).
- **Notifications for staff:** the driver page lists the last 20 notifications with Sent / Waiting / Retrying / Failed (`driver_push_status()`; Failed means 5 tries).
- **Messages to drivers:** Drivers "edit" (or Planning "edit" over every depot) can message one driver from the driver page, or everyone / a depot / everyone planned on a day from **Drivers → Message drivers** (`send_driver_message()`). Only drivers with a login who are Onboarding or Active get it. Drivers read it under Messages (a card on Today while unread); phones with notifications get a push (kind `message`). The driver page shows whether each one was read.
- **Live clock on Planning:** today's chips show clocked in / out, doing the van check, late (5 minutes after the planned start without clocking in), new van damage and another van. The board reloads every 2 minutes while the tab is open. Wrong clock times are still fixed under **Confirm hours**.
- **Sick reports:** a history on the driver page (12 months) and under **Leave** (60 days), handled or not. Planning "edit" can change the back date.
- **Documents:** a **Reviewed** tab (60 days) with the photos, who reviewed and the reason. Accepted documents keep every photo (`driver_documents.photos`), not only the first.
- **Smaller:** payslip amount and paid date can be edited without a new file; overtime in the app only counts against contract hours; the activity log names the driver app tables.

| | Staging | Production |
| --- | --- | --- |
| Migration `20261207120000_driver_portal_links` | ✅ 2026-12-07 | ✅ 2026-12-07 |
| Migration `20261207150000_driver_portal_links_2` | ✅ 2026-12-07 | ✅ 2026-12-07 |
| Edge Function `push-send` with kind `message` | ✅ 2026-12-07 | ✅ 2026-12-07 |

**One phone at a time** (migration `20261207180000_driver_one_device`). Signing in calls `driver_claim_session()`. It records the session in `driver_sessions`, ends the driver's other Supabase sessions and removes the notification subscriptions of other phones. `private.my_driver_id()` refuses any other session at once, even while its access token is still valid. The old phone goes to the sign-in page with "signed in on another phone" (`driver_session_state()` = `other_device`). Drivers signed in before this change have no row yet, so they keep working until they sign in somewhere.

| | Staging | Production |
| --- | --- | --- |
| Migration `20261207180000_driver_one_device` | ✅ 2026-12-07 | ✅ 2026-12-07 |

### Leave and swaps

- **Leave** (`/driver/leave`). A driver asks for Holiday, ATV or Unpaid leave from today up to a year ahead, at most 9 weeks at once, and sees their Holiday and ATV hours left (from `leave_summary`). Requests go to `leave_requests`. Planning (edit) or Leave (edit) approves or rejects them in the **Requests** panel on Planning, or under Leave. Approving runs `leave_decide()`. It marks each day as "can't work" in `driver_availability` and cancels the planned shifts on those days that nobody clocked in on. The driver gets a `leave_decided` message.
- **Swaps** (`/driver/swap`, the Swap button under a future shift in a published week). The driver offers the shift to a free colleague from the same depot; colleagues show as "Sara B.". The colleague gets a `swap_request` message and answers on Today or Shifts. An accepted swap waits in the Requests panel for a planner of that depot, who runs `swap_decide()`. Approving moves the shift to the colleague. Both drivers get a `swap_update` message. A swap that is still open expires when the shift's driver, day, times, depot or status change.
- Decisions hold back the usual "shift cancelled / new shift" messages (`tc.push_quiet`), because the decision's own message already says it.
- The portal bell shows new leave requests and accepted swaps to Planning (edit).

| | Staging | Production |
| --- | --- | --- |
| Migration `20261207220000_driver_leave_swaps` | ✅ 2026-12-07 | ✅ 2026-12-07 |
| Edge Function `push-send` with `leave_decided`, `swap_request`, `swap_update` | ✅ 2026-12-07 | ✅ 2026-12-07 |

### Documents at first sign-in

When the office makes or changes a driver's login (profile → Driver app), it can tick documents the driver must send first. The ticks are stored on `driver_logins.docs_asked`, each with when it was asked, and saved with `driver_login_docs()`. Until each one was sent (`driver_docs_due()`), every app page sends the driver to `/driver/start`, which shows only the upload screen. A photo waiting for review counts as sent. The office checks the photos in the usual Documents review. Besides documents a login can ask for a private email (typed in the app, saved on `driver_private.private_email`), a selfie, and "Passport or ID card" (either one counts). A new login has those three ticked by default. A later rejection does not lock the app again; unticking a document and ticking it again asks for it again.

| | Staging | Production |
| --- | --- | --- |
| Migration `20261208230000_driver_login_docs` | ✅ 2026-12-07 | ✅ 2026-12-07 |
| Migration `20261208240000_driver_onboarding` | ✅ 2026-12-07 | ✅ 2026-12-07 |

**Why a driver's email may never be a team member's email.** Staff rights come from the email in the session (`team_members.email`). Two guards keep the two apart:
- `driver_login_link` refuses an account whose email is on the team list.
- A trigger on `team_members` refuses a team member whose email belongs to a driver login.

**Text codes, for later.** The first version used phone numbers and texted codes. It is switched off in the app, and `driver_logins.phone` stays for when it comes back. Leftovers from that version:
- **Staging:** the Phone provider is on, and the Send SMS hook points at `public.staging_send_sms`. That function does nothing and is not a migration, so never add it to production.
- **Production:** the Phone provider is on with Twilio values saved. Nobody can use it, because no account has a phone number and sign-ups are off.
- **Production:** the `LINK_BASE_URL` secret is set but `invite-driver` no longer reads it.

## Demo data on staging

Staging has made-up, linked demo data, so every page has something to show. `npm run db:seed-staging` (`scripts/db/seed-staging.ts`) builds it. It refuses any project other than staging, and it refuses to run when `.env.local` doesn't point at staging.

```bash
npm run db:seed-staging                    # dry run: builds the data, prints the counts
npm run db:seed-staging -- --apply --reset # empties the demo tables, then writes fresh data
```

- **Volume:** about 113,000 rows. That covers 172 drivers (118 active, 10 starting, 38 who left, 6 who never started), 6 depots, 66 vehicles, 35,000 shifts, 42,000 partner work rows, 24 partner statements with 14,000 lines, 75 invoices, 600 bank transactions, payroll, leave, deductions, 48 applications and six weeks of demo team activity in the log.
- **How it links up:**
  - Shifts come from placements, the drivers' days and the depots' needs.
  - Partner work and the GLS/DPD statements come from shifts. Invoices come from partner work.
  - Bank payments come from invoices and statements.
  - Fines and damage go on the van the driver drove that day. Payroll comes from hours, leave and deductions.
  - Planning shows the last six published weeks, this week, and next week as an unpublished draft with gaps.
- **Dates:** relative to the day you run it. Nothing is dated after today except planning, future starters, partner requests and expiry dates. Run it again with `--reset` to refresh.
- **Test values:**
  - BSNs are in the 9999… test range, IBANs use the non-existent bank code `TEST`, and phone numbers are in the unissued +31 6 00 range.
  - Private emails are `@example.com`. Names are random combinations.
  - The private fields are encrypted with staging's own `PII_ENCRYPTION_KEY`.
- **What `--reset` keeps:** partners, pay codes, company details, the team list and sign-in accounts. It removes only the demo team's log rows.
- **Not included:** PDF files for partner statements and driver documents. The rows exist but there is no file behind them, so "open PDF" fails on staging.
- **Same data every run:** the generator uses a fixed random seed (`--seed=<n>` changes it). Each request turns off the tables' audit triggers and turns them back on at its end, so the log isn't flooded with "System" inserts.

## Never

- Copy production data into staging, whether by dump/restore, a CSV export or `npm run import`. The import script writes real personal data into whichever project `.env.local` points at. Since `.env.local` now points at staging, run it only when you deliberately target production.
- Put test data into production, or run self-made test scripts there that do not roll back.
- Set the Twilio secrets on staging.
- Commit `.env.local` or `private-data/`.
