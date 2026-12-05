"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { ExtractionError, extractStatement, type ExtractedStatement } from "@/lib/statements/extract";
import { requireUser } from "@/lib/supabase/server";

export type ActionResult = { ok: true } | { ok: false; error: string };
export type ImportResult = { ok: true; id: string } | { ok: false; error: string };
export type PayAssignment = { routeId: string; driverId: string | null; pay: number | null };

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
  if (typeof path !== "string" || !PATH.test(path)) return { ok: false, error: "Invalid upload." };
  const name = typeof fileName === "string" && fileName.trim() ? fileName.trim().slice(0, 200) : "statement.pdf";

  const storage = supabase.storage.from(BUCKET);
  const discard = () => storage.remove([path]);

  const { data: file, error: dlError } = await storage.download(path);
  if (dlError || !file) return { ok: false, error: "The uploaded file could not be found. Upload it again." };

  let extracted: ExtractedStatement;
  let model: string;
  try {
    ({ data: extracted, model } = await extractStatement(Buffer.from(await file.arrayBuffer())));
  } catch (error) {
    await discard();
    if (error instanceof ExtractionError) return { ok: false, error: error.message };
    console.error("Statement extraction failed", error);
    return { ok: false, error: "The document could not be read. Try again." };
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
    return { ok: false, error: "The statement was read but could not be saved. Try again." };
  }

  revalidatePath("/invoicing");
  return { ok: true, id };
}

/** Saves the driver and pay for some routes of a statement. */
export async function saveStatementPay(statementId: string, assignments: PayAssignment[]): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (typeof statementId !== "string" || !UUID.test(statementId)) return { ok: false, error: "Invalid statement." };
  if (!Array.isArray(assignments) || assignments.length === 0 || assignments.length > 500) return { ok: false, error: "Nothing to save." };

  const rows = [];
  for (const a of assignments) {
    if (!a || typeof a.routeId !== "string" || !UUID.test(a.routeId)) return { ok: false, error: "Invalid route." };
    if (a.driverId !== null && (typeof a.driverId !== "string" || !UUID.test(a.driverId))) return { ok: false, error: "Invalid driver." };
    if (a.pay !== null && (typeof a.pay !== "number" || !Number.isFinite(a.pay) || a.pay < 0 || a.pay > 1_000_000)) {
      return { ok: false, error: "Pay must be a positive amount." };
    }
    rows.push({ route_id: a.routeId, driver_id: a.driverId, driver_pay: a.pay === null ? null : cents(a.pay) });
  }

  const { error } = await supabase.rpc("save_partner_statement_pay", { statement: statementId, assignments: rows });
  if (error) return { ok: false, error: "Could not save driver pay. Try again." };

  revalidatePath("/invoicing");
  return { ok: true };
}

/** Deletes a statement, its routes and lines, and the stored PDF. */
export async function deleteStatement(statementId: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (typeof statementId !== "string" || !UUID.test(statementId)) return { ok: false, error: "Invalid statement." };

  const { data, error } = await supabase.from("partner_statements").delete().eq("id", statementId).select("file_path");
  if (error) return { ok: false, error: "Could not delete the statement. Try again." };
  if (!data || data.length === 0) return { ok: false, error: "Statement not found." };
  await supabase.storage.from(BUCKET).remove([data[0].file_path as string]);

  revalidatePath("/invoicing");
  return { ok: true };
}
