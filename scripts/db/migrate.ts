/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

/**
 * Applies the pending files in supabase/migrations/ to one Supabase project,
 * in order. Use this where `supabase db push` cannot connect, for example on a
 * network that blocks the Postgres ports (5432/6543): it sends the SQL over
 * HTTPS through `supabase db query`.
 *
 *   npm run db:migrate -- --project=<ref>            dry run: lists pending migrations
 *   npm run db:migrate -- --project=<ref> --apply    applies them
 *
 * Production (yvfuiebivlmnlaupfgyj) also needs --production, and only after
 * the same migrations ran on staging. See docs/environments.md.
 *
 * Each migration and the row that records it go in one request. When a
 * statement fails, Postgres rolls back the whole request and the script stops.
 * A migration with its own begin/commit is the exception: what it committed
 * stays. Applied versions are written to supabase_migrations.schema_migrations,
 * the same table `supabase db push` and `supabase migration list` read, so the
 * two tools can be mixed.
 *
 * Needs `npx supabase login` once. No database password or secret key: the
 * CLI uses your Supabase account.
 */

const CLI = "supabase@3.5.0";
const PRODUCTION = "yvfuiebivlmnlaupfgyj";
const ROOT = resolve(import.meta.dirname, "../..");
const DIR = join(ROOT, "supabase", "migrations");
const FILE = /^(\d{14})_([a-z0-9_]+)\.sql$/;

const HISTORY = `
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text not null primary key);
alter table supabase_migrations.schema_migrations add column if not exists statements text[];
alter table supabase_migrations.schema_migrations add column if not exists name text;
`;

type Migration = { version: string; name: string; file: string };

function option(name: string): string | null {
  const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3) : null;
}

/** Runs `supabase db query` against the project; returns the result rows. */
function query(ref: string, args: string[]): Record<string, unknown>[] {
  const run = spawnSync("npx", ["-y", CLI, "db", "query", `--remote=${ref}`, "--output-format", "json", ...args], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.status !== 0) {
    const out = `${run.stdout ?? ""}${run.stderr ?? ""}`.trim();
    let message = out;
    try {
      message = JSON.parse(out.slice(out.indexOf("{"))).error?.message ?? out;
    } catch {
      // Not JSON: show the CLI's own text.
    }
    throw new Error(message || `supabase db query exited with ${run.status}`);
  }
  const out = run.stdout ?? "";
  const start = out.indexOf("{");
  if (start < 0) return [];
  const parsed = JSON.parse(out.slice(start)) as { rows?: Record<string, unknown>[] };
  return parsed.rows ?? [];
}

function sqlText(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function localMigrations(): Migration[] {
  return readdirSync(DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((file) => {
      const m = FILE.exec(file);
      if (!m) throw new Error(`Unexpected file name in supabase/migrations: ${file}`);
      return { version: m[1], name: m[2], file };
    });
}

function appliedVersions(ref: string): Set<string> {
  const [{ exists }] = query(ref, ["--read-only", "select to_regclass('supabase_migrations.schema_migrations') is not null as exists"]);
  if (!exists) return new Set();
  const rows = query(ref, ["--read-only", "select version from supabase_migrations.schema_migrations order by version"]);
  return new Set(rows.map((r) => String(r.version)));
}

function main(): void {
  const ref = option("project");
  if (!ref || !/^[a-z]{20}$/.test(ref)) throw new Error("Pass the project ref: --project=<20 letters>.");
  const apply = process.argv.includes("--apply");
  if (ref === PRODUCTION && apply && !process.argv.includes("--production")) {
    throw new Error(`${ref} is production. Apply on staging first, then add --production.`);
  }

  const local = localMigrations();
  const applied = appliedVersions(ref);
  const unknown = [...applied].filter((v) => !local.some((m) => m.version === v));
  if (unknown.length) console.warn(`Applied in the database but not in supabase/migrations: ${unknown.join(", ")}`);

  // A database whose migrations were pasted by hand has tables but no history:
  // applying would run every migration again (clean_slate deletes data).
  if (!applied.size) {
    const [{ tables }] = query(ref, ["--read-only", "select count(*)::int as tables from pg_tables where schemaname = 'public'"]);
    if (Number(tables) > 0) {
      throw new Error(
        `${ref} has ${tables} tables in public but no migration history. Record the migrations it already has first ` +
          "(docs/environments.md → One-time step on production). Nothing was applied.",
      );
    }
  }

  const pending = local.filter((m) => !applied.has(m.version));
  console.log(`${ref}${ref === PRODUCTION ? " (production)" : ""}: ${applied.size} applied, ${pending.length} pending.`);
  for (const m of pending) console.log(`  ${m.file}`);
  if (!pending.length) return;
  if (!apply) {
    console.log("Dry run: nothing applied. Add --apply to apply these.");
    return;
  }

  query(ref, ["--yes", HISTORY]);
  const tmp = mkdtempSync(join(tmpdir(), "migrate-"));
  try {
    for (const m of pending) {
      process.stdout.write(`Applying ${m.file} … `);
      const sql = readFileSync(join(DIR, m.file), "utf8");
      const record = `insert into supabase_migrations.schema_migrations (version, name) values (${sqlText(m.version)}, ${sqlText(m.name)});`;
      const path = join(tmp, m.file);
      writeFileSync(path, `${sql}\n;\n${record}\n`);
      try {
        query(ref, ["--yes", "--file", path]);
      } catch (err) {
        console.log("failed.");
        throw new Error(`${m.file}: ${(err as Error).message}\nStopped. Later migrations were not applied.`);
      }
      console.log("done.");
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`All ${pending.length} pending migrations applied to ${ref}.`);
}

try {
  main();
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
