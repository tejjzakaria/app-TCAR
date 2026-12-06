<!-- Developer: Zakaria Tejjani | zakaria.tejjani@gmail.com | +31682057991 -->

# Environments: local dev, staging, production

The portal has two Supabase projects. They share **schema only, never data**.

| Environment | Supabase project | App runs on | Supabase URL and key come from |
| --- | --- | --- | --- |
| Local dev | **staging** (`<staging-ref>`) | `npm run dev` on :3000 | `.env.local` (never committed) |
| Staging | **staging** (`<staging-ref>`) | Vercel Preview deployments | Vercel → Settings → Environment Variables → **Preview** |
| Production | **production** (`yvfuiebivlmnlaupfgyj`) | Vercel Production deployment | Vercel → Settings → Environment Variables → **Production** |

Staging is a second project on the Free plan, not a Supabase branch: branching needs the Pro plan. A Free project pauses after 7 days without traffic. Restore it from the dashboard (Project → Restore). This keeps the data.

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

1. 🔑 **Create the project.** Supabase dashboard → New project in the same organization, named `team-cargo-staging`, in the same region as production. Store the database password in your password manager.
2. **Apply the schema.** Run every file in `supabase/migrations/` in order (see [Applying migrations](#applying-migrations)):
   ```bash
   npx supabase@latest login
   npx supabase@latest db push --remote=<staging-ref>
   ```
   This also creates the storage buckets `partner-statements` and `driver-documents` with their policies. On a new project the first migrations add demo rows, and `clean_slate` removes them again. What remains is the company details, the five partner companies and a demo team list with no sign-in accounts.
3. **Configure auth.** Go to Authentication → URL Configuration:
   - Site URL: the staging address, e.g. `https://<staging-alias>.vercel.app`
   - Redirect URLs:
     `http://localhost:3000/**`
     `https://<staging-alias>.vercel.app/**`
     `https://*-<vercel-team-slug>.vercel.app/**` (lets every Preview deployment work)

   Then check these settings. Production is the reference for each one:
   - Authentication → Sign In / Providers: Email enabled, "Allow new users to sign up" **off**. Access is by invitation only.
   - Authentication → Multi-Factor: TOTP enabled. The app requires the authenticator code (aal2).
   - Authentication → Emails: if production has custom templates or SMTP, copy them.
4. **Add the first admin.** The team list on staging has no real users yet.
   1. 🔑 Authentication → Users → Add user → create the user with your own email and a password.
   2. Run this in SQL Editor on the **staging** project:
      ```sql
      insert into public.team_members (full_name, email, full_access, sort)
      values ('Your name', lower('you@example.com'), true, 0)
      on conflict (email) do update set full_access = true, active = true;
      ```
   3. Sign in on staging and set up the authenticator app when `/mfa` asks for it.
   After that, invite more test users from Settings → Team in the staging app.
5. **Deploy the Edge Functions** (only needed for invites and texted links):
   ```bash
   npx supabase@latest functions deploy invite-member send-links --remote=<staging-ref> --no-verify-jwt --use-api
   ```
   Secrets (Edge Functions → Secrets on the **staging** project): set `LINK_BASE_URL` to the staging address. **Leave the Twilio secrets unset on staging.** Then no text messages go out from staging, and `send-links` fails with an error instead.
6. 🔑 **Point local dev at staging.** Copy the staging URL and publishable key into `.env.local`. Generate a new `PII_ENCRYPTION_KEY` for staging (see the command in `.env.example`). Restart `npm run dev`.
7. 🔑 **Vercel.** Project → Settings → Environment Variables:
   - **Production**: the production URL and key, plus the production `PII_ENCRYPTION_KEY` (these should already be set).
   - **Preview**: the staging URL and key, plus the staging `PII_ENCRYPTION_KEY`. To use one fixed staging URL, scope these to a `staging` git branch and give that branch a domain under Settings → Domains.

   Redeploy after you change any variable.

## Applying migrations

The rule: **staging first, then production.** A migration reaches production only after it has run on staging and been checked there.

Use the Supabase CLI with an explicit `--remote=<ref>` on every command. **Do not run `supabase link`.** A linked project becomes the default target, and a command that forgets `--remote=<ref>` would then hit it. The CLI asks for the project's database password, which you type yourself.

```bash
# 1. Write the migration: supabase/migrations/<yyyymmddhhmmss>_<name>.sql
# 2. Staging: see what is pending, then apply it
npx supabase@latest migration list --remote=<staging-ref>
npx supabase@latest db push --remote=<staging-ref> --dry-run
npx supabase@latest db push --remote=<staging-ref>
# 3. Test the app against staging (local dev or the Preview deployment)
# 4. Production: the same, after the one-time step below
npx supabase@latest db push --remote=yvfuiebivlmnlaupfgyj --dry-run
npx supabase@latest db push --remote=yvfuiebivlmnlaupfgyj
```

The CLI records applied migrations in `supabase_migrations.schema_migrations` in each database. `db push` only runs files that are not in that table yet.

### One-time step on production (before its first `db push`)

Production's migrations were pasted into the SQL Editor, so its migration history table is empty. **Do not run `db push` on production before fixing that.** It would run every migration again, including `clean_slate`, which deletes data. Mark the existing migrations as applied first. This writes only to the history table and does not change the schema:

```bash
npx supabase@latest migration list --remote=yvfuiebivlmnlaupfgyj   # read-only: shows the remote history column empty
npx supabase@latest migration repair --status applied --remote=yvfuiebivlmnlaupfgyj \
  20261204120000 20261204180000 20261204200000 20261205090000 20261205160000 \
  20261205180000 20261205200000 20261205220000 20261205230000 20261205240000 \
  20261205250000 20261205260000 20261205270000 20261205280000 20261205290000 \
  20261205300000 20261205310000 20261205320000 20261205330000 20261206100000 \
  20261206120000
npx supabase@latest migration list --remote=yvfuiebivlmnlaupfgyj   # all 21 local and remote; db push --dry-run says up to date
```

Only list migrations that production really has. Check with `migration list` first.

If you prefer to keep pasting into the SQL Editor for production, that still works. Paste on staging first, then on production. In that case never run `db push` against production.

## Never

- Copy production data into staging, whether by dump/restore, a CSV export or `npm run import`. The import script writes real personal data into whichever project `.env.local` points at. Since `.env.local` now points at staging, run it only when you deliberately target production.
- Put test data into production, or run self-made test scripts there that do not roll back.
- Set the Twilio secrets on staging.
- Commit `.env.local` or `private-data/`.
