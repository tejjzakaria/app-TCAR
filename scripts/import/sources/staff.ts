/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { date, digits, email, num, plate, stableId, text } from "../clean.ts";
import type { Import } from "../context.ts";
import { partnerFromText } from "../partners.ts";
import { table, type Workbook } from "../xlsx.ts";
import { addDocument, addExternalId, adpNumbers } from "./employees.ts";

/**
 * Sheets that say who works here now and who left: the current ADP payroll
 * template, the Offboards list and the roster (Medewerkerslijst).
 *
 * The template's amounts are not imported: for this period they are almost
 * all zero, and ADP holds the real payslips.
 */

export function readPayroll(ctx: Import, wb: Workbook): void {
  const SOURCE = "ADP template";
  const rows = table(wb, "ADP template", 2);
  let n = 0;
  for (const r of rows) {
    const name = text(r.get("Naam (volledig)"));
    const adp = adpNumbers(r.get("ADP Werknemernummer"))[0] ?? null;
    const mail = email(r.get("Email"));
    if (!name && !adp) continue;
    const p = ctx.match(SOURCE, r.row, { name, email: mail, adp });
    if (!p) continue;
    n++;
    ctx.learn(p, { adp, email: mail, timesheet: digits(r.get("Timesheetnr")) });
    if (adp) addExternalId(ctx, p, "ADP", adp);
    const out = date(r.get("Datum uit dienst"));
    if (out && out <= ctx.today) p.leftOn = !p.leftOn || out > p.leftOn ? out : p.leftOn;
    else p.onPayroll = true;
    const started = date(r.get("Stardatum"));
    if (started && (!p.startedOn || started < p.startedOn)) p.startedOn = started;

    // The template has the current contract number and its end date; it is newer than the Employee list.
    const no = Number(/(\d+)/.exec(text(r.get("Contract")) ?? "")?.[1] ?? 0);
    const end = date(r.get("Einde contract"));
    if (no > 0) {
      const id = stableId("contract", p.id, no);
      const existing = ctx.tables.get("driver_contracts")?.get(id);
      const vb = /vb/i.test(text(r.get("Type verloning")) ?? "") || /vb/i.test(text(r.get("Klantnummer")) ?? "");
      const startsOn = (existing?.starts_on as string | undefined) ?? started;
      if (startsOn) {
        ctx.add("driver_contracts", {
          id,
          driver_id: p.id,
          number: no,
          employer: vb ? "VB Administratie" : "Team Cargo",
          contract_type: "Fixed-term",
          hours_per_week: null,
          starts_on: startsOn,
          ends_on: end && end >= startsOn ? end : ((existing?.ends_on as string | null) ?? null),
          notes: null,
        });
      }
    }
  }
  ctx.count(SOURCE, rows.length, n);

  // VB Administratie runs its own payroll; its people are current too.
  const vb = table(wb, "VB Administratie", 1);
  let m = 0;
  for (const r of vb) {
    const name = text(r.get("Naam"));
    if (!name || !num(r.get("Persnr"))) continue;
    const p = ctx.match("VB Administratie", r.row, { name: name.replace(/^(\w+),\s*(.+)$/, "$2 $1") });
    if (!p) continue;
    m++;
    const end = date(r.get("Einddatum"));
    if (end && end <= ctx.today) p.leftOn = end;
    else p.onPayroll = true;
  }
  ctx.count("VB Administratie", vb.length, m);
}

export function readOffboards(ctx: Import, wb: Workbook): void {
  const SOURCE = "Offboards";
  const rows = table(wb, "Offboards", 1);
  let n = 0;
  for (const r of rows) {
    const name = text(r.get("Naam (volledig)"));
    const adp = adpNumbers(r.get("ADP Werknemernummer"))[0] ?? null;
    const left = date(r.get("offboard datum ADP"));
    if (!name) continue;
    // Leavers who are not in the Employee list are not imported: nothing else is known about them.
    const p = ctx.match(SOURCE, r.row, { name, adp, timesheet: digits(r.get("Timesheetnr")) });
    if (!p) continue;
    n++;
    ctx.learn(p, { adp, timesheet: digits(r.get("Timesheetnr")) });
    if (adp) addExternalId(ctx, p, "ADP", adp);
    const started = date(r.get("In dienst datum"));
    if (started && (!p.startedOn || started < p.startedOn)) p.startedOn = started;
    // An offboarding is only kept when they did not start again afterwards.
    if (left && (!p.leftOn || left > p.leftOn)) p.leftOn = left;
    const reason = text(r.get("Motivatie"));
    if (reason && !reason.includes("@")) p.leaveReason = reason.slice(0, 200);
  }
  ctx.count(SOURCE, rows.length, n);
}

/** The current roster, by partner and route. Most rows give only a first name, so it runs after the work sheets. */
export function readRoster(ctx: Import, wb: Workbook): void {
  const SOURCE = "Medewerkerslijst";
  const rows = table(wb, "Medewerkerslijst", 1);
  let n = 0;
  for (const r of rows) {
    // "Rade chauffeur", "Murat bakwagen": the role is not part of the name. "Voornaam" is a header line.
    const name =
      text(r.get("Namen"))
        ?.replace(/\s+(chauffeur|bakwagen|extra|reserve|invaller)\b.*$/i, "")
        .trim() || null;
    const partner = partnerFromText(text(r.get("Klant")));
    if (!name || /^(voornaam|naam|namen)$/i.test(name)) continue;
    const p = ctx.match(SOURCE, r.row, { name, partner, firstNameOnly: true });
    if (!p) continue;
    n++;
    p.onRoster = true;
    if (partner) {
      p.partners.add(partner);
      const route = text(r.get("Route"));
      if (route) p.routes.set(partner, route.toUpperCase());
    }
    const reg = plate(r.get("Kenteken"));
    if (reg) p.details.roster_plate = reg;

    const vog = r.get("VOG");
    const vogText = text(vog);
    if (vogText && /aangevraagd/i.test(vogText)) addDocument(ctx, p, "VOG certificate", { uploaded: false, requested_on: date(vogText) });
    else if (date(vog)) addDocument(ctx, p, "VOG certificate", { issued_on: date(vog) });
    const niwo = r.get("NIWO nr");
    if (typeof niwo === "number" && niwo > 1000) addDocument(ctx, p, "NIWO certificate", { reference: String(Math.round(niwo)) });
    else if (date(niwo)) addDocument(ctx, p, "NIWO certificate", { issued_on: date(niwo) });
    const kiwa = date(r.get("KIWA in bezit (J/N)"));
    if (kiwa) addDocument(ctx, p, "KIWA statement", { issued_on: kiwa });
  }
  ctx.count(SOURCE, rows.length, n);
}
