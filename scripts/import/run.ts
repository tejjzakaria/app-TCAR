/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Scope } from "./finalize.ts";
import { buildImport, FILE_NAMES } from "./pipeline.ts";
import { writeReport } from "./report.ts";
import { confirm, writeImport } from "./write.ts";

/**
 * Imports the back-office spreadsheets in private-data/ into the portal.
 *
 *   npm run import                  dry run: reads the sheets, writes nothing to
 *                                   the database, and puts a review report in
 *                                   private-data/import/
 *   npm run import -- --write       the same, then writes to Supabase after you
 *                                   type "yes" and paste the secret key
 *
 * Who is imported (decided 2026-12-05): people working now or starting, and
 * people who left in the last two years. People who never started and older
 * leavers are left out, with everything linked to them.
 *
 * Options:
 *   --left-after=2024-01-01         use another cut-off for leavers
 *   --people=current                only people working now or starting
 *   --people=all                    everyone in the Employee list
 *   --today=2026-12-05              the day "working now" is measured from
 *
 * Corrections: private-data/import/matches.csv (columns source,name,employee_nr)
 * links a name to an Employee list Nr, or "skip" to leave it out. Copy rows from
 * review.csv into it.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const DATA = join(ROOT, "private-data");
const OUT = join(DATA, "import");
const FILES = Object.values(FILE_NAMES).map((f) => join(DATA, f));

function option(name: string): string | null {
  const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3) : null;
}

async function main(): Promise<void> {
  const envFile = join(ROOT, ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!process.env.PII_ENCRYPTION_KEY) throw new Error("PII_ENCRYPTION_KEY is missing from .env.local.");
  for (const f of FILES) if (!existsSync(f)) throw new Error(`Missing ${f}`);

  const today = option("today") ?? new Date().toISOString().slice(0, 10);
  const people = option("people");
  const everyone = people === "all";
  const twoYearsAgo = `${Number(today.slice(0, 4)) - 2}${today.slice(4)}`;
  const leftAfter = everyone ? null : (option("left-after") ?? twoYearsAgo);
  if (leftAfter && !/^\d{4}-\d{2}-\d{2}$/.test(leftAfter)) throw new Error("--left-after needs a date like 2024-01-01.");
  const scope: Scope = {
    people: people === "current" ? "current" : "all",
    leftAfter,
    skipNeverStarted: !everyone,
  };
  const write = process.argv.includes("--write");

  const started = Date.now();
  console.log("Reading the spreadsheets…");
  const { ctx, result } = buildImport(DATA, today, scope);
  const files = writeReport(ctx, OUT, scope, result);

  const issues = ctx.issues;
  const sum = (kind: string) => issues.filter((i) => i.kind === kind).reduce((n, i) => n + i.rows.length, 0);
  console.log(`Read in ${((Date.now() - started) / 1000).toFixed(1)} s. ${ctx.overrideCount} corrections from matches.csv applied.`);
  console.log(
    `People: ${ctx.people.length} (${[...result.employment].map(([k, v]) => `${v} ${k.toLowerCase()}`).join(", ")}); ${result.dropped} outside the scope.`,
  );
  console.log(
    `Rows to check: ${sum("unmatched")} without a match, ${sum("ambiguous")} with more than one, ${sum("guessed")} guessed, ${sum("skipped")} left out.`,
  );
  const flags = ctx.rows("driver_flags");
  console.log(`Review flags: ${flags.length} on ${new Set(flags.map((f) => f.driver_id)).size} drivers.`);
  console.log(`Report: ${files.report}`);
  console.log(`Review: ${files.review}`);

  if (!write) {
    console.log("Dry run: nothing was written. Add --write to import.");
    return;
  }
  if (!url) throw new Error("NEXT_PUBLIC_SUPABASE_URL is missing from .env.local.");
  console.log(`\nAbout to write to ${new URL(url).host}. Existing rows from an earlier import are updated; nothing is deleted.`);
  if (!(await confirm('Type "yes" to continue: '))) {
    console.log("Stopped. Nothing was written.");
    return;
  }
  await writeImport(ctx, url);
  console.log("Import finished.");
}

main().catch((e: unknown) => {
  console.error(`\nImport stopped: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
