/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { date, digits, email, firstOfMonth, num, plate, round, stableId, text } from "../clean.ts";
import type { Import } from "../context.ts";
import { table, type Cell, type Workbook } from "../xlsx.ts";

/**
 * Money: fines and damage passed on to drivers (Doorbelasting) with their
 * instalments, the company bank export (BankTrans), and holiday and ATV hours
 * (Vakantiedagen).
 */

function chargeKind(description: string, reference: string | null): string {
  const d = description.toLowerCase();
  if (reference || /boete|bekeuring|cjib|snelheid|parkeer|mulder|beschikking|verkeers|rood licht|flitser/.test(d)) return "Traffic fine";
  if (/schade|damage|aanrijding|deuk|kras|spiegel|band/.test(d)) return "Damage";
  if (/scanner|telefoon|device|tablet|sleutel/.test(d)) return "Equipment";
  if (/kleding|uniform|jas|schoen|broek|shirt/.test(d)) return "Uniform";
  return "Other";
}

export function readCharges(ctx: Import, wb: Workbook): void {
  const SOURCE = "Doorbelasting";
  const rows = table(wb, "Doorbelasting", 1);
  const ref = new Map<string, number>();
  let n = 0;
  for (const r of rows) {
    const name = text(r.get("Naam"));
    const amount = num(r.get("Bedrag"));
    if (!name || amount === null) continue;
    if (amount <= 0) {
      ctx.issue(SOURCE, r.row, "skipped", name, `amount ${amount}: only charges above zero are imported`);
      continue;
    }
    const occurred = date(r.get("Pleeg Datum"));
    const p = ctx.match(SOURCE, r.row, { name, adp: digits(r.get("AdPnr")), onDate: occurred });
    if (!p) continue;
    const description = text(r.get("Omschrijving Schade")) ?? "";
    const reference = text(r.get("Beschikkingsnummer / vin code"));
    const reg = plate(r.get("Kenteken/Scanner"));
    const base = [p.id, occurred ?? "", amount, reference ?? description.slice(0, 40)].join("|");
    const k = (ref.get(base) ?? 0) + 1;
    ref.set(base, k);
    const id = stableId("charge", base, k);

    // Instalments: the first, second and third deduction.
    const payments = new Map<string, { amount: number; deducted: string | null }>();
    const instalments: [Cell, Cell][] = [
      [r.get("Maand eerste verrekening"), r.get("Bedrag eerste aflossing €79469,5699999999")],
      [r.get("Datum 2de aflossing"), r.get("Bedrag 2de aflossing €13690")],
      [r.get("Datum 3rde aflossing"), r.get("bdrag 3rde aflossing")],
    ];
    for (const [when, howMuch] of instalments) {
      const day = date(when);
      const paid = num(howMuch);
      if (!day || paid === null || paid <= 0) continue;
      const month = firstOfMonth(day);
      const prev = payments.get(month);
      payments.set(month, { amount: round((prev?.amount ?? 0) + paid)!, deducted: day });
    }
    const rest = num(r.get("Restwaarde"));
    const status = rest !== null && rest <= 0 && payments.size > 0 ? "Settled" : payments.size > 0 ? "Deducting" : "Open";
    ctx.add("driver_charges", {
      id,
      driver_id: p.id,
      kind: chargeKind(description, reference && /^\d{8,}$/.test(reference.replace(/\s/g, "")) ? reference : null),
      occurred_on: occurred,
      amount: round(amount),
      description: description ? description.slice(0, 500) : null,
      location: text(r.get("Plaatsaanduiding")),
      reference: reference ? reference.replace(/\s/g, "") : null,
      vehicle_id: reg && ctx.tables.get("vehicles")?.has(stableId("vehicle", reg)) ? stableId("vehicle", reg) : null,
      plate: reg,
      status,
      recorded_on: null,
      settled_on:
        status === "Settled"
          ? ([...payments.values()]
              .map((x) => x.deducted)
              .sort()
              .at(-1) ?? null)
          : null,
    });
    for (const [month, pay] of payments) {
      ctx.add("driver_charge_payments", {
        id: stableId("charge_payment", id, month),
        charge_id: id,
        pay_month: month,
        amount: pay.amount,
        deducted_on: pay.deducted,
      });
    }
    ctx.worked(p, occurred);
    n++;
  }
  ctx.count(SOURCE, rows.length, n);
}

/** "20240105" or an Excel date → "2024-01-05". */
function bankDate(v: Cell): string | null {
  if (typeof v === "number" && v > 19000101 && v < 21000101) {
    const s = String(Math.round(v));
    return date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`);
  }
  return date(v);
}

export function readBank(ctx: Import, wb: Workbook): void {
  const SOURCE = "BankTrans";
  const rows = table(wb, "BankTrans", 1);
  let n = 0;
  for (const r of rows) {
    const account = digits(r.get("Rekeningnummer"));
    const booked = bankDate(r.get("Transactiedatum")) ?? date(r.get("Datum"));
    const amount = num(r.get("Transactiebedrag"));
    if (!account || !booked || amount === null) continue;
    const after = num(r.get("Eindsaldo"));
    const sourceRef = [account, booked, amount, after ?? ""].join("|");
    ctx.add("bank_transactions", {
      id: stableId("bank", sourceRef),
      account,
      currency: text(r.get("Muntsoort")) ?? "EUR",
      booked_on: booked,
      value_on: bankDate(r.get("Rentedatum")),
      amount: round(amount),
      balance_before: round(num(r.get("Beginsaldo"))),
      balance_after: round(after),
      description: text(r.get("Omschrijving")),
      partner_id: /fedex/i.test(text(r.get("Fedex match")) ?? "") ? "fedex" : null,
      period_end: date(r.get("Weekeinde")),
      invoice_id: null,
      source_ref: sourceRef,
    });
    n++;
  }
  ctx.count(SOURCE, rows.length, n);
}

/**
 * Vakantiedagen: one row per person for the year in cell A2. Columns by block:
 * accrued holiday hours (U–AG), accrued ATV (AH–AT), holiday taken per month
 * (AU–BG) and ATV taken per month (BH–BT), each Jan..Dec plus December's second
 * payroll run; "Saldo VAK-uren vorig jaar" is the carried-over holiday.
 */
export function readLeave(ctx: Import, wb: Workbook): void {
  const SOURCE = "Vakantiedagen";
  const all = wb.rows("Vakantiedagen");
  const year = Math.round(num(all[1]?.[0] ?? null) ?? 0);
  if (year < 2020 || year > 2030) {
    ctx.notes.push(`Vakantiedagen: no year in cell A2, sheet skipped.`);
    return;
  }
  const block = (row: Cell[], from: number) => Array.from({ length: 13 }, (_, i) => num(row[from + i] ?? null) ?? 0);
  let n = 0;
  for (let i = 6; i < all.length; i++) {
    const row = all[i];
    const name = text(row[3] ?? null);
    if (!name) continue;
    const p = ctx.match(SOURCE, i + 1, {
      name,
      adp: digits(row[2] ?? null),
      email: email(row[89] ?? null),
      timesheet: digits(row[91] ?? null),
    });
    if (!p) continue;
    const accruedHoliday = block(row, 20).reduce((a, b) => a + b, 0);
    const accruedAtv = block(row, 33).reduce((a, b) => a + b, 0);
    const carried = num(row[74] ?? null) ?? 0;
    const balances: [string, number, number][] = [
      ["Holiday", accruedHoliday, carried],
      ["ATV", accruedAtv, 0],
    ];
    let any = false;
    for (const [kind, entitled, carriedOver] of balances) {
      if (entitled === 0 && carriedOver === 0) continue;
      any = true;
      ctx.add("leave_balances", {
        id: stableId("leave_balance", p.id, year, kind),
        driver_id: p.id,
        year,
        kind,
        entitled_hours: round(entitled)!,
        carried_over_hours: round(carriedOver)!,
        adjustment_hours: 0,
        note: null,
      });
    }
    for (const [kind, from] of [
      ["Holiday", 46],
      ["ATV", 59],
    ] as const) {
      block(row, from).forEach((hours, m) => {
        if (hours <= 0) return;
        any = true;
        const month = `${year}-${String(Math.min(m, 11) + 1).padStart(2, "0")}-01`;
        const run = m === 12 ? 2 : 1;
        ctx.add("leave_taken", {
          id: stableId("leave_taken", p.id, kind, month, run),
          driver_id: p.id,
          kind,
          month,
          payroll_run: run,
          hours: round(hours)!,
        });
      });
    }
    if (any) n++;
  }
  ctx.count(SOURCE, all.length - 6, n);
}
