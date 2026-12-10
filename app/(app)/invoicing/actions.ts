"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { getT } from "@/lib/i18n/server";
import { ExtractionError, extractStatement, type ExtractedStatement } from "@/lib/statements/extract";
import { assignDrivers, assignFedexDays, saveAssigned } from "@/lib/statements/assign";
import { DPD_INSTRUCTIONS, readDpdDaily, type DpdDay } from "@/lib/statements/dpd";
import {
  combineFedex,
  fedexDays,
  fedexMonth,
  mergeFedexExports,
  mergeStopActivity,
  PIVOT_SHEET,
  readFedexExport,
  readPivotMerge,
  readStopActivity,
  type FedexCoverage,
  type FedexDrivers,
  type FedexExport,
  type StopActivity,
} from "@/lib/statements/fedex";
import { mainDriver, nameKey, readMatching } from "@/lib/statements/matching";
import { readerFor } from "@/lib/statements/readers";
import { openXlsx, readFirstSheet, XlsxError } from "@/lib/statements/xlsx";
import { requireUser } from "@/lib/supabase/server";

export type ActionResult = { ok: true } | { ok: false; error: string };
export type ImportResult = { ok: true; id: string } | { ok: false; error: string };
export type DriverAssignment = { routeId: string; driverId: string | null };
/** Who drove one day of a route, where not the route's driver (null: the route's driver). */
export type DayAssignment = { routeId: string; date: string; driverId: string | null };
/** Which driver a name in the partner's daily report is, on one route (null: no one). */
export type PersonAssignment = { routeId: string; name: string; driverId: string | null };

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

/** FedEx's files as a statement to save. */
function fromFedex(fedex: FedexExport, partners: { id: string; name: string }[]) {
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

/** Most Excel files in one FedEx import: a package export plus a Stop Activity Report per day of the period. */
const MAX_FILES = 70;

/**
 * What the upload says besides the file: the partner chosen, that partner's
 * daily report (DPD), and more Excel files read with it (FedEx's Stop Activity
 * Reports, or its package export when the first file is a report).
 */
export type ImportOptions = {
  partnerId?: string | null;
  dailyPath?: string | null;
  dailyName?: string | null;
  extraPaths?: string[] | null;
  extraNames?: string[] | null;
};

/**
 * Reads an uploaded partner statement and saves the routes and lines: a PDF
 * with OpenAI (with the partner's own instructions when it has a reader), a
 * partner's Excel export (FedEx's package list) as it is. With the partner's
 * daily report (DPD), each route's drivers are matched from it; routes it does
 * not have get the driver planned on them, else last month's. The browser
 * uploads the files to Storage first and passes their paths.
 */
export async function importStatement(path: string, fileName: string, options: ImportOptions = {}): Promise<ImportResult> {
  const { supabase } = await requireUser();
  const t = (await getT("invoicing")).actions;
  if (typeof path !== "string" || !PATH.test(path)) return { ok: false, error: t.invalidUpload };
  const dailyPath = typeof options.dailyPath === "string" && options.dailyPath ? options.dailyPath : null;
  if (dailyPath && (!PATH.test(dailyPath) || !dailyPath.toLowerCase().endsWith(".xlsx"))) return { ok: false, error: t.invalidUpload };
  const excel = path.toLowerCase().endsWith(".xlsx");
  const name = typeof fileName === "string" && fileName.trim() ? fileName.trim().slice(0, 200) : excel ? "statement.xlsx" : "statement.pdf";
  const dailyName =
    dailyPath && typeof options.dailyName === "string" && options.dailyName.trim() ? options.dailyName.trim().slice(0, 200) : "daily.xlsx";
  const extraPaths = Array.isArray(options.extraPaths) ? options.extraPaths : [];
  if (
    extraPaths.length > MAX_FILES - 1 ||
    extraPaths.some((p) => typeof p !== "string" || !PATH.test(p) || !p.toLowerCase().endsWith(".xlsx"))
  )
    return { ok: false, error: t.invalidUpload };
  if (extraPaths.length && !excel) return { ok: false, error: t.invalidUpload };
  const extraNames = extraPaths.map((_, i) => {
    const n = Array.isArray(options.extraNames) ? options.extraNames[i] : null;
    return typeof n === "string" && n.trim() ? n.trim().slice(0, 200) : `file-${i + 2}.xlsx`;
  });

  const storage = supabase.storage.from(BUCKET);
  const uploaded = [path, ...(dailyPath ? [dailyPath] : []), ...extraPaths];
  const discard = () => storage.remove(uploaded);

  const { data: partners } = await supabase.from("partners").select("id, name");
  const chosen =
    typeof options.partnerId === "string" && options.partnerId ? ((partners ?? []).find((p) => p.id === options.partnerId) ?? null) : null;
  if (options.partnerId && !chosen) {
    await discard();
    return { ok: false, error: t.unknownPartner };
  }
  const reader = readerFor(chosen);

  const { data: file, error: dlError } = await storage.download(path);
  if (dlError || !file) {
    await discard();
    return { ok: false, error: t.fileNotFound };
  }

  // The partner's daily report: who drove which tour on which day.
  let daily: { days: DpdDay[]; fileName: string } | null = null;
  if (dailyPath) {
    const { data: dailyFile, error } = await storage.download(dailyPath);
    if (error || !dailyFile) {
      await discard();
      return { ok: false, error: t.fileNotFound };
    }
    let days: DpdDay[] | null = null;
    try {
      days = reader === "dpd" ? readDpdDaily(readFirstSheet(Buffer.from(await dailyFile.arrayBuffer()))) : null;
    } catch (error) {
      if (!(error instanceof XlsxError)) console.error("Reading daily report failed", error);
    }
    if (!days?.length) {
      await discard();
      return { ok: false, error: t.unknownDaily(chosen?.name ?? "") };
    }
    daily = { days, fileName: dailyName };
  }

  if (excel) {
    // Every Excel file is FedEx's package export, one of its Stop Activity Reports (one per day),
    // or the office's FedEx workbook, whose Pivot Merge says who drove each route each day.
    const files = [{ path, name, data: file }];
    for (const [i, p] of extraPaths.entries()) {
      const { data, error } = await storage.download(p);
      if (error || !data) {
        await discard();
        return { ok: false, error: t.fileNotFound };
      }
      files.push({ path: p, name: extraNames[i], data });
    }
    // FedEx settles in 4-week periods, so a month can take more than one package export.
    const exports: { fedex: FedexExport; path: string; name: string }[] = [];
    const reports: StopActivity[] = [];
    let workbook: { drivers: FedexDrivers; fileName: string; path: string } | null = null;
    for (const f of files) {
      let rows: string[][] | null = null;
      let pivot: FedexDrivers | null = null;
      let isWorkbook = false;
      try {
        const book = openXlsx(Buffer.from(await f.data.arrayBuffer()));
        isWorkbook = book.sheets.includes(PIVOT_SHEET);
        if (isWorkbook) pivot = readPivotMerge(book.rows(PIVOT_SHEET));
        else rows = book.rows();
      } catch (error) {
        if (!(error instanceof XlsxError)) console.error("Reading statement export failed", error);
      }
      if (isWorkbook) {
        if (!pivot) {
          await discard();
          return { ok: false, error: t.noPivotDrivers(f.name) };
        }
        if (workbook) {
          await discard();
          return { ok: false, error: t.twoWorkbooks };
        }
        workbook = { drivers: pivot, fileName: f.name, path: f.path };
        continue;
      }
      const asExport = rows ? readFedexExport(rows) : null;
      const asReport = !asExport && rows ? readStopActivity(rows) : null;
      if (asExport) exports.push({ fedex: asExport, path: f.path, name: f.name });
      else if (asReport) reports.push(asReport);
      else {
        await discard();
        return { ok: false, error: files.length > 1 ? t.unknownFile(f.name) : t.unknownExport };
      }
    }
    if (!exports.length && !reports.length) {
      await discard();
      return { ok: false, error: t.workbookOnly };
    }
    // One calendar month: the one most of the exports' and reports' days fall in.
    const merged = mergeFedexExports(exports.map((e) => e.fedex));
    const stops = reports.length ? mergeStopActivity(reports) : null;
    const month = fedexMonth(fedexDays(merged, stops));
    const combined = month ? combineFedex(merged, stops, month) : null;
    if (!combined) {
      await discard();
      return { ok: false, error: t.noStopsInPeriod };
    }
    const { fedex, coverage } = combined;
    // The statement keeps the package export with the most days in the month (else the first report); the rest was only read.
    const inMonth = (e: FedexExport) => e.routes.reduce((n, r) => n + r.details.days.filter((d) => d.date.startsWith(month!)).length, 0);
    const kept = [...exports].sort((a, b) => inMonth(b.fedex) - inMonth(a.fedex))[0] ?? files.find((f) => f.path !== workbook?.path)!;
    const read = fromFedex(fedex, partners ?? []);
    const { data: id, error } = await supabase.rpc("import_partner_statement", {
      payload: { ...read, partner_id: chosen?.id ?? read.partner_id, file_path: kept.path, file_name: kept.name },
    });
    if (error || typeof id !== "string") {
      await discard();
      console.error("Saving statement failed", error);
      return { ok: false, error: t.notSaved };
    }
    const counted = uploaded.filter((p) => p !== kept.path);
    if (counted.length) await storage.remove(counted);
    // Who drove each day, from the workbook, and what the month still lacks. The statement is saved already: when this fails, the drivers can still be set by hand.
    try {
      await saveFedexDrivers(supabase, id, chosen?.id ?? read.partner_id, workbook, coverage);
    } catch (error) {
      console.error("Setting FedEx drivers failed", error);
    }
    revalidatePath("/invoicing");
    return { ok: true, id };
  }

  let extracted: ExtractedStatement;
  let model: string;
  try {
    ({ data: extracted, model } = await extractStatement(
      Buffer.from(await file.arrayBuffer()),
      reader === "dpd" ? DPD_INSTRUCTIONS : undefined,
    ));
  } catch (error) {
    await discard();
    if (error instanceof ExtractionError) return { ok: false, error: error.message };
    console.error("Statement extraction failed", error);
    return { ok: false, error: t.unreadable };
  }

  const routes = mergeRoutes(extracted.routes);
  const payload = {
    partner_id: chosen?.id ?? matchPartner(extracted.partner_name, partners ?? []),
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
    routes: routes.map((r) => ({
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

  // Who drove each route. The statement is saved already: when this fails, the drivers can still be set by hand.
  if (reader) {
    try {
      const { routes: assigned, review } = await assignDrivers(
        supabase,
        { id, partnerId: payload.partner_id, periodStart: payload.period_start, periodEnd: payload.period_end },
        routes,
        daily,
      );
      await saveAssigned(supabase, id, assigned, daily ? review : null);
      if (dailyPath) {
        const res = await supabase
          .from("partner_statements")
          .update({ daily_file_path: dailyPath, daily_file_name: dailyName })
          .eq("id", id);
        if (res.error) await storage.remove([dailyPath]);
      }
    } catch (error) {
      console.error("Matching drivers failed", error);
    }
  } else if (dailyPath) await storage.remove([dailyPath]);

  revalidatePath("/invoicing");
  return { ok: true, id };
}

/**
 * FedEx: sets each day's driver from the workbook's Pivot Merge on a
 * statement just saved, and keeps what is left to check, with what the month
 * still lacks (no workbook: only that).
 */
async function saveFedexDrivers(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  statementId: string,
  partnerId: string | null,
  workbook: { drivers: FedexDrivers; fileName: string } | null,
  coverage: FedexCoverage,
) {
  if (!workbook) {
    const reviewed = await supabase
      .from("partner_statements")
      .update({ review: { fedex_month: coverage } })
      .eq("id", statementId);
    if (reviewed.error) throw new Error(reviewed.error.message);
    return;
  }
  const { data, error } = await supabase
    .from("partner_statement_routes")
    .select("id, code, lines:partner_statement_lines(line_date)")
    .eq("statement_id", statementId);
  if (error) throw new Error(error.message);
  const routes = ((data ?? []) as { id: string; code: string; lines: { line_date: string | null }[] }[]).map((r) => ({
    id: r.id,
    code: r.code,
    dates: [...new Set(r.lines.map((l) => l.line_date).filter((d): d is string => !!d))].sort(),
  }));
  const res = await assignFedexDays(supabase, partnerId, routes, workbook);
  if (res.drivers.length || res.days.length) {
    const saved = await supabase.rpc("save_statement_drivers", { statement: statementId, drivers: res.drivers, days: res.days });
    if (saved.error) throw new Error(saved.error.message);
  }
  const reviewed = await supabase
    .from("partner_statements")
    .update({ review: { ...res.review, fedex_month: coverage } })
    .eq("id", statementId);
  if (reviewed.error) throw new Error(reviewed.error.message);
}

/** Saves who drove each route, and who drove the days someone else drove. */
export async function saveStatement(
  statementId: string,
  drivers: DriverAssignment[],
  days: DayAssignment[] = [],
  people: PersonAssignment[] = [],
): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const t = (await getT("invoicing")).actions;
  if (typeof statementId !== "string" || !UUID.test(statementId)) return { ok: false, error: t.invalidStatement };
  if (
    !Array.isArray(drivers) ||
    !Array.isArray(days) ||
    !Array.isArray(people) ||
    drivers.length + days.length + people.length === 0 ||
    drivers.length + days.length + people.length > 5000
  )
    return { ok: false, error: t.nothingToSave };
  for (const a of people) {
    if (!a || typeof a.routeId !== "string" || !UUID.test(a.routeId) || typeof a.name !== "string")
      return { ok: false, error: t.invalidRoute };
    if (a.driverId !== null && (typeof a.driverId !== "string" || !UUID.test(a.driverId))) return { ok: false, error: t.invalidDriver };
  }
  if (people.length) {
    const res = await setPeople(supabase, statementId, people);
    if (!res.ok) return { ok: false, error: res.code === "42501" ? t.notAllowedDrivers : t.couldNotSaveDrivers };
    if (drivers.length + days.length === 0) {
      revalidatePath("/invoicing");
      return { ok: true };
    }
  }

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

type Supabase = Awaited<ReturnType<typeof requireUser>>["supabase"];

/**
 * Sets which driver names in the daily report stand for, route by route
 * (marked as set by hand), and each route's driver to the one who drove most
 * of its days.
 */
async function setPeople(
  supabase: Supabase,
  statementId: string,
  people: PersonAssignment[],
): Promise<{ ok: true; routes: number } | { ok: false; code?: string }> {
  const { data, error } = await supabase
    .from("partner_statement_routes")
    .select("id, matching")
    .eq("statement_id", statementId)
    .in("id", [...new Set(people.map((p) => p.routeId))]);
  if (error) return { ok: false, code: error.code };
  let n = 0;
  for (const row of data ?? []) {
    const m = readMatching(row.matching);
    if (!m?.people.length) continue;
    let changed = false;
    for (const a of people.filter((x) => x.routeId === row.id)) {
      const p = m.people.find((x) => nameKey(x.name) === nameKey(a.name));
      if (!p) continue;
      p.driver_id = a.driverId;
      p.how = "manual";
      changed = true;
    }
    if (!changed) continue;
    const res = await supabase
      .from("partner_statement_routes")
      .update({ matching: m, driver_id: mainDriver(m) })
      .eq("id", row.id as string);
    if (res.error) return { ok: false, code: res.error.code };
    n++;
  }
  if (n) await supabase.from("partner_statements").update({ updated_at: new Date().toISOString() }).eq("id", statementId);
  return { ok: true, routes: n };
}

/**
 * One name in the partner's daily report is this driver (or no one) on every
 * route of the statement. A driver chosen here is remembered for the partner,
 * so next month's report matches the name again; choosing no one forgets it.
 */
export async function setReportName(statementId: string, name: string, driverId: string | null): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const t = (await getT("invoicing")).actions;
  if (typeof statementId !== "string" || !UUID.test(statementId)) return { ok: false, error: t.invalidStatement };
  if (typeof name !== "string" || !name.trim() || name.length > 200) return { ok: false, error: t.invalidRoute };
  if (driverId !== null && (typeof driverId !== "string" || !UUID.test(driverId))) return { ok: false, error: t.invalidDriver };

  const { data: statement, error } = await supabase
    .from("partner_statements")
    .select("partner_id, routes:partner_statement_routes(id, matching)")
    .eq("id", statementId)
    .maybeSingle();
  if (error) return { ok: false, error: t.couldNotSaveDrivers };
  if (!statement) return { ok: false, error: t.notFound };
  const routes = (statement.routes ?? []) as { id: string; matching: unknown }[];
  const assignments = routes
    .filter((r) => readMatching(r.matching)?.people.some((p) => nameKey(p.name) === nameKey(name)))
    .map((r) => ({ routeId: r.id, name, driverId }));
  if (!assignments.length) return { ok: false, error: t.notFound };

  const res = await setPeople(supabase, statementId, assignments);
  if (!res.ok) return { ok: false, error: res.code === "42501" ? t.notAllowedDrivers : t.couldNotSaveDrivers };

  const key = nameKey(name);
  if (statement.partner_id && key) {
    const remember = driverId
      ? await supabase
          .from("partner_driver_names")
          .upsert({ partner_id: statement.partner_id, name_key: key, driver_id: driverId, updated_at: new Date().toISOString() })
      : await supabase.from("partner_driver_names").delete().eq("partner_id", statement.partner_id).eq("name_key", key);
    if (remember.error) console.error("Remembering a driver name failed", remember.error);
  }

  revalidatePath("/invoicing");
  return { ok: true };
}

/** Deletes a statement, its routes and lines, and the stored PDF. */
export async function deleteStatement(statementId: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const t = (await getT("invoicing")).actions;
  if (typeof statementId !== "string" || !UUID.test(statementId)) return { ok: false, error: t.invalidStatement };

  // The daily report's file, once the database has the column.
  const daily = await supabase.from("partner_statements").select("daily_file_path").eq("id", statementId).maybeSingle();
  const { data, error } = await supabase.from("partner_statements").delete().eq("id", statementId).select("file_path");
  if (error) return { ok: false, error: t.couldNotDelete };
  if (!data || data.length === 0) return { ok: false, error: t.notFound };
  const dailyPath = daily.error ? null : (daily.data?.daily_file_path as string | null | undefined);
  await supabase.storage.from(BUCKET).remove(dailyPath ? [data[0].file_path as string, dailyPath] : [data[0].file_path as string]);

  revalidatePath("/invoicing");
  return { ok: true };
}
