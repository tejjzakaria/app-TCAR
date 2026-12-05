/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { bsn, date, digits, displayName, email, iban, normName, num, phone, stableId, text, yesNo } from "../clean.ts";
import type { Import, Person, Row } from "../context.ts";
import { table, type Cell, type Workbook } from "../xlsx.ts";
import { partnerFromText } from "../partners.ts";

/**
 * The Employee list is the master record: one driver per person in it. People
 * who appear twice (re-hired, or an old "zz" row) are merged when they share a
 * BSN, or a name and date of birth.
 *
 * Not imported: gender, marital status, place of birth, free-text remarks
 * ("Bijzonderheden", "Opmerkingen"), recruitment bonus and Amazon consent
 * flags. The portal has no use for them.
 */

const SOURCE = "Employee list";

type Raw = {
  row: number;
  nr: number;
  get: (h: string) => Cell;
  bsn: string | null;
  key: string;
  modified: string | null;
};

const ID_TYPES: [RegExp, "Passport" | "ID card" | "Residence permit"][] = [
  [/pas/i, "Passport"],
  [/verblijf|residence/i, "Residence permit"],
  [/id|identiteit/i, "ID card"],
];

/** Categories that matter for driving vans and trucks; moped, motorbike and tractor categories are left out. */
const LICENCES = ["B", "BE", "C1", "C1E", "C", "CE", "D1", "D1E", "D", "DE"];

const DAYS: Record<string, number> = { ma: 1, di: 2, wo: 3, do: 4, vr: 5, za: 6, zo: 7 };

const RELATIONS: [RegExp, string][] = [
  [/moeder|mother/i, "Mother"],
  [/vader|father/i, "Father"],
  [/vrouw|wife/i, "Wife"],
  [/^man$|husband/i, "Husband"],
  [/vriendin|vriedin|girlfriend/i, "Girlfriend"],
  [/vriend|friend/i, "Friend"],
  [/broer|brother|broef/i, "Brother"],
  [/zus|sister/i, "Sister"],
  [/dochter|daughter/i, "Daughter"],
  [/zoon|son/i, "Son"],
  [/partner/i, "Partner"],
  [/neef|nicht|oom|tante|famil/i, "Family"],
  [/kennis/i, "Acquaintance"],
];

export function readEmployees(ctx: Import, wb: Workbook, pii: (v: string) => string): void {
  const rows = table(wb, "Employee list", 1);
  const raws: Raw[] = [];
  for (const r of rows) {
    const name = text(r.get("Volledige Naam"));
    const nr = num(r.get("Nr"));
    if (!name || !nr) {
      if (name || nr) ctx.issue(SOURCE, r.row, "skipped", name ?? `Nr ${nr}`, "row without a name or Nr");
      continue;
    }
    const b = bsn(r.get("BSN"));
    const dob = date(r.get("Geboortedatum"));
    raws.push({
      row: r.row,
      nr,
      get: r.get,
      bsn: b,
      key: b ? `bsn:${b}` : `name:${normName(name)}|${dob ?? r.row}`,
      modified: date(r.get("Laatste wijzigingsdatum Masterdata")),
    });
  }

  // Group rows that are the same person; the most recently edited row leads.
  const groups = new Map<string, Raw[]>();
  for (const r of raws) groups.set(r.key, [...(groups.get(r.key) ?? []), r]);
  const usedNr = new Set<number>();

  for (const group of groups.values()) {
    group.sort((a, b) => (b.modified ?? "").localeCompare(a.modified ?? "") || b.nr - a.nr);
    const lead = group[0];
    // Nr is unique in practice; one duplicate Nr exists, so the row number keeps ids apart.
    const idKey = usedNr.has(lead.nr) ? `${lead.nr}-r${lead.row}` : String(lead.nr);
    usedNr.add(lead.nr);
    const pick = (h: string, parse: (v: Cell) => string | null = text) => {
      for (const r of group) {
        const v = parse(r.get(h));
        if (v !== null) return v;
      }
      return null;
    };
    if (group.length > 1) {
      ctx.notes.push(
        `Merged Employee list rows ${group.map((g) => `Nr ${g.nr}`).join(" + ")} into one driver (same ${lead.bsn ? "BSN" : "name and date of birth"}).`,
      );
    }

    const full = displayName(text(lead.get("Volledige Naam"))!);
    const first = pick("Voornaam");
    const prefix = pick("Voorvoegsel(s)");
    const last = pick("Achternaam");
    const names = new Set<string>([normName(full)]);
    if (first && last) {
      names.add(normName(`${first} ${last}`));
      if (prefix) names.add(normName(`${first} ${prefix} ${last}`));
    }

    const leftDates = group.map((r) => date(r.get("Datum uit dienst"))).filter((d): d is string => !!d);
    const startDates = group.map((r) => date(r.get("Datum In Training"))).filter((d): d is string => !!d);
    const status = text(lead.get("Status"))?.toUpperCase() ?? null;
    const p: Person = {
      id: stableId("driver", idKey),
      nr: lead.nr,
      nrs: group.map((g) => g.nr),
      fullName: full,
      names: [...names].filter(Boolean),
      emails: new Set(group.flatMap((r) => [email(r.get("E-mail"))]).filter((e): e is string => !!e)),
      adp: new Set(group.flatMap((r) => adpNumbers(r.get("ADP reference nr")))),
      timesheet: new Set(group.map((r) => digits(r.get("Timesheet Nr"))).filter((t): t is string => !!t)),
      statusRaw: status,
      startedOn: startDates.sort()[0] ?? null,
      leftOn: leftDates.sort().at(-1) ?? null,
      leaveReason: null,
      modifiedOn: lead.modified,
      partners: new Set(),
      lastWork: null,
      onRoster: false,
      onPayroll: false,
      work: new Map(),
      routes: new Map(),
      details: {},
    };
    // A start after the leave date means they came back: they have not left.
    if (p.leftOn && p.startedOn && startDates.some((s) => s > p.leftOn!)) p.leftOn = null;
    ctx.addPerson(p);
    // Rows with the same BSN are one person for certain; the same name and birthday is very likely, not certain.
    if (group.length > 1 && !lead.bsn)
      ctx.flag(
        p,
        "Merged",
        SOURCE,
        "merged",
        () =>
          `Employee list rows ${group.map((g) => `Nr ${g.nr}`).join(" and ")} were merged into this driver because they have the same name and date of birth. Check they are one person.`,
      );
    const privateEmail = pick("prive mail", email);
    if (privateEmail) ctx.learn(p, { email: privateEmail });

    // Partner: "DPD-50" (partner and route) for current people, "Naam opdrachtgever" for the Amazon years.
    const klant = text(lead.get("Klant"));
    const klantPartner = partnerFromText(klant);
    if (klantPartner) {
      const route = /[-\s](\w+)$/.exec(klant ?? "")?.[1] ?? null;
      p.partners.add(klantPartner);
      if (route && /\d/.test(route)) p.routes.set(klantPartner, route.toUpperCase());
    }
    const client = partnerFromText(pick("Naam opdrachtgever"));
    if (client) p.partners.add(client);

    // Details used when the driver row is built (see finalize.ts).
    p.details = {
      first_name: first ? displayName(first) : null,
      name_prefix: prefix ? prefix.toLowerCase() : null,
      last_name: last ? displayName(last) : null,
      phone: pick("Phone", phone),
      licences: licences(pick("Rijbewijs type")),
      available_days: availability(pick("Beschikbaarheid")),
      licence_automatic_only: !!pick("Automaat Rijbewijs"),
    };

    // ── Private details (HR and Finance only; BSN, IBAN and ID number encrypted) ──
    const idNumber = pick("PASSPOORT/ID NR");
    const idTypeText = pick("Type identifcatie");
    const idType = idTypeText ? (ID_TYPES.find(([re]) => re.test(idTypeText))?.[1] ?? null) : null;
    const bsnValue = lead.bsn ?? group.map((r) => r.bsn).find(Boolean) ?? null;
    const rawBsn = pick("BSN");
    if (rawBsn && !bsnValue) {
      ctx.issue(SOURCE, lead.row, "skipped", full, "BSN is not a valid BSN (failed the 11-test), left out");
      ctx.flag(
        p,
        "Left out",
        SOURCE,
        "bsn",
        () => "The BSN in the Employee list is not a valid BSN (it fails the 11-test), so it was not imported. Add the right one.",
      );
    }
    const ibanValue = pick("Bankrekening nr (IBAN) / BIC CODE", iban);
    if (!ibanValue && pick("Bankrekening nr (IBAN) / BIC CODE")) {
      ctx.issue(SOURCE, lead.row, "skipped", full, "IBAN has a wrong checksum, left out");
      ctx.flag(
        p,
        "Left out",
        SOURCE,
        "iban",
        () => "The IBAN in the Employee list has a wrong checksum, so it was not imported. Add the right one.",
      );
    }
    const rniStart = pick("Start datum RNI", date);
    const rniEnd = pick("Eind datum RNI BSN", date);
    const relation = pick("Relatie");
    const privateRow: Row = {
      driver_id: p.id,
      date_of_birth: pick("Geboortedatum", date),
      nationality: nationality(pick("Nationaliteit medewerker")),
      address: pick("Adres"),
      postcode: pick("Postcode")?.toUpperCase().replace(/\s+/g, "") ?? null,
      city: pick("Plaats") ? displayName(pick("Plaats")!.replace(/,.*$/, "")) : null,
      country: country(pick("Land (wonende in)")),
      private_email: privateEmail,
      bsn_enc: bsnValue ? pii(bsnValue) : null,
      bsn_last4: bsnValue ? bsnValue.slice(-4) : null,
      iban_enc: ibanValue ? pii(ibanValue) : null,
      iban_last4: ibanValue ? ibanValue.slice(-4) : null,
      id_type: idType,
      id_number_enc: idNumber ? pii(idNumber.toUpperCase().replace(/[\s.]/g, "")) : null,
      id_number_last4: idNumber ? idNumber.toUpperCase().replace(/[\s.]/g, "").slice(-4) : null,
      id_expires_on: pick("ID Eind", date),
      emergency_name: pick("Naam contact persoon"),
      emergency_phone: pick("Telefoonnr contact", phone),
      emergency_relation: relation ? (RELATIONS.find(([re]) => re.test(relation))?.[1] ?? "Other") : null,
      eu_citizen: yesNo(lead.get("EU Burger")),
      payroll_tax_credit: yesNo(lead.get("Loonheffing J/N")),
      payroll_tax_credit_from: pick("Datum Loonheffing", date),
      rni_registered_on: rniStart,
      rni_ends_on: rniEnd && rniStart && rniEnd < rniStart ? null : rniEnd,
    };
    ctx.add("driver_private", privateRow, "driver_id");

    // ── Documents ──
    const licenceNr = pick("Rijbewijsnr");
    const licIssued = pick("Rijbewijs Ingangsdatum", date);
    const licExpires = pick("Rijbewijs geldig tot", date);
    if (licenceNr || licExpires) {
      addDocument(ctx, p, "Driving licence", {
        number_last4: licenceNr ? licenceNr.replace(/[\s.-]/g, "").slice(-4) : null,
        issued_on: licIssued,
        expires_on: licExpires,
      });
    }
    if (idNumber || pick("ID Eind", date)) {
      addDocument(ctx, p, idType === "Residence permit" ? "Residence permit" : "ID card", {
        number_last4: idNumber ? idNumber.toUpperCase().replace(/[\s.]/g, "").slice(-4) : null,
        issued_on: pick("ID Startdatum", date),
        expires_on: pick("ID Eind", date),
      });
    }
    const vog = pick("VOG Ja/Nee");
    if (vog && /aangevraagd/i.test(vog)) addDocument(ctx, p, "VOG certificate", { uploaded: false, requested_on: date(vog) });
    else if (vog && yesNo(vog)) addDocument(ctx, p, "VOG certificate", {});
    const dg = pick("MLV datum / dangerous goods", date);
    if (dg) addDocument(ctx, p, "Dangerous goods training", { issued_on: dg });

    // ── Contract (the sheet keeps only the current one) ──
    const contractNo = Number(/(\d+)/.exec(pick("Contract") ?? "")?.[1] ?? 0);
    const contractStart = pick("Startdatum Contract 1", date);
    if (contractNo > 0 && contractStart) {
      const end = date(pick("Einddatum contract"));
      ctx.add("driver_contracts", {
        id: stableId("contract", p.id, contractNo),
        driver_id: p.id,
        number: contractNo,
        employer: "Team Cargo",
        contract_type: "Fixed-term",
        hours_per_week: null,
        starts_on: contractStart,
        ends_on: end && end >= contractStart ? end : null,
        notes: null,
      });
    }

    // ── Numbers in other systems ──
    for (const a of p.adp) addExternalId(ctx, p, "ADP", a);
    for (const t of p.timesheet) addExternalId(ctx, p, "Timesheet", t);
    const ementor = pick("Ementor ID");
    // The column mostly says "eigen mail" (own email); only real usernames are kept.
    if (ementor && !/eigen|mail|\s/i.test(ementor)) addExternalId(ctx, p, "Ementor", ementor.toLowerCase());

    // ── Housing ──
    const housingFrom = pick("Accommodatie datum", date);
    if (housingFrom) {
      const until = pick("Accommodatie Eind datum", date);
      ctx.add("driver_housing", {
        id: stableId("housing", p.id, housingFrom),
        driver_id: p.id,
        location: null,
        starts_on: housingFrom,
        ends_on: until && until >= housingFrom ? until : null,
        weekly_cost: null,
        note: null,
      });
    }

    // ── Uniform sizes handed out ──
    const sizes: [string, string][] = [
      ["WinterJas", "Winter jacket"],
      ["Regenjas", "Rain jacket"],
      ["Broek", "Trousers"],
      ["Tshirt K/L", "T-shirt"],
      ["Schoenmaat ontvangen", "Safety shoes"],
    ];
    for (const [col, item] of sizes) {
      const v = pick(col);
      if (v && !/niet/i.test(v)) addItem(ctx, p, item, { size: v.toUpperCase() });
    }
  }
  ctx.count(SOURCE, rows.length, ctx.people.length);
}

/** "44011-1234567" (client-employee) and "123456" → the employee numbers. */
export function adpNumbers(v: Cell): string[] {
  const s = typeof v === "number" ? String(Math.round(v)) : (text(v) ?? "");
  const parts = s
    .split(/[-/\s]+/)
    .map((x) => x.replace(/\D/g, "").replace(/^0+/, ""))
    .filter((x) => x.length >= 2);
  // A 5-digit client number (44011) in front is not the employee number.
  return parts.length > 1 ? parts.filter((x) => !/^440\d\d$/.test(x)) : parts;
}

export function addDocument(
  ctx: Import,
  p: Person,
  docType: string,
  fields: Partial<Record<string, string | boolean | null>>,
  partnerId: string | null = null,
): void {
  const id = stableId("document", p.id, docType, partnerId ?? "");
  const existing = ctx.tables.get("driver_documents")?.get(id);
  const row: Row = {
    id,
    driver_id: p.id,
    doc_type: docType,
    partner_id: partnerId,
    number_last4: null,
    issued_on: null,
    expires_on: null,
    requested_on: null,
    reference: null,
    uploaded: true,
    ...(existing ?? {}),
  };
  for (const [k, v] of Object.entries(fields)) if (v !== null && v !== undefined) row[k] = v;
  if (row.issued_on && row.expires_on && row.expires_on < row.issued_on) row.issued_on = null;
  ctx.add("driver_documents", row);
}

export function addExternalId(ctx: Import, p: Person, system: string, externalId: string): void {
  const id = stableId("external", system, externalId);
  const existing = ctx.tables.get("driver_external_ids")?.get(id);
  if (existing && existing.driver_id !== p.id) {
    const other = ctx.people.find((x) => x.id === existing.driver_id);
    ctx.issue(
      "Numbers in other systems",
      p.nr,
      "ambiguous",
      p.fullName,
      `${system} number ${externalId} also belongs to ${other?.fullName} (Nr ${other?.nr}); kept on the first`,
    );
    return;
  }
  ctx.add("driver_external_ids", { id, driver_id: p.id, system, external_id: externalId });
}

export function addItem(ctx: Import, p: Person, item: string, fields: Partial<Row>): void {
  const id = stableId("item", p.id, item);
  const existing = ctx.tables.get("driver_items")?.get(id);
  const row: Row = {
    id,
    driver_id: p.id,
    item,
    size: null,
    quantity: 1,
    issued_on: null,
    returned_on: null,
    deposit: null,
    charged: null,
    notes: null,
    ...(existing ?? {}),
  };
  for (const [k, v] of Object.entries(fields)) if (v !== null && v !== undefined) row[k] = v as Row[string];
  ctx.add("driver_items", row);
}

function licences(v: string | null): string {
  if (!v) return "B";
  const found = new Set(
    v
      .toUpperCase()
      .split(/[^A-Z0-9]+/)
      .filter((c) => LICENCES.includes(c)),
  );
  return LICENCES.filter((c) => found.has(c)).join(", ") || "B";
}

function availability(v: string | null): number[] {
  if (!v) return [];
  if (/full/i.test(v)) return [1, 2, 3, 4, 5];
  return [
    ...new Set(
      v
        .toLowerCase()
        .split("/")
        .map((d) => DAYS[d.trim()])
        .filter(Boolean),
    ),
  ].sort();
}

function nationality(v: string | null): string | null {
  if (!v) return null;
  return displayName(v.replace(/,\s*burger van/i, "").trim());
}

function country(v: string | null): string | null {
  if (!v) return null;
  if (/^(ne|me|nl|holl|nord|amsterdam|hoofddorp)/i.test(v)) return "Netherlands";
  return displayName(v);
}
