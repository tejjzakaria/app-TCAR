"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { getT } from "@/lib/i18n/server";
import { ExtractionError, extractStatement, type ExtractedStatement } from "@/lib/statements/extract";
import { readFedexExport } from "@/lib/statements/fedex";
import { readFirstSheet, XlsxError } from "@/lib/statements/xlsx";
import { requireUser } from "@/lib/supabase/server";

export type ActionResult = { ok: true } | { ok: false; error: string };
export type ImportResult = { ok: true; id: string } | { ok: false; error: string };
export type DriverAssignment = { routeId: string; driverId: string | null };
/** Who drove one day of a route, where not the route's driver (null: the route's driver). */
export type DayAssignment = { routeId: string; date: string; driverId: string | null };

const BUCKET = "partner-statements";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = /^\d{4}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|xlsx)$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const cents = (n: number) => Math.round(n * 100) / 100;
const isoOrNull = (v: string | null) => (v && DATE.test(v) ? v : null);
const normal = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The known partner whose name appears in the printed partner name, if any. */
function matchPartner(printed: string, partners: { id: string; name: string }[]) {
  const p = normal(printed);
  return partners.find((x) => p.includes(normal(x.name)) || p.includes(normal(x.id)))?.id ?? null;
}

/**
 * One entry per route or tour code, even when the document lists the same code
 * in several blocks (per day, per week, per page). A merged route has no single
 * printed subtotal.
 */
function mergeRoutes(routes: ExtractedStatement["routes"]) {
  const byCode = new Map<string, ExtractedStatement["routes"][number]>();
  for (const r of routes) {
    const code = r.code.trim() || "—";
    const key = code.toLowerCase();
    const seen = byCode.get(key);
    if (seen) byCode.set(key, { ...seen, label: seen.label ?? r.label, printed_subtotal: null, lines: [...seen.lines, ...r.lines] });
    else byCode.set(key, { ...r, code });
  }
  return Array.from(byCode.values());
}

/** A partner's Excel export as a statement to save; null when it is no export we know. */
function fromExcel(file: Buffer, partners: { id: string; name: string }[]) {
  const fedex = readFedexExport(readFirstSheet(file));
  if (!fedex) return null;
  return {
    partner_id: matchPartner("FedEx", partners),
    partner_name: "FedEx",
    invoice_number: null,
    invoice_date: null,
    period_start: fedex.periodStart,
    period_end: fedex.periodEnd,
    currency: "EUR",
    group_label: "Route",
    total_excl_vat: null,
    vat_rate: null,
    vat_amount: null,
    total_incl_vat: null,
    notes: null,
    model: "fedex-export",
    routes: fedex.routes,
  };
}

/**
 * Reads an uploaded partner statement and saves the routes and lines: a PDF
 * with OpenAI, a partner's Excel export (FedEx's package list) as it is. The
 * browser uploads the file to Storage first and passes its path.
 */
export async function importStatement(path: string, fileName: string): Promise<ImportResult> {
  const { supabase } = await requireUser();
  const t = (await getT("invoicing")).actions;
  if (typeof path !== "string" || !PATH.test(path)) return { ok: false, error: t.invalidUpload };
  const excel = path.toLowerCase().endsWith(".xlsx");
  const name = typeof fileName === "string" && fileName.trim() ? fileName.trim().slice(0, 200) : excel ? "statement.xlsx" : "statement.pdf";

  const storage = supabase.storage.from(BUCKET);
  const discard = () => storage.remove([path]);

  const { data: file, error: dlError } = await storage.download(path);
  if (dlError || !file) return { ok: false, error: t.fileNotFound };

  if (excel) {
    const { data: partners } = await supabase.from("partners").select("id, name");
    let read: ReturnType<typeof fromExcel>;
    try {
      read = fromExcel(Buffer.from(await file.arrayBuffer()), partners ?? []);
    } catch (error) {
      if (!(error instanceof XlsxError)) console.error("Reading statement export failed", error);
      read = null;
    }
    if (!read) {
      await discard();
      return { ok: false, error: t.unknownExport };
    }
    const { data: id, error } = await supabase.rpc("import_partner_statement", {
      payload: { ...read, file_path: path, file_name: name },
    });
    if (error || typeof id !== "string") {
      await discard();
      console.error("Saving statement failed", error);
      return { ok: false, error: t.notSaved };
    }
    revalidatePath("/invoicing");
    return { ok: true, id };
  }

  let extracted: ExtractedStatement;
  let model: string;
  try {
    ({ data: extracted, model } = await extractStatement(Buffer.from(await file.arrayBuffer())));
  } catch (error) {
    await discard();
    if (error instanceof ExtractionError) return { ok: false, error: error.message };
    console.error("Statement extraction failed", error);
    return { ok: false, error: t.unreadable };
  }

  const { data: partners } = await supabase.from("partners").select("id, name");
  const payload = {
    partner_id: matchPartner(extracted.partner_name, partners ?? []),
    partner_name: extracted.partner_name,
    invoice_number: extracted.invoice_number,
    invoice_date: isoOrNull(extracted.invoice_date),
    period_start: isoOrNull(extracted.period_start),
    period_end: isoOrNull(extracted.period_end),
    currency: (extracted.currency || "EUR").toUpperCase().slice(0, 3),
    group_label: extracted.group_label.trim().slice(0, 40) || "Route",
    total_excl_vat: extracted.total_excl_vat,
    vat_rate: extracted.vat_rate,
    vat_amount: extracted.vat_amount,
    total_incl_vat: extracted.total_incl_vat,
    notes: extracted.notes,
    file_path: path,
    file_name: name,
    model,
    routes: mergeRoutes(extracted.routes).map((r) => ({
      code: r.code,
      label: r.label,
      printed_subtotal: r.printed_subtotal,
      amount: cents(r.lines.reduce((t, l) => t + l.amount, 0)),
      lines: r.lines.map((l) => ({ ...l, date: isoOrNull(l.date) })),
    })),
  };

  const { data: id, error } = await supabase.rpc("import_partner_statement", { payload });
  if (error || typeof id !== "string") {
    await discard();
    console.error("Saving statement failed", error);
    return { ok: false, error: t.notSaved };
  }

  revalidatePath("/invoicing");
  return { ok: true, id };
}

/** Saves who drove each route, and who drove the days someone else drove. */
export async function saveStatement(statementId: string, drivers: DriverAssignment[], days: DayAssignment[] = []): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const t = (await getT("invoicing")).actions;
  if (typeof statementId !== "string" || !UUID.test(statementId)) return { ok: false, error: t.invalidStatement };
  if (!Array.isArray(drivers) || !Array.isArray(days) || drivers.length + days.length === 0 || drivers.length + days.length > 5000)
    return { ok: false, error: t.nothingToSave };

  const driverRows = [];
  for (const a of drivers) {
    if (!a || typeof a.routeId !== "string" || !UUID.test(a.routeId)) return { ok: false, error: t.invalidRoute };
    if (a.driverId !== null && (typeof a.driverId !== "string" || !UUID.test(a.driverId))) return { ok: false, error: t.invalidDriver };
    driverRows.push({ route_id: a.routeId, driver_id: a.driverId });
  }
  const dayRows = [];
  for (const a of days) {
    if (!a || typeof a.routeId !== "string" || !UUID.test(a.routeId)) return { ok: false, error: t.invalidRoute };
    if (typeof a.date !== "string" || !DATE.test(a.date)) return { ok: false, error: t.invalidRoute };
    if (a.driverId !== null && (typeof a.driverId !== "string" || !UUID.test(a.driverId))) return { ok: false, error: t.invalidDriver };
    dayRows.push({ route_id: a.routeId, date: a.date, driver_id: a.driverId });
  }

  let { error } = await supabase.rpc("save_statement_drivers", { statement: statementId, drivers: driverRows, days: dayRows });
  // A database without drivers per day yet: route drivers only.
  if (error && (error.code === "PGRST202" || error.code === "42883") && dayRows.length === 0)
    ({ error } = await supabase.rpc("save_partner_statement", { statement: statementId, drivers: driverRows, rates: [] }));
  if (error) {
    if (error.code === "42501") return { ok: false, error: t.notAllowedDrivers };
    if (error.code === "P0002") return { ok: false, error: t.notFound };
    console.error("Saving statement drivers failed", error);
    return { ok: false, error: t.couldNotSaveDrivers };
  }

  revalidatePath("/invoicing");
  return { ok: true };
}

/** Deletes a statement, its routes and lines, and the stored PDF. */
export async function deleteStatement(statementId: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const t = (await getT("invoicing")).actions;
  if (typeof statementId !== "string" || !UUID.test(statementId)) return { ok: false, error: t.invalidStatement };

  const { data, error } = await supabase.from("partner_statements").delete().eq("id", statementId).select("file_path");
  if (error) return { ok: false, error: t.couldNotDelete };
  if (!data || data.length === 0) return { ok: false, error: t.notFound };
  await supabase.storage.from(BUCKET).remove([data[0].file_path as string]);

  revalidatePath("/invoicing");
  return { ok: true };
}
