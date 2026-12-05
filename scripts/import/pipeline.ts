/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { join } from "node:path";
import { encryptPii } from "../../lib/crypto/pii-core.ts";
import { Import } from "./context.ts";
import { finalize, type Employment, type Scope } from "./finalize.ts";
import { readFedexCompliance, readFuelCards, readUniforms, readVehicles } from "./sources/assets.ts";
import { readEmployees } from "./sources/employees.ts";
import { readBank, readCharges, readLeave } from "./sources/money.ts";
import { readOffboards, readPayroll, readRoster } from "./sources/staff.ts";
import { readFedex, readKenjo, readShiftbase, readTransmission } from "./sources/work.ts";
import { Workbook } from "./xlsx.ts";

/** Reads every sheet and returns the rows to write; touches no database. */

export const FILE_NAMES = {
  adp: "ADP_Kenjo 12-2026-1.xlsm",
  fedex: "Final_Fedex_totaal weekeinde 13-11-2026.xlsx",
  transmission: "Transmission Facturen.xlsx",
};

export function buildImport(
  dataDir: string,
  today: string,
  scope: Scope,
): { ctx: Import; result: { employment: Map<Employment, number>; dropped: number } } {
  const adp = new Workbook(join(dataDir, FILE_NAMES.adp));
  const fedex = new Workbook(join(dataDir, FILE_NAMES.fedex));
  const transmission = new Workbook(join(dataDir, FILE_NAMES.transmission));

  const ctx = new Import(today, join(dataDir, "import", "matches.csv"));
  // Order matters: people first, then what says who works where, then the
  // sheets that name people by first name only (matched within a partner).
  readEmployees(ctx, adp, encryptPii);
  readPayroll(ctx, adp);
  readOffboards(ctx, adp);
  readShiftbase(ctx, fedex);
  readKenjo(ctx, adp);
  readFedex(ctx, fedex);
  readTransmission(ctx, transmission);
  readFedexCompliance(ctx, fedex);
  readVehicles(ctx, adp, fedex);
  readRoster(ctx, adp);
  readFuelCards(ctx, adp);
  readUniforms(ctx, adp, fedex);
  readCharges(ctx, adp);
  readBank(ctx, fedex);
  readLeave(ctx, adp);
  return { ctx, result: finalize(ctx, scope) };
}
