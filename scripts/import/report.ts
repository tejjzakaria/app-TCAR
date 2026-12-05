/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { csvCell, type Import } from "./context.ts";
import type { Employment, Scope } from "./finalize.ts";
import { DEPOTS } from "./partners.ts";
import { WRITE_ORDER } from "./finalize.ts";

/**
 * Writes the review files to private-data/import/ (never committed, never
 * served):
 *   report.md   what would be imported, per sheet and per table
 *   review.csv  rows that need a person: unmatched, ambiguous and guessed
 * To fix a row, copy it into matches.csv with the right Employee list Nr in
 * the employee_nr column (or "skip"), and run the dry run again.
 */

const KIND_LABEL = { unmatched: "No match", ambiguous: "More than one match", guessed: "Guessed, please check", skipped: "Left out" };

export function writeReport(
  ctx: Import,
  dir: string,
  scope: Scope,
  result: { employment: Map<Employment, number>; dropped: number },
): { report: string; review: string } {
  mkdirSync(dir, { recursive: true });
  const issues = ctx.issues;
  const lines: string[] = [];
  const add = (s = "") => lines.push(s);

  add("<!-- Developer: Zakaria Tejjani | zakaria.tejjani@gmail.com | +31682057991 -->");
  add();
  add(`# Import dry run, ${ctx.today}`);
  add();
  add("Nothing has been written to the database. This file holds personal data: keep it in private-data/ and delete it when done.");
  add();
  add("## People");
  add();
  add(`${ctx.people.length} people in the Employee list.`);
  add();
  add("| Employment (worked out from the sheets) | People |");
  add("|---|---:|");
  for (const e of ["Active", "Onboarding", "Offboarded", "Never started"] as Employment[])
    add(`| ${e} | ${result.employment.get(e) ?? 0} |`);
  add();
  add("- **Active**: on the current ADP or VB payroll, on the roster, or worked in the last 45 days.");
  add("- **Offboarded**: has a leave date, or worked before but not in the last 45 days.");
  add("- **Onboarding**: marked onboarding, or added in the last 4 months without work yet.");
  add("- **Never started**: marked never started, or no work, start date or leave date at all.");
  add();
  const scopeText =
    scope.people === "current"
      ? "only people working now or starting"
      : scope.leftAfter
        ? `people working now or starting, and people who left on or after ${scope.leftAfter}`
        : "everyone in the Employee list";
  add(
    `Scope of this run: ${scopeText}${scope.skipNeverStarted ? ", without people who never started" : ""}. ${result.dropped} people left out.`,
  );
  add();
  add("## What would be imported");
  add();
  add("| Table | Rows |");
  add("|---|---:|");
  for (const { table } of WRITE_ORDER) add(`| ${table} | ${ctx.rows(table).length} |`);
  add();
  add("## Per sheet");
  add();
  add("| Sheet | Rows read | Imported | No match | More than one | Guessed | Left out |");
  add("|---|---:|---:|---:|---:|---:|---:|");
  const sources = new Set([...ctx.counts.keys(), ...issues.map((i) => i.source)]);
  for (const s of sources) {
    const c = ctx.counts.get(s);
    const k = (kind: string) => issues.filter((i) => i.source === s && i.kind === kind).reduce((n, i) => n + i.rows.length, 0);
    add(`| ${s} | ${c?.read ?? ""} | ${c?.imported ?? ""} | ${k("unmatched")} | ${k("ambiguous")} | ${k("guessed")} | ${k("skipped")} |`);
  }
  add();
  add(
    "Rows counted under *No match* and *More than one* are imported without a driver where the table allows it (partner work, fuel cards), and left out otherwise (shifts, charges, documents). Every name is listed in review.csv.",
  );
  add();
  const flags = ctx.rows("driver_flags");
  add("## Review flags");
  add();
  add(
    `${flags.length} flags on ${new Set(flags.map((f) => f.driver_id)).size} drivers: things the import was not sure about. They show on the Drivers page until someone marks them as checked.`,
  );
  add();
  add("| Kind | Flags | Drivers |");
  add("|---|---:|---:|");
  for (const kind of ["Guessed match", "Worked out", "Approximate date", "Merged", "Left out"]) {
    const of = flags.filter((f) => f.kind === kind);
    add(`| ${kind} | ${of.length} | ${new Set(of.map((f) => f.driver_id)).size} |`);
  }
  add();
  add("## Depots the import creates when missing");
  add();
  add("| Id | Partner | City | District |");
  add("|---|---|---|---|");
  for (const d of DEPOTS) add(`| ${d.id} | ${d.partner_id} | ${d.city} | ${d.district} |`);
  add();
  add("DPD's depot city is not in the sheets: rename it on the Partners page after the import, or tell me the city first.");
  add();
  if (ctx.notes.length) {
    add("## Notes");
    add();
    for (const n of ctx.notes) add(`- ${n}`);
    add();
  }
  add("## Never imported");
  add();
  add(
    "- Passwords, PINs and login sheets (Login info, SP8 accounts, fuel-card PINs, route-sheet passwords): the reader refuses those columns.",
  );
  add("- Addresses, postcodes and tracking numbers from FedEx stop scans: only counts per route and day.");
  add("- Gender, marital status, place of birth, free-text remarks, recruitment bonus and Amazon consent flags.");
  add("- Payroll amounts from the ADP template (period 10 is almost empty; ADP holds the payslips).");
  add("- Calculation, pivot and form sheets (Kruistabel, Pivot, Merge, Dispute, KIWA forms, Constanten, Omzet).");
  add();

  const report = join(dir, "report.md");
  writeFileSync(report, lines.join("\n"));

  const csv = ["source,name,employee_nr,problem,rows,count,detail"];
  const order = { unmatched: 0, ambiguous: 1, guessed: 2, skipped: 3 };
  const sorted = [...issues].sort(
    (a, b) => order[a.kind] - order[b.kind] || a.source.localeCompare(b.source) || b.rows.length - a.rows.length,
  );
  for (const i of sorted) {
    const guessedNr = i.kind === "guessed" ? (/\(Nr (\d+)\)/.exec(i.detail)?.[1] ?? "") : "";
    const rows = i.rows.slice(0, 12).join(" ") + (i.rows.length > 12 ? " …" : "");
    csv.push([i.source, i.name, guessedNr, KIND_LABEL[i.kind], rows, i.rows.length, i.detail].map(csvCell).join(","));
  }
  const review = join(dir, "review.csv");
  writeFileSync(review, csv.join("\n"));
  return { report, review };
}
