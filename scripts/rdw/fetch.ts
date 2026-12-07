/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { plateKey, plateLabel } from "../../lib/fleet/rdw.ts";

/**
 * Looks up plates in the RDW register (RDW Open Data, opendata.rdw.nl, free
 * and public) and writes two files:
 *
 *   npm run rdw:fetch -- --plates=<plates.json|plates.txt> [--out=rdw-vehicles]
 *
 *   <out>.json          everything the RDW publishes per plate: vehicle,
 *                       fuel, body, body details, axles
 *   <out>-summary.json  one flat entry per plate, for Fleet → RDW import
 *
 * The plates file is a JSON list (["VFJ32D", ...] or [["VFJ32D", "Active"], ...])
 * or plain text with one plate per line. Dashes are optional. Reads nothing
 * from the database and writes nothing to it.
 */

const API = "https://opendata.rdw.nl/resource";
const DATASETS = {
  voertuig: "m9d7-ebf2",
  brandstof: "8ys7-d773",
  carrosserie: "vezc-m2t6",
  carrosserie_specificatie: "jhie-znh9",
  assen: "3huj-srit",
} as const;
/** Plates per request: the query stays well under URL limits. */
const BATCH = 50;

type Row = Record<string, string>;

function option(name: string): string | undefined {
  const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
  return arg?.slice(name.length + 3);
}

function readPlates(file: string): string[] {
  if (!existsSync(file))
    throw new Error(`No plates file at ${file}. Make one with a plate on each line (dashes optional), then run this again.`);
  const text = readFileSync(file, "utf8");
  let list: unknown[];
  try {
    const json = JSON.parse(text);
    list = Array.isArray(json) ? json : [];
  } catch {
    list = text.split(/\r?\n/);
  }
  const plates = list
    .map((p) => (Array.isArray(p) ? p[0] : p))
    .filter((p): p is string => typeof p === "string")
    .map(plateKey)
    .filter((p) => /^[A-Z0-9]{4,10}$/.test(p));
  return [...new Set(plates)].sort();
}

async function get(dataset: string, plates: string[]): Promise<Row[]> {
  const where = `kenteken in(${plates.map((p) => `'${p}'`).join(",")})`;
  const url = `${API}/${dataset}.json?$where=${encodeURIComponent(where)}&$limit=50000`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (res.ok) return (await res.json()) as Row[];
    if (attempt >= 4) throw new Error(`RDW ${dataset}: HTTP ${res.status}`);
    await new Promise((r) => setTimeout(r, 1000 * attempt));
  }
}

const n = (v: string | undefined): number | null => {
  if (v === undefined || v === "") return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};
const s = (v: string | undefined): string | null => (v && v !== "N.v.t." && v !== "Niet geregistreerd" ? v : null);
const bySeq = (key: string) => (a: Row, b: Row) => Number(a[key] ?? 0) - Number(b[key] ?? 0);

/** One flat entry, with the column names Fleet → RDW import reads. */
function summary(label: string, v: Row | undefined, fuels: Row[], bodies: Row[], axles: Row[]) {
  const f1 = fuels[0] ?? {};
  const pick = (key: string) => fuels.map((f) => f[key]).find((x) => x !== undefined && x !== "");
  const fuel = fuels.map((f) => f.brandstof_omschrijving).filter(Boolean);
  return {
    Kenteken: label,
    Voertuigcategorie: s(v?.europese_voertuigcategorie),
    Voertuigsoort: s(v?.voertuigsoort),
    Carrosserietype: s(bodies[0]?.type_carrosserie_europese_omschrijving),
    Inrichting: s(v?.inrichting),
    Merk: s(v?.merk),
    Handelsbenaming: s(v?.handelsbenaming),
    Kleur: s(v?.eerste_kleur),
    "Vervaldatum APK": s(v?.vervaldatum_apk_dt?.slice(0, 10) ?? v?.vervaldatum_apk),
    "Datum eerste toelating": s(v?.datum_eerste_toelating_dt?.slice(0, 10) ?? v?.datum_eerste_toelating),
    "Datum laatste tenaamstelling": s(v?.datum_tenaamstelling_dt?.slice(0, 10) ?? v?.datum_tenaamstelling),
    "Voldoet aan WAM": s(v?.wam_verzekerd),
    "Openstaande terugroepactie": s(v?.openstaande_terugroepactie_indicator),
    Tellerstandoordeel: s(v?.tellerstandoordeel),
    Brandstof: fuel.length ? fuel.join(" / ") : null,
    "Emissieklasse diesel": s(f1.emissiecode_omschrijving),
    "Aantal cilinders": n(v?.aantal_cilinders),
    Cilinderinhoud: n(v?.cilinderinhoud),
    "Vermogen (kW)": n(pick("nettomaximumvermogen") ?? pick("netto_max_vermogen_elektrisch")),
    "Brandstofverbruik WLTP": n(pick("brandstof_verbruik_gecombineerd_wltp")),
    "CO2-uitstoot WLTP": n(pick("emissie_co2_gecombineerd_wltp")),
    "Elektrisch verbruik NEDC": n(pick("elektriciteitsverbruik_volledig_elektrisch")),
    "Elektrisch verbruik WLTP": n(pick("elektrisch_verbruik_enkel_elektrisch_wltp")),
    "Elektrische actieradius NEDC": n(pick("actieradius")),
    "Elektrische actieradius WLTP": n(pick("actie_radius_enkel_elektrisch_wltp")),
    "Uitstoot deeltjes (licht)": n(pick("uitstoot_deeltjes_licht")),
    "Milieuklasse EG": s(pick("milieuklasse_eg_goedkeuring_licht") ?? pick("milieuklasse_eg_goedkeuring_zwaar")),
    Emissieklasse: s(pick("uitlaatemissieniveau")),
    "Aantal zitplaatsen": n(v?.aantal_zitplaatsen),
    Laadvermogen: n(v?.laadvermogen),
    "Massa ledig voertuig": n(v?.massa_ledig_voertuig),
    "Toegestane maximum massa": n(v?.toegestane_maximum_massa_voertuig),
    "Maximum massa samenstelling": n(v?.maximum_massa_samenstelling),
    Lengte: n(v?.lengte),
    Breedte: n(v?.breedte),
    "Aantal assen": n(axles[0]?.aantal_assen) ?? (axles.length || null),
    "Aantal wielen": n(v?.aantal_wielen),
    Wielbasis: n(v?.wielbasis),
    "Bruto BPM": n(v?.bruto_bpm),
    Catalogusprijs: n(v?.catalogusprijs),
  };
}

async function main() {
  const file = option("plates");
  if (!file) {
    console.error("Usage: npm run rdw:fetch -- --plates=<plates.json|plates.txt> [--out=rdw-vehicles]");
    process.exit(1);
  }
  const out = option("out") ?? "rdw-vehicles";
  const plates = readPlates(file);
  if (plates.length === 0) throw new Error(`No plates in ${file}`);
  console.log(`Looking up ${plates.length} plates at RDW Open Data…`);

  const rows: Record<keyof typeof DATASETS, Row[]> = {
    voertuig: [],
    brandstof: [],
    carrosserie: [],
    carrosserie_specificatie: [],
    assen: [],
  };
  for (let i = 0; i < plates.length; i += BATCH) {
    const batch = plates.slice(i, i + BATCH);
    for (const [key, dataset] of Object.entries(DATASETS) as [keyof typeof DATASETS, string][]) {
      rows[key].push(...(await get(dataset, batch)));
    }
    console.log(`  ${Math.min(i + BATCH, plates.length)} of ${plates.length}`);
  }
  const of = (key: keyof typeof DATASETS, plate: string, seq: string) =>
    rows[key]
      .filter((r) => r.kenteken === plate)
      .map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "kenteken")) as Row)
      .sort(bySeq(seq));

  const vehicles = plates.map((plate) => {
    const v = rows.voertuig.find((r) => r.kenteken === plate);
    const voertuig = v
      ? (Object.fromEntries(Object.entries(v).filter(([k]) => k !== "kenteken" && !k.startsWith("api_") && !k.endsWith("_dt"))) as Row)
      : null;
    return {
      kenteken: plateLabel(plate),
      kenteken_rdw: plate,
      gevonden: Boolean(v),
      voertuig,
      brandstof: of("brandstof", plate, "brandstof_volgnummer"),
      carrosserie: of("carrosserie", plate, "carrosserie_volgnummer"),
      carrosserie_specificatie: of("carrosserie_specificatie", plate, "carrosserie_volgnummer"),
      assen: of("assen", plate, "as_nummer"),
      _v: v,
    };
  });

  const missing = vehicles.filter((v) => !v.gevonden).map((v) => v.kenteken);
  writeFileSync(
    `${out}.json`,
    `${JSON.stringify(
      {
        bron: "RDW Open Data (opendata.rdw.nl)",
        opgehaald_op: new Date().toISOString(),
        aantal_kentekens: plates.length,
        aantal_gevonden: plates.length - missing.length,
        niet_gevonden: missing,
        voertuigen: vehicles.map((v) => Object.fromEntries(Object.entries(v).filter(([k]) => k !== "_v"))),
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    `${out}-summary.json`,
    `${JSON.stringify(
      vehicles.map((v) => summary(v.kenteken, v._v, v.brandstof, v.carrosserie, v.assen)),
      null,
      2,
    )}\n`,
  );
  console.log(
    `Found ${plates.length - missing.length} of ${plates.length}.${missing.length ? ` Not in the RDW: ${missing.join(", ")}.` : ""}`,
  );
  console.log(`Wrote ${out}.json and ${out}-summary.json.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
