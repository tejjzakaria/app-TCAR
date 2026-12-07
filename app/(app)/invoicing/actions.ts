"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { getT } from "@/lib/i18n/server";
import { ExtractionError, extractStatement, type ExtractedStatement } from "@/lib/statements/extract";
import { requireUser } from "@/lib/supabase/server";

export type ActionResult = { ok: true } | { ok: false; error: string };
export type ImportResult = { ok: true; id: string } | { ok: false; error: string };
export type DriverAssignment = { routeId: string; driverId: string | null };
/**
 * The driver's share per unit for one kind of line (description + partner unit price).
 * routeId null: the statement's standard share; a route: that route's own rate. A null rate removes it.
 */
export type ShareSetting = { routeId: string | null; description: string; unitPrice: number | null; rate: number | null };

const BUCKET = "partner-statements";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = /^\d{4}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/i;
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

/**
 * Reads an uploaded partner statement PDF with OpenAI and saves the routes and
 * lines. The browser uploads the file to Storage first and passes its path.
 */
export async function importStatement(path: string, fileName: string): Promise<ImportResult> {
  const { supabase } = await requireUser();
  const t = (await getT("invoicing")).actions;
  if (typeof path !== "string" || !PATH.test(path)) return { ok: false, error: t.invalidUpload };
  const name = typeof fileName === "string" && fileName.trim() ? fileName.trim().slice(0, 200) : "statement.pdf";

  const storage = supabase.storage.from(BUCKET);
  const discard = () => storage.remove([path]);

  const { data: file, error: dlError } = await storage.download(path);
  if (dlError || !file) return { ok: false, error: t.fileNotFound };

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

/** Saves route drivers, standard shares and route rates; the database works out each route's driver pay from them. */
export async function saveStatement(statementId: string, drivers: DriverAssignment[], shares: ShareSetting[]): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const t = (await getT("invoicing")).actions;
  if (typeof statementId !== "string" || !UUID.test(statementId)) return { ok: false, error: t.invalidStatement };
  if (!Array.isArray(drivers) || !Array.isArray(shares) || drivers.length + shares.length === 0 || drivers.length + shares.length > 1000) {
    return { ok: false, error: t.nothingToSave };
  }

  const driverRows = [];
  for (const a of drivers) {
    if (!a || typeof a.routeId !== "string" || !UUID.test(a.routeId)) return { ok: false, error: t.invalidRoute };
    if (a.driverId !== null && (typeof a.driverId !== "string" || !UUID.test(a.driverId))) return { ok: false, error: t.invalidDriver };
    driverRows.push({ route_id: a.routeId, driver_id: a.driverId });
  }
  const shareRows = [];
  for (const s of shares) {
    if (!s || typeof s.description !== "string" || s.description.length === 0 || s.description.length > 500) {
      return { ok: false, error: t.nothingToSave };
    }
    if (s.unitPrice !== null && (typeof s.unitPrice !== "number" || !Number.isFinite(s.unitPrice)))
      return { ok: false, error: t.nothingToSave };
    if (s.routeId !== null && (typeof s.routeId !== "string" || !UUID.test(s.routeId))) return { ok: false, error: t.invalidRoute };
    if (s.rate !== null && (typeof s.rate !== "number" || !Number.isFinite(s.rate) || s.rate < 0 || s.rate > 100_000)) {
      return { ok: false, error: t.payPositive };
    }
    // Shares keep up to four decimals, like the partner's unit prices.
    shareRows.push({
      route_id: s.routeId,
      description: s.description,
      unit_price: s.unitPrice,
      driver_rate: s.rate === null ? null : Math.round(s.rate * 10_000) / 10_000,
    });
  }

  const { error } = await supabase.rpc("save_partner_statement", { statement: statementId, drivers: driverRows, rates: shareRows });
  if (error) {
    if (error.code === "42501") return { ok: false, error: t.notAllowedPay };
    if (error.code === "23514") return { ok: false, error: t.negativePay };
    if (error.code === "P0002") return { ok: false, error: t.notFound };
    console.error("Saving statement shares failed", error);
    return { ok: false, error: t.couldNotSavePay };
  }

  revalidatePath("/invoicing");
  return { ok: true };
}

export type CostsInput = { driverId: string; vanRent: number; fuel: number; fines: number; advance: number };

/**
 * Saves van rent, fuel, fines and advance for drivers on a statement (what
 * comes off their pay before their invoice). Only drivers with a route on the
 * statement; amounts in euros, 0 to 100,000, two decimals.
 */
export async function saveDriverCosts(statementId: string, rows: CostsInput[]): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const t = (await getT("invoicing")).actions;
  if (typeof statementId !== "string" || !UUID.test(statementId)) return { ok: false, error: t.invalidStatement };
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 500) return { ok: false, error: t.nothingToSave };

  const amount = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100_000 && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
  for (const r of rows) {
    if (!r || typeof r.driverId !== "string" || !UUID.test(r.driverId)) return { ok: false, error: t.invalidDriver };
    if (![r.vanRent, r.fuel, r.fines, r.advance].every(amount)) return { ok: false, error: t.badCost };
  }

  // Only drivers who drive a route on this statement.
  const { data: routes, error: readError } = await supabase
    .from("partner_statement_routes")
    .select("driver_id")
    .eq("statement_id", statementId)
    .not("driver_id", "is", null);
  if (readError) return { ok: false, error: t.couldNotSaveCosts };
  const onStatement = new Set((routes ?? []).map((r) => r.driver_id as string));
  if (rows.some((r) => !onStatement.has(r.driverId))) return { ok: false, error: t.driverNotOnStatement };

  const { error } = await supabase.from("partner_statement_driver_costs").upsert(
    rows.map((r) => ({
      statement_id: statementId,
      driver_id: r.driverId,
      van_rent: r.vanRent,
      fuel: r.fuel,
      fines: r.fines,
      advance: r.advance,
    })),
    { onConflict: "statement_id,driver_id" },
  );
  if (error) {
    if (error.code === "42501") return { ok: false, error: t.notAllowedCosts };
    if (error.code === "23503") return { ok: false, error: t.notFound };
    console.error("Saving driver costs failed", error);
    return { ok: false, error: t.couldNotSaveCosts };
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
