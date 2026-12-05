/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { date, digits, email, num, plate, round, stableId, text } from "../clean.ts";
import type { Import, Person, Row } from "../context.ts";
import { depotFor, partnerFromText } from "../partners.ts";
import { table, type Workbook } from "../xlsx.ts";
import { addDocument, addItem } from "./employees.ts";

/**
 * Vehicles (Fleet, the RDW extract, the 2024 Amazon fleet export and the FedEx
 * route sheet), who drives them, fuel cards, the FedEx compliance lists (VOG,
 * dangerous goods, badges) and uniforms handed out.
 *
 * Fuel-card PINs and the route sheet's passwords are never read: the reader
 * refuses those columns.
 */

const RENTAL = /hertz|sixt|avis|mobility|europcar|erm|huur/i;

function vehicle(ctx: Import, reg: string): Row {
  const id = stableId("vehicle", reg);
  const existing = ctx.tables.get("vehicles")?.get(id);
  if (existing) return existing;
  const row: Row = {
    id,
    plate: reg,
    vin: null,
    make: null,
    model: null,
    vehicle_class: null,
    length_m: null,
    max_mass_kg: null,
    build_year: null,
    first_registered_on: null,
    apk_expires_on: null,
    rvv_permit_until: null,
    ownership: null,
    provider: null,
    rent_per_month: null,
    rent_from: null,
    rent_until: null,
    insurer: null,
    km_start: null,
    status: "Active",
    notes: null,
  };
  ctx.add("vehicles", row);
  return row;
}

function fill(row: Row, fields: Row): void {
  for (const [k, v] of Object.entries(fields)) if (v !== null && v !== undefined && (row[k] === null || row[k] === undefined)) row[k] = v;
}

function assign(
  ctx: Import,
  veh: Row,
  p: Person | null,
  startsOn: string | null,
  partner: string | null,
  route: string | null,
  hint: string | null,
): boolean {
  if (!p || !startsOn) return false;
  ctx.add("vehicle_assignments", {
    id: stableId("vehicle_assignment", veh.id as string, p.id),
    vehicle_id: veh.id as string,
    driver_id: p.id,
    depot_id: depotFor(partner, hint),
    route,
    starts_on: startsOn,
    ends_on: null,
  });
  return true;
}

export function readVehicles(ctx: Import, adp: Workbook, fedex: Workbook): void {
  // Fleet: the current list, with who drives each vehicle.
  {
    const SOURCE = "Fleet";
    const rows = table(adp, "Fleet", 1);
    let n = 0;
    for (const r of rows) {
      const reg = plate(r.get("Kenteken"));
      if (!reg) continue;
      const veh = vehicle(ctx, reg);
      n++;
      const klant = text(r.get("Klant"));
      const bedrijf = text(r.get("Bedrijf"));
      const partner = partnerFromText(bedrijf) ?? partnerFromText(klant);
      const provider = text(r.get("Gehuurd door"));
      const model = klant && !partner ? klant : null; // "VITO", "E-Sprinter"
      fill(veh, {
        model: model && /vito|sprinter|crafter|transit|bakwagen/i.test(model) ? model : null,
        vehicle_class: /vracht|bakwagen/i.test(`${bedrijf ?? ""} ${klant ?? ""}`) ? "Box truck" : "Van",
        provider: provider && !/^eigen/i.test(provider) ? provider : null,
        ownership: provider ? (RENTAL.test(provider) ? "Rented" : /^eigen/i.test(provider) ? "Owned" : null) : null,
        rvv_permit_until: date(r.get("RVV einddatum")),
        insurer: text(r.get("Verzekering")),
        rent_until: date(r.get("Einde contract")),
      });
      const name = text(r.get("Huidige Chauffeur"));
      if (name) {
        const started = date(r.get("start Datum"));
        const p = ctx.match(SOURCE, r.row, { name, partner, firstNameOnly: true, onDate: started });
        const route = text(r.get("Route")) ?? /\s(\w*\d\w*)$/.exec(klant ?? "")?.[1] ?? null;
        if (p && !assign(ctx, veh, p, started ?? p.startedOn, partner, route, klant)) {
          ctx.issue(SOURCE, r.row, "skipped", name, `${reg}: no start date for this driver, so the vehicle is not linked to them`);
        } else if (p && !started)
          ctx.flag(
            p,
            "Approximate date",
            SOURCE,
            `assign|${reg}`,
            () => `The Fleet sheet gives no start date for vehicle ${reg}, so the assignment starts on the driver's own start date.`,
          );
      }
    }
    ctx.count(SOURCE, rows.length, n);
  }

  // RDW extract: make, VIN, first registration and APK.
  {
    const SOURCE = "RDW Overzicht voertuigen";
    const rows = table(adp, "RDW Overzicht voertuigen", 4);
    let n = 0;
    for (const r of rows) {
      const reg = plate(r.get("Kenteken"));
      if (!reg || reg === "KENTEKEN") continue;
      const veh = vehicle(ctx, reg);
      n++;
      const cls = text(r.get("Voertuig_classificatie")) ?? "";
      fill(veh, {
        vin: text(r.get("VIN"))?.toUpperCase() ?? null,
        make: text(r.get("Merk")),
        model: text(r.get("Type")),
        first_registered_on: date(r.get("Datum_eerste_toelating")),
        apk_expires_on: date(r.get("Vervaldatum_APK")),
        vehicle_class: /personen/i.test(cls) ? "Car" : /brom/i.test(cls) ? "Other" : /bedrijf/i.test(cls) ? "Van" : null,
      });
      if (/gesloopt/i.test(text(r.get("Voertuig_status")) ?? "")) veh.status = "Sold";
    }
    ctx.count(SOURCE, rows.length, n);
  }

  // Amazon's 2024 fleet export: VIN, make and model of the leased vans.
  {
    const SOURCE = "Fleet 13-2-2024";
    const rows = table(adp, "Fleet 13-2-2024", 1);
    let n = 0;
    for (const r of rows) {
      const reg = plate(r.get("licensePlateNumber"));
      if (!reg) continue;
      const known = ctx.tables.get("vehicles")?.has(stableId("vehicle", reg));
      const veh = vehicle(ctx, reg);
      n++;
      const amazon = /amazon/i.test(text(r.get("ownershipType")) ?? "");
      fill(veh, {
        vin: text(r.get("vin"))?.toUpperCase() ?? null,
        make: text(r.get("merk")),
        model: text(r.get("model")),
        build_year: yearOrNull(num(r.get("jaar"))),
        ownership: amazon ? "Partner" : null,
        provider: amazon ? "Amazon" : null,
        rvv_permit_until: date(r.get("RVV einddatum")),
      });
      // Leased through Amazon in 2024 and not on today's Fleet list: returned.
      if (!known && amazon) veh.status = "Returned";
    }
    ctx.count(SOURCE, rows.length, n);
  }

  // FedEx route sheet of 7 April 2026: vehicles, rental terms, and each route's driver.
  {
    const SOURCE = "route per 7-4-2026";
    const rows = table(fedex, "route per 7-4-2026", 1);
    const asOf = "2026-04-07";
    let n = 0;
    for (const r of rows) {
      const name = text(r.get("Volledige naam"));
      const route = text(r.get("Routenummer"));
      const p = name ? ctx.match(SOURCE, r.row, { name, email: email(r.get("Prive Email")), partner: "fedex" }) : null;
      if (p) {
        n++;
        ctx.worked(p, null, "fedex");
        p.partners.add("fedex");
        if (route) p.routes.set("fedex", route);
        const sbMail = email(r.get("shiftbase email"));
        if (sbMail) ctx.learn(p, { email: sbMail });
        fedexDocuments(ctx, p, {
          badge: text(r.get("Badge ID")),
          vogRequested: date(r.get("VOG Aanvraagdatum")),
          vogIssued: date(r.get("VOG (afgiftedatum)")),
          vogExpires: date(r.get("VOG (verloopdatum")),
          dgRequested: date(r.get("DG aanmelddatum")),
          dgIssued: date(r.get("DG training (afgiftedatum)")),
          dgExpires: date(r.get("DG training (verloopdatum)")),
        });
      }
      const reg = plate((text(r.get("Kenteken")) ?? "").replace(/\(.*$/, ""));
      if (!reg) continue;
      const veh = vehicle(ctx, reg);
      const type = text(r.get("Type voertuig")) ?? text(r.get("Voertuigtype")) ?? "";
      const owner = text(r.get("Eigenaarschap voertuig"));
      const rent = num(r.get("Huur kosten"));
      fill(veh, {
        vehicle_class: /van/i.test(type) ? "Van" : /motorwagen|klep|bak|trekker|trailer/i.test(type) ? "Box truck" : null,
        length_m: num(r.get("Lengte (M)")),
        apk_expires_on: date(r.get("APK")),
        ownership: owner ? (/eigen voertuig/i.test(owner) ? "Owned" : RENTAL.test(owner) ? "Rented" : "Leased") : null,
        provider: owner && !/eigen voertuig/i.test(owner) ? owner : null,
        insurer: text(r.get("Verzekering")),
        rent_per_month: rent !== null && rent > 100 ? round(rent) : null,
        rent_from: date(r.get("Ingang huur")),
        rent_until: date(r.get("Einde Huur")),
        km_start: num(r.get("KM start")),
        vin: text(r.get("VIN nummer"))?.toUpperCase() ?? null,
        build_year: yearOrNull(num(r.get("Bouwjaar"))),
      });
      if (veh.rent_from && veh.rent_until && veh.rent_until < veh.rent_from) veh.rent_until = null;
      if (p) assign(ctx, veh, p, asOf, "fedex", route, null);
    }
    ctx.count(SOURCE, rows.length, n);
  }

  // A VIN can only belong to one vehicle: keep it on the first plate that has it.
  const vins = new Map<string, string>();
  for (const v of ctx.rows("vehicles")) {
    const vin = v.vin as string | null;
    if (!vin) continue;
    if (vin.length < 11 || vins.has(vin)) {
      if (vins.has(vin)) ctx.issue("Vehicles", 0, "skipped", v.plate as string, `VIN also on ${vins.get(vin)}; left off this plate`);
      v.vin = null;
    } else vins.set(vin, v.plate as string);
  }
}

function yearOrNull(n: number | null): number | null {
  return n !== null && n >= 1990 && n <= 2030 ? Math.round(n) : null;
}

function fedexDocuments(
  ctx: Import,
  p: Person,
  d: {
    badge?: string | null;
    badgeUntil?: string | null;
    vogRequested?: string | null;
    vogIssued?: string | null;
    vogExpires?: string | null;
    dgRequested?: string | null;
    dgIssued?: string | null;
    dgExpires?: string | null;
  },
): void {
  if (d.vogIssued || d.vogRequested || d.vogExpires) {
    addDocument(ctx, p, "VOG certificate", {
      uploaded: !!d.vogIssued,
      requested_on: d.vogRequested ?? null,
      issued_on: d.vogIssued ?? null,
      expires_on: d.vogExpires ?? null,
    });
  }
  if (d.dgIssued || d.dgRequested || d.dgExpires) {
    addDocument(ctx, p, "Dangerous goods training", {
      uploaded: !!d.dgIssued,
      requested_on: d.dgRequested ?? null,
      issued_on: d.dgIssued ?? null,
      expires_on: d.dgExpires ?? null,
    });
  }
  const badge = d.badge && /\d{4,}/.test(d.badge) ? d.badge.replace(/\s/g, "") : null;
  if (badge || d.badgeUntil) addDocument(ctx, p, "Partner badge", { reference: badge, expires_on: d.badgeUntil ?? null }, "fedex");
}

/** FedEx's VOG and dangerous-goods lists. */
export function readFedexCompliance(ctx: Import, wb: Workbook): void {
  for (const sheet of ["VOG lijst", "VOG+DGs"]) {
    const rows = table(wb, sheet, 1);
    let n = 0;
    for (const r of rows) {
      const name = [text(r.get("Voornaam")), text(r.get("Achternaam"))].filter(Boolean).join(" ");
      if (!name) continue;
      const p = ctx.match(sheet, r.row, { name, partner: "fedex" });
      if (!p) continue;
      n++;
      p.partners.add("fedex");
      const badgeCol = sheet === "VOG lijst" ? "Badge ID" : "Badge";
      fedexDocuments(ctx, p, {
        badge: text(r.get(badgeCol)),
        badgeUntil: sheet === "VOG lijst" ? date(r.get("Einddatum Badge")) : date(r.get("Verloopdatum Badge")),
        vogIssued: date(r.get("VOG (afgiftedatum)")),
        vogExpires: date(r.get("VOG (verloopdatum")),
        dgIssued: date(r.get("DG training (afgiftedatum)")),
        dgExpires: date(r.get("DG training (verloopdatum)")),
      });
    }
    ctx.count(sheet, rows.length, n);
  }
}

export function readFuelCards(ctx: Import, wb: Workbook): void {
  const SOURCE = "Fuelcards";
  const rows = table(wb, "Fuelcards", 1); // the PIN column is never read
  let n = 0;
  for (const r of rows) {
    const last = digits(r.get("Laatste 4 nummers"));
    if (!last) continue;
    const card = last.slice(-4).padStart(4, "0");
    const name = text(r.get("Chauffeur"));
    const p = name ? ctx.match(SOURCE, r.row, { name, firstNameOnly: true }) : null;
    const label = text(r.get("Tankpas"));
    ctx.add("fuel_cards", {
      id: stableId("fuel_card", card, label ?? ""),
      provider: label?.replace(/\s*\d+$/, "") || null,
      card_last4: card,
      driver_id: p?.id ?? null,
      vehicle_id: null,
      issued_on: date(r.get("Afgifte datum")),
      returned_on: null,
      status: "Active",
      notes: label,
    });
    n++;
  }
  ctx.count(SOURCE, rows.length, n);
}

const SIZE = /^(xxs|xs|s|m|l|xl|xxl|xxxl|\d{2}(-\d{2})?|\d?xl|[sml]-(kort|lang))$/i;

export function readUniforms(ctx: Import, adp: Workbook, fedex: Workbook): void {
  const sheets: [Workbook, string, [string, string][]][] = [
    [
      adp,
      "kleren",
      [
        ["Regenjas", "Rain jacket"],
        ["Winterjas", "Winter jacket"],
        ["Tshirt", "T-shirt"],
        ["Schoenen", "Safety shoes"],
      ],
    ],
    [
      fedex,
      "Kleding",
      [
        ["Regenjas", "Rain jacket"],
        ["Winterjas", "Winter jacket"],
        ["Tshirt", "T-shirt"],
        ["Trui", "Sweater"],
        ["Broek", "Trousers"],
        ["Schoenen", "Safety shoes"],
        ["Vest", "Vest"],
      ],
    ],
  ];
  for (const [wb, sheet, items] of sheets) {
    const rows = table(wb, sheet, 1);
    let n = 0;
    for (const r of rows) {
      const name = text(r.get("Naam"));
      if (!name) continue;
      const handed = items.filter(([col]) => text(r.get(col)));
      if (handed.length === 0) continue;
      const p = ctx.match(sheet, r.row, { name, partner: sheet === "Kleding" ? "fedex" : null });
      if (!p) continue;
      n++;
      for (const [col, item] of handed) {
        const v = text(r.get(col))!;
        if (/^(nee|niet|geen)/i.test(v)) continue;
        addItem(ctx, p, item, {
          size: SIZE.test(v) ? v.toUpperCase() : null,
          notes: SIZE.test(v) || /^ja$/i.test(v) ? null : v.slice(0, 120),
        });
      }
    }
    ctx.count(sheet, rows.length, n);
  }
}
