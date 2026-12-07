/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { encryptPii } from "../../lib/crypto/pii-core.ts";
import { buildPlan, type CardFixes, type Corrections, type Plan, type Snapshot } from "./sources/betalingen.ts";
import { askSecret, confirm } from "./write.ts";
import { Workbook } from "./xlsx.ts";

/**
 * Imports the self-employed (ZZP) drivers from the Betalingen workbook in
 * private-data/: their companies, rates, 2026 months, van costs, fuel cards
 * and 2026 fill-ups (see sources/betalingen.ts).
 *
 *   npm run import:zzp -- --project=<ref>            dry run: reads the workbook
 *                                                    and the database (read-only),
 *                                                    writes nothing, and puts a
 *                                                    report in private-data/import/
 *   npm run import:zzp -- --project=<ref> --write    then writes to that project
 *                                                    after you type "yes" and
 *                                                    paste its secret key
 *
 * Production needs --production as well. The encryption key comes from the
 * env file whose Supabase URL is that project (.env.local, .env.staging.local
 * or .env.prod.local), so an IBAN is always encrypted with its own project's key.
 *
 * Corrections: private-data/import/zzp-matches.csv (columns sheet_id,name,driver)
 * links a sheet driver number to a portal driver id, or "new", or "skip".
 */

const ROOT = resolve(import.meta.dirname, "../..");
const DATA = join(ROOT, "private-data");
const OUT = join(DATA, "import");
const WORKBOOK = "Team Cargo Betalingen 8-2026.xlsm";
const PRODUCTION = "yvfuiebivlmnlaupfgyj";
const CHUNK = 500;

function option(name: string): string | null {
  const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3) : null;
}

/** Loads the env file that belongs to the project, so its own encryption key is used. */
function loadEnvFor(ref: string): string {
  for (const f of [".env.local", ".env.staging.local", ".env.prod.local"]) {
    const path = join(ROOT, f);
    if (!existsSync(path)) continue;
    const url = /^NEXT_PUBLIC_SUPABASE_URL=(.*)$/m
      .exec(readFileSync(path, "utf8"))?.[1]
      ?.trim()
      .replace(/^["']|["']$/g, "");
    if (url?.includes(ref)) {
      process.loadEnvFile(path);
      return url;
    }
  }
  throw new Error(`No env file has the Supabase URL of project ${ref}.`);
}

/**
 * A read-only query through the Supabase CLI (signed in as the project owner).
 * The CLI prints either the rows as a plain JSON array or, when it runs under an
 * agent, an object with the rows under "rows". Both are read.
 */
function query<T>(ref: string, sql: string): T[] {
  const out = execFileSync(
    "npx",
    ["-y", "supabase@3.5.0", "db", "query", `--remote=${ref}`, "--read-only", "--output-format", "json", sql],
    {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const starts = [out.indexOf("["), out.indexOf("{")].filter((i) => i >= 0);
  try {
    const parsed: unknown = JSON.parse(out.slice(Math.min(...starts)));
    if (Array.isArray(parsed)) return parsed as T[];
    const rows = (parsed as { rows?: unknown }).rows;
    if (Array.isArray(rows)) return rows as T[];
    throw new Error("no rows in the output");
  } catch (e) {
    throw new Error(`Could not read the CLI output for: ${sql.slice(0, 80)}…\n${out.slice(0, 300)}`, { cause: e });
  }
}

function snapshot(ref: string): Snapshot {
  // A project without the ZZP migration yet (production before it is applied) can still be matched against.
  const [has] = query<{ migrated: boolean }>(
    ref,
    "select to_regclass('public.agencies') is not null and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'drivers' and column_name = 'engagement') migrated",
  );
  if (!has.migrated)
    console.log(`Project ${ref} does not have the ZZP tables yet: matching against its drivers, vans and fuel cards only.`);
  return {
    drivers: query(
      ref,
      `select d.id, d.full_name, d.first_name, d.last_name, ${has.migrated ? "d.engagement" : "'Employee' engagement"},
         (select json_agg(json_build_object('s', e.system, 'v', e.external_id)) from public.driver_external_ids e where e.driver_id = d.id) ext,
         (p.driver_id is not null) has_private, p.iban_last4
       from public.drivers d left join public.driver_private p on p.driver_id = d.id`,
    ),
    vehicles: query(
      ref,
      has.migrated
        ? "select id, plate, rent_per_month, insurance_per_month, driver_rent_per_month from public.vehicles"
        : "select id, plate, rent_per_month, null insurance_per_month, null driver_rent_per_month from public.vehicles",
    ),
    fuel_cards: query(ref, `select id, card_last4, ${has.migrated ? "label" : "null label"}, driver_id from public.fuel_cards`),
    partners: query(ref, "select id, name from public.partners"),
    agencies: has.migrated ? query(ref, "select id, name from public.agencies") : [],
  };
}

function readCorrections(): Corrections {
  const path = join(OUT, "zzp-matches.csv");
  const out: Corrections = new Map();
  if (!existsSync(path)) return out;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/).slice(1)) {
    const [sheetId, , driver] = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    if (sheetId && driver) out.set(sheetId, driver);
  }
  return out;
}

/** private-data/import/zzp-cards.csv (columns card,holder,driver): a card label or last 4 digits → a driver id, or "none". */
function readCardFixes(): CardFixes {
  const path = join(OUT, "zzp-cards.csv");
  const out: CardFixes = new Map();
  if (!existsSync(path)) return out;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/).slice(1)) {
    const [card, , driver] = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    if (card && driver)
      out.set(
        /^\d{4}$/.test(card)
          ? card
          : card
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, " ")
              .trim(),
        driver,
      );
  }
  return out;
}

const csv = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const eur = (v: number) => `€ ${v.toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function writeReport(plan: Plan, ref: string): string[] {
  mkdirSync(OUT, { recursive: true });
  const md: string[] = [];
  const count = (t: string) => plan.upserts.find((u) => u.table === t)?.rows.length ?? 0;
  const byKind = (k: string) => plan.issues.filter((i) => i.kind === k);
  md.push("<!-- Developer: Zakaria Tejjani | zakaria.tejjani@gmail.com | +31682057991 -->", "");
  md.push(`# ZZP import dry run, ${new Date().toISOString().slice(0, 10)}`, "");
  md.push(
    `Matched against project \`${ref}\`${ref === PRODUCTION ? " (production)" : ""}. Nothing has been written. This file holds personal data: keep it in private-data/ and delete it when done.`,
    "",
  );

  md.push("## What would be written", "", "| Table | New or updated rows |", "|---|---:|");
  for (const u of plan.upserts) md.push(`| ${u.table} | ${u.rows.length} |`);
  const upd = new Map<string, number>();
  for (const u of plan.updates) upd.set(u.table, (upd.get(u.table) ?? 0) + 1);
  for (const [t, n] of upd) md.push(`| ${t} (changes to existing rows) | ${n} |`);
  md.push("");
  for (const n of plan.notes) md.push(`- ${n}`);
  md.push("");

  md.push("## Drivers (Personeel)", "");
  const how = new Map<string, number>();
  for (const d of plan.drivers) how.set(d.how, (how.get(d.how) ?? 0) + 1);
  const label: Record<string, string> = {
    id: "linked by driver number",
    name: "linked by exact name",
    guessed: "linked by a close name (check)",
    correction: "linked by zzp-matches.csv",
    new: "new driver",
    "left out": "left out (inactive, no 2026 work, or skip)",
    ambiguous: "more than one possible driver (not imported)",
  };
  md.push("| Outcome | Drivers |", "|---|---:|");
  for (const [k, n] of how) md.push(`| ${label[k] ?? k} | ${n} |`);
  md.push(
    "",
    `${count("driver_business")} contractor companies, ${count("driver_rates")} rate rows, ${count("driver_external_ids")} driver numbers.`,
    "",
  );
  md.push("| Driver | Nr | Active | 2026 months | 2026 pay | Outcome |", "|---|---|---|---:|---:|---|");
  for (const d of plan.drivers.filter((x) => x.how !== "left out").sort((a, b) => a.name.localeCompare(b.name)))
    md.push(`| ${d.name} | ${d.sheetId} | ${d.active ? "yes" : "no"} | ${d.months} | ${eur(d.pay2026)} | ${label[d.how] ?? d.how} |`);
  md.push("");

  md.push("## 2026 months (Administratie)", "");
  md.push(
    'Pay is worked out again from the counts × rates. The sheet\'s "Totale kosten" has "Overige kosten" already taken off, so that is compared with pay minus other costs.',
    "",
    "| Month | Registrations | Pay (worked out) | Other costs | Pay − other costs | Totale kosten (sheet) | Revenue | Rows that differ | Margin (worked out) | Winst/Verlies (sheet) | Margins that differ |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
  );
  for (const m of plan.months)
    md.push(
      `| ${m.month.slice(0, 7)} | ${m.rows} | ${eur(m.pay)} | ${eur(m.otherCosts)} | ${eur(m.pay - m.otherCosts)} | ${eur(m.sheetPay)} | ${eur(m.revenue)} | ${m.mismatches} | ${eur(m.margin)} | ${eur(m.sheetMargin)} | ${m.marginMismatches} |`,
    );
  md.push("");

  md.push("## Vans", "");
  const vans = plan.updates.filter((u) => u.table === "vehicles");
  md.push(`${vans.length} vans get costs:`, "");
  for (const u of vans) md.push(`- ${u.what}`);
  md.push("");

  md.push(
    "## Fuel",
    "",
    `${count("fuel_cards")} new fuel cards; ${plan.updates.filter((u) => u.table === "fuel_cards").length} existing cards updated.`,
    "",
  );
  md.push("| Month | Fill-ups | Excl. VAT | Of which linked to a driver |", "|---|---:|---:|---:|");
  for (const f of plan.fuelByMonth)
    md.push(
      `| ${f.month} | ${f.count} | ${eur(f.total)} | ${eur(f.withDriver)} (${f.total ? Math.round((100 * f.withDriver) / f.total) : 0}%) |`,
    );
  md.push("");

  md.push(
    "Fuel cards and who they are charged to. Holders are nicknames in the sheet; a link by name is a guess. Fix a card in zzp-cards.csv (card,holder,driver: a driver id or none) and run again.",
    "",
    "| Card | Last 4 | Holder in sheet | Linked to | How | 2026 fuel |",
    "|---|---|---|---|---|---:|",
  );
  for (const c of plan.cards.slice().sort((a, b) => b.spend - a.spend))
    md.push(
      `| ${c.label ?? ""} | ${c.last4} | ${c.holder ?? ""} | ${c.driver ?? "—"} | ${c.how === "none" ? "not linked" : c.how === "correction" ? "zzp-cards.csv" : "by name (check)"} | ${eur(c.spend)} |`,
    );
  md.push("", "The sheet has no fill-ups for March, June, July and August 2026.", "");

  md.push("## Changes to existing rows", "");
  for (const u of plan.updates.filter((x) => x.table !== "vehicles")) md.push(`- ${u.table}: ${u.what}`);
  md.push("");

  md.push("## To check", "");
  const kinds: [string, string][] = [
    ["ambiguous", "More than one possible driver"],
    ["unmatched", "Not found"],
    ["guessed", "Guessed"],
    ["differs", "Sheet and portal differ (portal kept)"],
    ["skipped", "Left out"],
    ["check", "Worth a look"],
  ];
  for (const [k, title] of kinds) {
    const list = byKind(k);
    if (!list.length) continue;
    md.push(`### ${title} (${list.length})`, "");
    for (const i of list)
      md.push(`- ${i.sheet}${i.row ? ` row ${i.row}` : ""}, ${i.name}: ${i.detail}${i.suggestions ? ` Candidates: ${i.suggestions}` : ""}`);
    md.push("");
  }

  const reportPath = join(OUT, "zzp-report.md");
  writeFileSync(reportPath, md.join("\n"));
  const review = [
    "kind,sheet,row,name,detail,candidates",
    ...plan.issues.map((i) => [i.kind, i.sheet, i.row ?? "", i.name, i.detail, i.suggestions ?? ""].map(csv).join(",")),
  ];
  const reviewPath = join(OUT, "zzp-review.csv");
  writeFileSync(reviewPath, review.join("\n"));
  return [reportPath, reviewPath];
}

async function write(plan: Plan, url: string): Promise<void> {
  const key = await askSecret("Supabase secret key (sb_secret_…, not shown): ");
  if (!key) throw new Error("No key given.");
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const probe = await db.from("driver_business").select("driver_id").limit(1);
  if (probe.error) throw new Error(`That key cannot write the database: ${probe.error.message}`);
  for (const { table, onConflict, rows } of plan.upserts) {
    if (!rows.length) continue;
    process.stdout.write(`  ${table.padEnd(22)} ${String(rows.length).padStart(6)} rows `);
    for (let i = 0; i < rows.length; i += CHUNK) {
      const { error } = await db.from(table).upsert(rows.slice(i, i + CHUNK), { onConflict });
      if (error)
        throw new Error(
          `${table}, rows ${i + 1}–${Math.min(i + CHUNK, rows.length)}: ${error.message}. Run again after fixing: it updates rather than duplicates.`,
        );
      process.stdout.write(".");
    }
    process.stdout.write(" done\n");
  }
  process.stdout.write(`  changes to existing rows ${String(plan.updates.length).padStart(4)} `);
  for (const u of plan.updates) {
    const { error } = await db.from(u.table).update(u.set).eq(u.key, u.id);
    if (error) throw new Error(`${u.table} ${u.id}: ${error.message}`);
  }
  process.stdout.write("done\n");
}

async function main(): Promise<void> {
  const ref = option("project");
  if (!ref || !/^[a-z]{20}$/.test(ref))
    throw new Error("Give the project: --project=<ref> (staging qspyaliwswkbxjhjpkry, production yvfuiebivlmnlaupfgyj).");
  const writing = process.argv.includes("--write");
  if (writing && ref === PRODUCTION && !process.argv.includes("--production"))
    throw new Error("Writing to production needs --production as well.");
  const url = loadEnvFor(ref);
  if (!process.env.PII_ENCRYPTION_KEY) throw new Error("PII_ENCRYPTION_KEY is missing from that project's env file.");
  const file = join(DATA, WORKBOOK);
  if (!existsSync(file)) throw new Error(`Missing ${file}`);

  console.log("Reading the workbook and the database (read-only)…");
  const wb = new Workbook(file);
  const plan = buildPlan(wb, snapshot(ref), readCorrections(), encryptPii, readCardFixes());
  const files = writeReport(plan, ref);
  const total = plan.upserts.reduce((n, u) => n + u.rows.length, 0);
  const kinds = new Map<string, number>();
  for (const i of plan.issues) kinds.set(i.kind, (kinds.get(i.kind) ?? 0) + 1);
  console.log(`${total} rows to write, ${plan.updates.length} changes to existing rows.`);
  console.log(`To check: ${[...kinds].map(([k, n]) => `${n} ${k}`).join(", ") || "nothing"}.`);
  console.log(`Report: ${files.join(", ")}`);
  if (!writing) {
    console.log("Dry run: nothing written. Add --write to write.");
    return;
  }
  if (!(await confirm(`Write this to ${ref}${ref === PRODUCTION ? " (PRODUCTION)" : ""}? Type yes: `))) {
    console.log("Nothing written.");
    return;
  }
  await write(plan, url);
  console.log("Done.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
