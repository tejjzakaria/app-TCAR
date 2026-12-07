/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { plate, stableId, text } from "./clean.ts";
import { eur, loadEnvFor, option, OUT, PRODUCTION, query, readCardFixes } from "./project.ts";
import { cardKey, nameMatcher } from "./sources/betalingen.ts";
import { askSecret, confirm } from "./write.ts";
import { ExcelDate, Workbook, type Cell } from "./xlsx.ts";

/**
 * Imports fill-ups from the fuel card provider's export (the "ExcelExport.xls"
 * download, which is an HTML table) and charges each one to a driver.
 *
 *   npm run import:fuel -- --project=<ref> --file=<export.xls> [--cards=<referenties.xlsx>]
 *   npm run import:fuel -- --project=<ref> --cards=<referenties.xlsx>      the cards only
 *        dry run: reads the files and the database (read-only), writes nothing,
 *        and puts a report in private-data/import/fuel-report.md
 *   … --write                then writes to that project after you type "yes"
 *                            and paste its secret key (production needs --production)
 *
 * Who pays a fill-up: the driver named in its Chauffeur column when that is a
 * name, else whoever holds the card. With --cards, the holders come from that
 * workbook's "referenties" sheet (Kaart, Kenteken, Chauffeur) and the cards in
 * the app are set to them; without it, a card's holder is its driver in the app.
 * The sheet's Kenteken column (the name on the card, "TANKCARD 12") and any
 * remark next to it go in the card's note, which the Fleet page shows.
 * Corrections go in private-data/import/zzp-cards.csv (card,holder,driver: a
 * driver id, a driver's full name as in the app, or "none"), as for import:zzp.
 * Running it again updates the same fill-ups instead of adding copies.
 */

type Snapshot = {
  drivers: { id: string; full_name: string; engagement: string }[];
  cards: { id: string; card_last4: string; label: string | null; driver_id: string | null; notes: string | null }[];
  vehicles: { id: string; plate: string }[];
  existing: { id: string; card_id: string | null; occurred_on: string; occurred_at: string | null; amount_excl: number | string }[];
};
type Fill = {
  id: string;
  card_id: string | null;
  driver_id: string | null;
  vehicle_id: string | null;
  occurred_on: string;
  occurred_at: string | null;
  station: string | null;
  product: string | null;
  volume: number | null;
  amount_excl: number;
  amount_incl: number | null;
  invoice_ref: string | null;
  receipt: string | null;
  odometer: number | null;
  source_ref: string;
};
type CardChange = { id: string; label: string; last4: string; holder: string; from: string | null; to: string | null; how: string };
/** A card's label and note as the referenties sheet has them. */
type CardDetails = { id: string; last4: string; set: { label?: string; notes?: string }; notesBefore: string | null };

const CHUNK = 500;
const round2 = (v: number) => Math.round(v * 100) / 100;

const cellText = (c: Cell) => (c === null ? "" : c instanceof ExcelDate ? (c.date ?? "") : String(c));

/** The rows of the export's HTML table, header first, as plain text. */
function readExport(path: string): string[][] {
  const raw = readFileSync(path, "utf8");
  if (raw.startsWith("PK")) {
    const wb = new Workbook(path);
    return wb.rows(wb.sheetNames[0]).map((r) => r.map(cellText));
  }
  const decode = (s: string) =>
    s
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
      .trim();
  const rows: string[][] = [];
  for (const tr of raw.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi))
    rows.push([...tr[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) => decode(m[1])));
  if (!rows.length) throw new Error(`${basename(path)} has no table rows: is it the fuel card export?`);
  return rows;
}

/** "282,94" or "1.282,94" → 282.94. */
function amount(s: string | undefined): number | null {
  const v = (s ?? "").trim();
  if (!v) return null;
  const n = Number(v.includes(",") ? v.replace(/\./g, "").replace(",", ".") : v);
  return Number.isFinite(n) ? n : null;
}

/** "30-11-2026" (or 2026-11-30) → 2026-11-30. */
function day(s: string | undefined): string | null {
  const v = (s ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(v);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

/** The provider writes the card's label in Kenteken/Chauffeur ("Tankpas 45", "TANKCRD 20", "12"); a person's name is anything else. */
const isName = (s: string | null): s is string => !!s && /[a-z]/i.test(s) && !/tank|crd|kaart|card|pas\b|^\W*\d+\W*$/i.test(s);

function snapshot(ref: string, from: string | null, to: string | null): Snapshot {
  return {
    drivers: query(ref, "select id, full_name, engagement from public.drivers"),
    cards: query(ref, "select id, card_last4, label, driver_id, notes from public.fuel_cards"),
    vehicles: query(ref, "select id, plate from public.vehicles"),
    existing:
      from && to
        ? query(
            ref,
            `select id, card_id, occurred_on, occurred_at, amount_excl from public.fuel_transactions where occurred_on between '${from}' and '${to}'`,
          )
        : [],
  };
}

function plan(rows: string[][] | null, db: Snapshot, holders: string[][] | null) {
  const header = (rows?.[0] ?? []).map((h) => h.toLowerCase());
  const col = (name: string, required = true) => {
    const i = header.indexOf(name.toLowerCase());
    if (i < 0 && required && rows) throw new Error(`The export has no "${name}" column. Columns: ${rows[0].join(", ")}`);
    return i;
  };
  const C = {
    date: col("Datum"),
    time: col("Tijd"),
    card: col("Kaart"),
    plate: col("Kenteken", false),
    driver: col("Chauffeur", false),
    receipt: col("Receipt", false),
    km: col("KM st.", false),
    station: col("Stationsnaam", false),
    product: col("Productnaam", false),
    volume: col("Volume", false),
    excl: col("Nettobedrag (excl btw)"),
    incl: col("Nettobedrag (incl btw)", false),
    invoice: col("Factuurnr", false),
    wagon: col("Wagen", false),
  };
  const cell = (r: string[], i: number) => (i >= 0 ? text(r[i] ?? "") : null);

  const nameOf = new Map(db.drivers.map((d) => [d.id, d.full_name]));
  /** A driver's full name, for zzp-cards.csv: only names that one driver has. */
  const idOfName = new Map<string, string | null>();
  for (const d of db.drivers) {
    const k = d.full_name.trim().toLowerCase();
    idOfName.set(k, idOfName.has(k) ? null : d.id);
  }
  const personFor = nameMatcher(db.drivers, new Set(db.drivers.filter((d) => d.engagement === "Contractor").map((d) => d.id)));
  const cardByLast4 = new Map(db.cards.map((c) => [c.card_last4, c]));
  const holderOf = new Map(db.cards.map((c) => [c.id, c.driver_id]));
  const vehicleByPlate = new Map(db.vehicles.map((v) => [plate(v.plate), v.id]));
  const fixes = readCardFixes();
  const notes: string[] = [];

  // ── Holders from the referenties sheet ─────────────────────────────────
  const changes: CardChange[] = [];
  const details: CardDetails[] = [];
  const holderText = new Map<string, string>();
  const unknownCards: string[] = [];
  if (holders)
    for (const r of holders.slice(1)) {
      const digits = (r[0] ?? "").replace(/\D/g, "");
      if (digits.length < 8) continue;
      const last4 = digits.slice(-4);
      const card = cardByLast4.get(last4);
      const label = text(r[1] ?? "") ?? "";
      const holder = text(r[2] ?? "") ?? "";
      if (!card) {
        unknownCards.push(`${label || "?"} …${last4}`);
        continue;
      }
      holderText.set(card.id, holder);
      // The name on the card and any remark next to it go in the card's note, after a note it has already.
      const sheetNote = [
        label,
        ...r
          .slice(3)
          .map((x) => text(x ?? ""))
          .filter((x): x is string => !!x),
      ].join(" · ");
      const before = card.notes?.trim() ?? "";
      const after = !before || sheetNote.includes(before) ? sheetNote : before.includes(sheetNote) ? before : `${before} · ${sheetNote}`;
      const set: CardDetails["set"] = {};
      if (label && card.label !== label) set.label = label;
      if (after && after !== before) set.notes = after;
      if (set.label || set.notes) details.push({ id: card.id, last4, set, notesBefore: card.notes });
      const fix = (label && fixes.get(cardKey(label))) ?? fixes.get(last4);
      const known = fix && fix !== "none" ? (nameOf.has(fix) ? fix : (idOfName.get(fix.toLowerCase()) ?? null)) : null;
      if (fix && fix !== "none" && !known)
        notes.push(
          `zzp-cards.csv: "${fix}" (card ${label}) is not a driver id or a driver's full name; linked by the sheet's holder instead.`,
        );
      const to = fix === "none" ? null : (known ?? personFor(holder));
      const how = fix === "none" ? "zzp-cards.csv: none" : known ? "zzp-cards.csv" : to ? "by name (check)" : "not linked";
      holderOf.set(card.id, to);
      if (card.driver_id !== to) changes.push({ id: card.id, label: card.label ?? label, last4, holder, from: card.driver_id, to, how });
    }
  if (unknownCards.length) notes.push(`Cards in the referenties sheet that are not in the app (left out): ${unknownCards.join(", ")}.`);

  // ── Fill-ups ───────────────────────────────────────────────────────────
  const fills: Fill[] = [];
  const seen = new Map<string, number>();
  const already = new Set(
    db.existing.map((e) => `${e.card_id}|${e.occurred_on}|${(e.occurred_at ?? "").slice(0, 5)}|${Number(e.amount_excl).toFixed(2)}`),
  );
  const existingIds = new Set(db.existing.map((e) => e.id));
  let duplicates = 0;
  let updated = 0;
  const noCard = new Set<string>();
  for (const r of rows?.slice(1) ?? []) {
    const on = day(r[C.date]);
    const excl = amount(r[C.excl]);
    if (!on || excl === null) continue;
    const digits = (r[C.card] ?? "").replace(/\D/g, "");
    const card = cardByLast4.get(digits.slice(-4)) ?? null;
    if (!card) noCard.add(r[C.card] ?? "?");
    const time = /^\d{1,2}:\d{2}/.test(r[C.time] ?? "") ? `${r[C.time].trim().slice(0, 5).padStart(5, "0")}:00` : null;
    const receipt = cell(r, C.receipt);
    const named = cell(r, C.driver);
    const driver = (isName(named) ? personFor(named) : null) ?? (card ? (holderOf.get(card.id) ?? null) : null);
    const wagon = plate(cell(r, C.wagon)) ?? plate(cell(r, C.plate));
    const key = ["fuel-export", digits, on, time ?? "", receipt ?? "", round2(excl), cell(r, C.station) ?? ""].join(":");
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    const id = stableId(key, n);
    if (!existingIds.has(id) && card && already.has(`${card.id}|${on}|${(time ?? "").slice(0, 5)}|${round2(excl).toFixed(2)}`)) {
      duplicates++;
      continue;
    }
    if (existingIds.has(id)) updated++;
    const km = amount(cell(r, C.km) ?? "");
    fills.push({
      id,
      card_id: card?.id ?? null,
      driver_id: driver,
      vehicle_id: wagon ? (vehicleByPlate.get(wagon) ?? null) : null,
      occurred_on: on,
      occurred_at: time,
      station: cell(r, C.station),
      product: cell(r, C.product),
      volume: amount(cell(r, C.volume) ?? ""),
      amount_excl: round2(excl),
      amount_incl: C.incl >= 0 && amount(r[C.incl]) !== null ? round2(amount(r[C.incl])!) : null,
      invoice_ref: cell(r, C.invoice),
      receipt,
      odometer: km && km > 0 ? Math.round(km) : null,
      source_ref: id,
    });
  }
  if (noCard.size)
    notes.push(
      `${noCard.size} card numbers in the export are not in the app; their fill-ups are imported without a card or driver: ${[...noCard].join(", ")}.`,
    );
  if (duplicates)
    notes.push(`${duplicates} fill-ups are already in the app from another import (same card, day, time and amount) and are left out.`);
  if (updated) notes.push(`${updated} fill-ups were imported from this export before; they are updated, not added again.`);

  return { fills, changes, details, notes, nameOf, holderText, holderOf };
}

type Plan = ReturnType<typeof plan>;

function writeReport(p: Plan, db: Snapshot, ref: string, file: string | null, from: string | null, to: string | null): string {
  const name = (id: string | null) => (id ? (p.nameOf.get(id) ?? id) : "—");
  const cardOf = new Map(db.cards.map((c) => [c.id, c]));
  const total = p.fills.reduce((t, f) => t + f.amount_excl, 0);
  const linked = p.fills.filter((f) => f.driver_id);
  const linkedTotal = linked.reduce((t, f) => t + f.amount_excl, 0);
  const md: string[] = [
    "<!-- Developer: Zakaria Tejjani | zakaria.tejjani@gmail.com | +31682057991 -->",
    "",
    `# Fuel import dry run, ${new Date().toISOString().slice(0, 10)}`,
    "",
    `${file ? `${basename(file)}, fill-ups from ${from} to ${to}` : "Fuel cards only (no export)"}, matched against project \`${ref}\`${ref === PRODUCTION ? " (production)" : ""}. Nothing has been written. This file holds personal data: keep it in private-data/ and delete it when done.`,
    "",
    `- ${p.fills.length} fill-ups, ${eur(total)} excl. VAT.`,
    `- Charged to a driver: ${linked.length} fill-ups, ${eur(linkedTotal)} (${total ? Math.round((100 * linkedTotal) / total) : 0}%).`,
    `- No driver: ${p.fills.length - linked.length} fill-ups, ${eur(total - linkedTotal)}.`,
    `- Cards that get a new driver: ${p.changes.length}.`,
    `- Cards that get the sheet's name or note: ${p.details.length}.`,
    ...p.notes.map((n) => `- ${n}`),
    "",
  ];

  if (p.changes.length) {
    md.push(
      "## Cards that get a new driver",
      "",
      'From the referenties sheet. "By name" is a guess from a nickname: check it, and fix a card in zzp-cards.csv (card,holder,driver: a driver id, the full name as in the app, or none) before writing.',
      "",
      "| Card | Last 4 | Holder in the sheet | Driver now | Driver after | How |",
      "|---|---|---|---|---|---|",
    );
    for (const c of p.changes) md.push(`| ${c.label} | ${c.last4} | ${c.holder || "—"} | ${name(c.from)} | ${name(c.to)} | ${c.how} |`);
    md.push("");
  }

  if (p.details.length) {
    md.push(
      "## Card names and notes",
      "",
      "From the referenties sheet: the Kenteken column and any remark next to it. A note the card has already is kept.",
      "",
      "| Last 4 | Note now | Note after | Name on the card |",
      "|---|---|---|---|",
    );
    for (const d of p.details)
      md.push(
        `| ${d.last4} | ${d.notesBefore || "—"} | ${d.set.notes ?? d.notesBefore ?? "—"} | ${d.set.label ? `${cardOf.get(d.id)?.label ?? "—"} → ${d.set.label}` : "same"} |`,
      );
    md.push("");
  }

  const byDriver = new Map<string, { n: number; total: number; cards: Set<string> }>();
  for (const f of linked) {
    const b = byDriver.get(f.driver_id!) ?? { n: 0, total: 0, cards: new Set<string>() };
    b.n++;
    b.total += f.amount_excl;
    if (f.card_id) b.cards.add(cardOf.get(f.card_id)?.label ?? "?");
    byDriver.set(f.driver_id!, b);
  }
  if (file) {
    md.push("## Charged to drivers", "", "| Driver | Fill-ups | Excl. VAT | Cards |", "|---|---:|---:|---|");
    for (const [id, b] of [...byDriver].sort((a, b) => b[1].total - a[1].total))
      md.push(`| ${name(id)} | ${b.n} | ${eur(b.total)} | ${[...b.cards].join(", ")} |`);
    md.push("");
  }

  const byCard = new Map<string, { n: number; total: number }>();
  for (const f of p.fills.filter((x) => !x.driver_id)) {
    const k = f.card_id ?? "";
    const b = byCard.get(k) ?? { n: 0, total: 0 };
    b.n++;
    b.total += f.amount_excl;
    byCard.set(k, b);
  }
  if (byCard.size) {
    md.push(
      "## No driver",
      "",
      "These fill-ups go in without a driver, so they come off nobody's pay. Link the card in zzp-cards.csv and run again. A card linked on the Fleet page is set back to the sheet's holder by the next run with --cards.",
      "",
      "| Card | Last 4 | Holder in the sheet | Fill-ups | Excl. VAT |",
      "|---|---|---|---:|---:|",
    );
    for (const [id, b] of [...byCard].sort((a, b) => b[1].total - a[1].total)) {
      const c = cardOf.get(id);
      md.push(`| ${c?.label ?? "not in the app"} | ${c?.card_last4 ?? ""} | ${p.holderText.get(id) || "—"} | ${b.n} | ${eur(b.total)} |`);
    }
    md.push("");
  }

  mkdirSync(OUT, { recursive: true });
  const path = join(OUT, "fuel-report.md");
  writeFileSync(path, md.join("\n"));
  return path;
}

async function write(p: Plan, url: string): Promise<void> {
  const key = await askSecret("Supabase secret key (sb_secret_…, not shown): ");
  if (!key) throw new Error("No key given.");
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const probe = await db.from("fuel_transactions").select("id").limit(1);
  if (probe.error) throw new Error(`That key cannot write the database: ${probe.error.message}`);
  process.stdout.write(`  fuel_cards        ${String(p.changes.length).padStart(6)} changes `);
  for (const c of p.changes) {
    const { error } = await db.from("fuel_cards").update({ driver_id: c.to }).eq("id", c.id);
    if (error) throw new Error(`fuel card ${c.label}: ${error.message}`);
  }
  process.stdout.write("done\n");
  process.stdout.write(`  card names, notes  ${String(p.details.length).padStart(5)} changes `);
  for (const d of p.details) {
    const { error } = await db.from("fuel_cards").update(d.set).eq("id", d.id);
    if (error) throw new Error(`fuel card …${d.last4}: ${error.message}`);
  }
  process.stdout.write("done\n");
  if (!p.fills.length) return;
  process.stdout.write(`  fuel_transactions ${String(p.fills.length).padStart(6)} rows `);
  for (let i = 0; i < p.fills.length; i += CHUNK) {
    const { error } = await db.from("fuel_transactions").upsert(p.fills.slice(i, i + CHUNK), { onConflict: "id" });
    if (error)
      throw new Error(
        `fuel_transactions, rows ${i + 1}–${Math.min(i + CHUNK, p.fills.length)}: ${error.message}. Run again: it updates rather than duplicates.`,
      );
    process.stdout.write(".");
  }
  process.stdout.write(" done\n");
}

async function main(): Promise<void> {
  const ref = option("project");
  if (!ref || !/^[a-z]{20}$/.test(ref))
    throw new Error("Give the project: --project=<ref> (staging qspyaliwswkbxjhjpkry, production yvfuiebivlmnlaupfgyj).");
  const writing = process.argv.includes("--write");
  if (writing && ref === PRODUCTION && !process.argv.includes("--production"))
    throw new Error("Writing to production needs --production as well.");
  const file = option("file");
  const cardsFile = option("cards");
  if (!file && !cardsFile)
    throw new Error("Give the fuel card export (--file=<ExcelExport.xls>), the cards (--cards=<referenties.xlsx>), or both.");
  if (file && !existsSync(file)) throw new Error(`Missing ${file}`);
  if (cardsFile && !existsSync(cardsFile)) throw new Error(`Missing ${cardsFile}`);
  const url = loadEnvFor(ref);

  const rows = file ? readExport(file) : null;
  const dateCol = rows ? rows[0].findIndex((h) => h.toLowerCase() === "datum") : -1;
  const days = (rows?.slice(1) ?? [])
    .map((r) => day(r[dateCol]))
    .filter((d): d is string => !!d)
    .sort();
  if (rows && !days.length) throw new Error("No fill-ups with a date in the export.");
  const [from, to] = days.length ? [days[0], days[days.length - 1]] : [null, null];
  const holders = cardsFile ? new Workbook(cardsFile).rows("referenties").map((r) => r.map(cellText)) : null;

  console.log("Reading the files and the database (read-only)…");
  const db = snapshot(ref, from, to);
  const p = plan(rows, db, holders);
  const report = writeReport(p, db, ref, file, from, to);
  const linked = p.fills.filter((f) => f.driver_id).length;
  if (rows) console.log(`${p.fills.length} fill-ups (${from} to ${to}), ${linked} charged to a driver.`);
  console.log(`${p.changes.length} cards get a new driver; ${p.details.length} get the sheet's name or note.`);
  console.log(`Report: ${report}`);
  if (!writing) {
    console.log("Dry run: nothing written. Add --write to write.");
    return;
  }
  if (!(await confirm(`Write this to ${ref}${ref === PRODUCTION ? " (PRODUCTION)" : ""}? Type yes: `))) {
    console.log("Nothing written.");
    return;
  }
  await write(p, url);
  console.log("Done.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
