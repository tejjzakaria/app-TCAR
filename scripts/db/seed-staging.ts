/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encryptPii } from "../../lib/crypto/pii-core.ts";
import { option, PRODUCTION, query, ROOT, STAGING } from "./cli.ts";
import { build, ORDER, TEAM_EMAILS } from "./seed/build.ts";
import { amsterdamToday, quote, Rng, toRequests } from "./seed/lib.ts";

/**
 * Fills the STAGING database with made-up, interlinked demo data: drivers,
 * placements, documents, vans, two years of shifts and partner work, partner
 * statements, invoices, bank payments, deductions, leave, payroll, planning
 * for this week and next, applications and a readable audit log.
 *
 *   npm run db:seed-staging                  dry run: builds the data, prints the counts
 *   npm run db:seed-staging -- --apply       writes it (only into an empty staging database)
 *   npm run db:seed-staging -- --apply --reset
 *                                            first empties the operational tables, then writes
 *
 * Only ever touches the staging project (qspyaliwswkbxjhjpkry). It never runs
 * against production, whatever the arguments. Partners, pay codes, company
 * details, the team list and sign-in accounts are kept; --reset empties every
 * table it fills.
 *
 * Dates are relative to today, so running it again later (with --reset) gives
 * fresh data. BSN, IBAN and ID numbers are encrypted with the staging
 * PII_ENCRYPTION_KEY from .env.local, so the staging app can show them. They
 * are test values: BSNs in the 9999… test range, IBANs with the non-existent
 * bank code TEST, phone numbers in the unissued +31 6 00 range.
 *
 * Needs `npx supabase login` once.
 */

const MAX_REQUEST = 800_000;

function main(): void {
  const project = option("project") ?? STAGING;
  if (project === PRODUCTION || project !== STAGING) throw new Error(`Seeding only runs against staging (${STAGING}). Refused: ${project}.`);

  const envFile = join(ROOT, ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  if (!(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").includes(STAGING)) {
    throw new Error(".env.local does not point at the staging project, so its PII_ENCRYPTION_KEY may not be staging's. Stopped.");
  }
  if (!process.env.PII_ENCRYPTION_KEY) throw new Error("PII_ENCRYPTION_KEY is missing from .env.local.");

  const apply = process.argv.includes("--apply");
  const reset = process.argv.includes("--reset");
  const seed = Number(option("seed") ?? 20261206);
  const today = amsterdamToday();

  console.log(`Building demo data for ${today} (seed ${seed})…`);
  const { tables, summary, updates, lowestBalance } = build(today, new Rng(seed), encryptPii);
  const requests = toRequests(tables, ORDER, MAX_REQUEST);
  const total = Object.values(summary).reduce((a, b) => a + b, 0);
  for (const table of ORDER) if (summary[table]) console.log(`  ${table.padEnd(26)} ${String(summary[table]).padStart(7)}`);
  console.log(`  ${"total".padEnd(26)} ${String(total).padStart(7)} rows in ${requests.length} requests. Lowest bank balance: € ${lowestBalance.toFixed(2)}.`);

  const dir = mkdtempSync(join(tmpdir(), "seed-staging-"));
  requests.forEach((sql, i) => writeFileSync(join(dir, `${String(i + 1).padStart(3, "0")}.sql`), sql));
  writeFileSync(join(dir, "updates.sql"), updates);
  console.log(`SQL written to ${dir}`);

  const [{ drivers }] = query(STAGING, ["--read-only", "select count(*)::int as drivers from public.drivers"]);
  if (Number(drivers) > 0 && !reset) {
    console.log(`Staging already has ${drivers} drivers. Add --reset to empty the demo tables first.`);
    if (apply) process.exit(1);
  }
  if (!apply) {
    console.log("Dry run: nothing written. Add --apply to write it to staging.");
    return;
  }

  if (reset) {
    process.stdout.write("Emptying the demo tables … ");
    const list = ORDER.filter((t) => t !== "audit_log").map((t) => `public.${t}`).join(", ");
    query(STAGING, [
      "--yes",
      `truncate table ${list} cascade;\ndelete from public.audit_log where actor_id is null and actor_email in (${TEAM_EMAILS.map(quote).join(", ")});`,
    ]);
    console.log("done.");
  }
  const started = Date.now();
  requests.forEach((sql, i) => {
    const path = join(dir, `${String(i + 1).padStart(3, "0")}.sql`);
    process.stdout.write(`Request ${i + 1}/${requests.length} (${Math.round(sql.length / 1024)} KB) … `);
    try {
      query(STAGING, ["--yes", "--file", path]);
    } catch (err) {
      console.log("failed.");
      throw new Error(`${path}: ${(err as Error).message}\nStopped. Run again with --reset to start over.`);
    }
    console.log("done.");
  });
  query(STAGING, ["--yes", "--file", join(dir, "updates.sql")]);
  console.log(`Seeded ${total} rows into staging in ${Math.round((Date.now() - started) / 1000)} s.`);
}

try {
  main();
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
