/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * RDW (Dutch vehicle register) details, as read from an RDW export: a JSON
 * list with one object per plate and the register's Dutch column names
 * ("Kenteken", "Merk", "Vervaldatum APK", …). Stored on vehicles.rdw with
 * the English keys below; values stay as the RDW writes them.
 */
export type RdwData = {
  category: string | null; // Voertuigcategorie: N1, N2, N3, L1…
  kind: string | null; // Voertuigsoort: Bedrijfsauto, Personenauto…
  body: string | null; // Carrosserietype: Bestelwagen, Vrachtwagen…
  fitting: string | null; // Inrichting: gesloten opbouw, bakwagen…
  colour: string | null;
  make: string | null;
  model: string | null;
  apkUntil: string | null;
  firstAdmission: string | null;
  lastRegistration: string | null;
  insured: boolean | null; // Voldoet aan WAM
  recall: boolean | null; // Openstaande terugroepactie
  odometer: string | null; // Tellerstandoordeel
  fuel: string | null; // Diesel, Benzine, Elektriciteit…
  emissionCode: string | null; // Emissieklasse diesel: 5, 6, Z (zero emission)
  euroClass: string | null; // EURO 6 EA, EURO VI D…
  euDirective: string | null; // Milieuklasse EG
  cylinders: number | null;
  engineCc: number | null;
  powerKw: number | null;
  co2Wltp: number | null; // g/km
  fuelWltp: number | null; // l/100 km
  evUseWltp: number | null; // Wh/km
  evUseNedc: number | null;
  rangeWltp: number | null; // km
  rangeNedc: number | null;
  particulates: number | null; // g/km
  seats: number | null;
  payloadKg: number | null;
  emptyMassKg: number | null;
  maxMassKg: number | null;
  maxTrainMassKg: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  wheelbaseCm: number | null;
  axles: number | null;
  wheels: number | null;
  bpm: number | null; // € gross
  listPrice: number | null; // €
};

/** One plate of an export: its details, or null when the RDW knew nothing about it. */
export type RdwRecord = { plate: string; label: string; data: RdwData | null };

/** What the import_rdw database function takes for one plate. */
export type RdwUpdate = {
  plate: string;
  rdw: RdwData | null;
  make: string | null;
  model: string | null;
  apk_expires_on: string | null;
  first_registered_on: string | null;
  build_year: number | null;
  length_m: number | null;
  vehicle_class: string | null;
};

const TEXT = {
  category: "Voertuigcategorie",
  kind: "Voertuigsoort",
  body: "Carrosserietype",
  fitting: "Inrichting",
  colour: "Kleur",
  odometer: "Tellerstandoordeel",
  make: "Merk",
  model: "Handelsbenaming",
  fuel: "Brandstof",
  emissionCode: "Emissieklasse diesel",
  euroClass: "Emissieklasse",
  euDirective: "Milieuklasse EG",
} as const;
const DATES = {
  apkUntil: "Vervaldatum APK",
  firstAdmission: "Datum eerste toelating",
  lastRegistration: "Datum laatste tenaamstelling",
} as const;
/** Numbers; a 0 for a size or range means "not known" in the register. */
const NUMBERS = {
  cylinders: ["Aantal cilinders", false],
  engineCc: ["Cilinderinhoud", true],
  powerKw: ["Vermogen (kW)", true],
  co2Wltp: ["CO2-uitstoot WLTP", true],
  seats: ["Aantal zitplaatsen", true],
  emptyMassKg: ["Massa ledig voertuig", true],
  maxMassKg: ["Toegestane maximum massa", true],
  maxTrainMassKg: ["Maximum massa samenstelling", true],
  fuelWltp: ["Brandstofverbruik WLTP", true],
  evUseWltp: ["Elektrisch verbruik WLTP", true],
  evUseNedc: ["Elektrisch verbruik NEDC", true],
  rangeWltp: ["Elektrische actieradius WLTP", true],
  rangeNedc: ["Elektrische actieradius NEDC", true],
  particulates: ["Uitstoot deeltjes (licht)", false],
  payloadKg: ["Laadvermogen", true],
  lengthCm: ["Lengte", true],
  widthCm: ["Breedte", true],
  wheelbaseCm: ["Wielbasis", true],
  axles: ["Aantal assen", true],
  wheels: ["Aantal wielen", true],
  bpm: ["Bruto BPM", false],
  listPrice: ["Catalogusprijs", true],
} as const;

/** "VFJ-32-D" → "VFJ32D", as plates are stored. */
export function plateKey(plate: string): string {
  return plate.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function text(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  return s && s.toUpperCase() !== "N.A." ? s : null;
}

function num(v: unknown, zeroIsUnknown: boolean): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.replace(",", ".")) : NaN;
  if (!Number.isFinite(n) || n < 0) return null;
  return zeroIsUnknown && n === 0 ? null : n;
}

function date(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  return m && !Number.isNaN(Date.parse(m[1])) ? m[1] : null;
}

function yesNo(v: unknown): boolean | null {
  if (typeof v === "boolean") return v;
  const s = text(v)?.toLowerCase();
  return s === "ja" || s === "yes" ? true : s === "nee" || s === "no" ? false : null;
}

/** Reads one object of an export; null when it carries no details at all. */
function readData(row: Record<string, unknown>): RdwData | null {
  const out = {} as Record<string, unknown>;
  for (const [key, col] of Object.entries(TEXT)) out[key] = text(row[col]);
  for (const [key, col] of Object.entries(DATES)) out[key] = date(row[col]);
  for (const [key, [col, zero]] of Object.entries(NUMBERS)) out[key] = num(row[col], zero);
  out.insured = yesNo(row["Voldoet aan WAM"]);
  out.recall = yesNo(row["Openstaande terugroepactie"]);
  return Object.values(out).some((v) => v !== null) ? (out as RdwData) : null;
}

export class RdwFormatError extends Error {}

/**
 * Reads an RDW export: a JSON list of objects with a "Kenteken" each. A plate
 * listed twice keeps its last entry. Throws RdwFormatError when the file is
 * not such a list.
 */
export function readRdwExport(json: unknown): RdwRecord[] {
  if (!Array.isArray(json)) throw new RdwFormatError("not a list");
  const byPlate = new Map<string, RdwRecord>();
  for (const row of json) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const r = row as Record<string, unknown>;
    const label = text(r.Kenteken ?? r.kenteken);
    const plate = label ? plateKey(label) : "";
    if (!/^[A-Z0-9]{4,10}$/.test(plate)) continue;
    byPlate.set(plate, { plate, label: label!, data: readData(r) });
  }
  if (byPlate.size === 0) throw new RdwFormatError("no plates");
  return [...byPlate.values()];
}

/** Words of four letters or more in mixed case; short words and codes (MAN, DAF, TGL, XF 480) stay as they are. */
function tidy(name: string): string {
  return name
    .split(" ")
    .map((word) =>
      word
        .split("-")
        .map((w) => {
          if (!/^[A-Z]{4,}$/.test(w)) return w;
          if (/^E(SPRINTER|TRANSIT|CRAFTER|VITO|DUCATO|MASTER|DELIVER|EXPERT|JUMPY|SCUDO|VIVARO|MOVANO|BOXER|JUMPER)$/.test(w))
            return `e${w[1]}${w.slice(2).toLowerCase()}`;
          return w[0] + w.slice(1).toLowerCase();
        })
        .join("-"),
    )
    .join(" ");
}

const MAKES: Record<string, string> = { STREETSCOOTER: "StreetScooter", CITROEN: "Citroën" };

/** "MERCEDES-BENZ" → "Mercedes-Benz", as makes are kept on the Fleet page. */
export function tidyMake(make: string): string {
  return MAKES[make.toUpperCase()] ?? tidy(make);
}

/** "FIAT DUCATO" (make FIAT) → "Ducato"; "ESPRINTER" → "eSprinter". */
export function tidyModel(model: string, make: string | null): string {
  const m = make && model.toUpperCase().startsWith(`${make.toUpperCase()} `) ? model.slice(make.length + 1) : model;
  return tidy(m.trim());
}

/** The Fleet page's own vehicle class for an RDW body; only used when a vehicle has none yet. */
function vehicleClass(d: RdwData): string | null {
  const body = d.body?.toLowerCase() ?? "";
  if (body === "bestelwagen") return "Van";
  if (body === "vrachtwagen") return d.category === "N1" ? "Van" : "Box truck";
  if (d.category?.startsWith("M1")) return "Car";
  return d.category || body ? "Other" : null;
}

/** What to set on a vehicle for one plate of an export. */
export function toUpdate(r: RdwRecord): RdwUpdate {
  const d = r.data;
  const make = d?.make ? tidyMake(d.make) : null;
  return {
    plate: r.plate,
    rdw: d,
    make,
    model: d?.model ? tidyModel(d.model, d.make) : null,
    apk_expires_on: d?.apkUntil ?? null,
    first_registered_on: d?.firstAdmission ?? null,
    build_year: d?.firstAdmission ? Number(d.firstAdmission.slice(0, 4)) : null,
    length_m: d?.lengthCm ? Math.round(d.lengthCm) / 100 : null,
    vehicle_class: d ? vehicleClass(d) : null,
  };
}

/** True for vehicles that drive on electricity only. */
export function isElectric(d: RdwData | null): boolean {
  return d?.fuel?.toLowerCase() === "elektriciteit" || d?.emissionCode === "Z";
}

/**
 * A stored plate with the dashes of a Dutch plate: "VFJ32D" → "VFJ-32-D",
 * "V13PTS" → "V-13-PTS", "VDB14R" → "VDB-14-R". Groups split where letters
 * and digits change; a group of four is halved ("VR6200" style plates).
 */
export function plateLabel(plate: string): string {
  const groups = plate.match(/[A-Z]+|\d+/g) ?? [plate];
  if (groups.length === 2) {
    const i = groups.findIndex((g) => g.length === 4);
    if (i >= 0) groups.splice(i, 1, groups[i].slice(0, 2), groups[i].slice(2));
  }
  return groups.length === 3 && plate.length === 6 ? groups.join("-") : plate;
}
