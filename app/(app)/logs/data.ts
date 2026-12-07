/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { addDays, capFirst, todayIso } from "@/lib/dates";
import type { Formatters } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import { getFormat, getT } from "@/lib/i18n/server";
import { pageSizeFrom } from "@/lib/pagination";
import { requireAccess } from "@/lib/supabase/server";
import { SUBJECT } from "./subject";
import type { LogDetail, LogEntry, LogFilters, LogsData, LogTone } from "./view";

/** Rows per page when the URL does not say. */
const PAGE_SIZE = 50;

// ── Filters (labels: the logs messages) ──────────────────────────────────

/** Filter groups for the "Area" select. */
const AREA_GROUPS: { key: keyof Messages<"logs">["groups"]; tables: string[] }[] = [
  {
    key: "people",
    tables: [
      "drivers",
      "driver_private",
      "driver_documents",
      "driver_contracts",
      "driver_external_ids",
      "driver_items",
      "driver_housing",
      "driver_logins",
      "document_submissions",
      "sick_reports",
      "applications",
    ],
  },
  { key: "work", tables: ["partners", "depots", "placements", "partner_requests", "roster_days", "depot_week", "plan_shifts", "plan_weeks"] },
  { key: "hours", tables: ["timesheets", "shifts", "shift_clocks"] },
  { key: "fleet", tables: ["vehicles", "vehicle_assignments", "fuel_cards", "van_checks"] },
  {
    key: "money",
    tables: ["invoices", "partner_statements", "partner_statement_routes", "partner_statement_lines", "partner_work", "bank_transactions"],
  },
  {
    key: "payroll",
    tables: ["pay_codes", "payroll_periods", "payslips", "payroll_lines", "leave_balances", "leave_taken", "driver_charges", "driver_charge_payments"],
  },
  {
    key: "settings",
    tables: ["team_members", "company_settings", "profiles", "notification_prefs", "report_months", "partner_retention"],
  },
  { key: "session", tables: ["session"] },
];

const TYPES = ["all", "added", "changed", "deleted", "viewed", "signin", "files"] as const;
const PERIODS = ["all", "today", "7d", "30d"] as const;

// Fields that say nothing to a reader (the subject already names the row).
const HIDDEN = new Set(["id", "created_at", "updated_at", "created_by"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── Helpers ──────────────────────────────────────────────────────────────

const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Reads and cleans the URL filters. Unknown values fall back to the defaults. */
export function parseFilters(sp: Record<string, string | string[] | undefined>): LogFilters {
  const type = pick(sp.type);
  const area = pick(sp.area);
  const period = pick(sp.period);
  const page = Number.parseInt(pick(sp.page), 10);
  return {
    // PostgREST filter syntax uses , ( ) and the wildcards: keep them out of the search.
    q: pick(sp.q)
      .replace(/[,()%*\\]/g, " ")
      .trim()
      .slice(0, 60),
    who: pick(sp.who) === "all" ? "" : pick(sp.who).slice(0, 200),
    area: AREA_GROUPS.some((g) => g.key === area) ? area : "",
    type: (TYPES as readonly string[]).includes(type) ? type : "all",
    period: (PERIODS as readonly string[]).includes(period) ? period : "all",
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10_000) : 1,
    size: pageSizeFrom(pick(sp.size)) ?? PAGE_SIZE,
  };
}

/** Midnight in Amsterdam on `date`, as an ISO timestamp with its UTC offset. */
function amsMidnight(date: string): string {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Amsterdam", timeZoneName: "longOffset" })
    .formatToParts(new Date(`${date}T12:00:00Z`))
    .find((p) => p.type === "timeZoneName")?.value;
  const offset = name?.replace("GMT", "") || "+00:00";
  return `${date}T00:00:00${offset === "" ? "+00:00" : offset}`;
}

// Amsterdam date and time parts ("05/12/2026", "14:05:22"): a fixed format, not shown as is.
const ams = (ts: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Amsterdam", ...opts }).format(new Date(ts));

/** Texts and formatters for turning rows into sentences, in the reader's language. */
type Ctx = {
  t: Messages<"logs">;
  tc: Messages<"common">;
  /** Column labels of the editable tables, per table. */
  fields: Record<string, Record<string, string> | undefined>;
  /** Notification setting labels, by key. */
  notifs: Record<string, { label: string } | undefined>;
  f: Formatters;
};

/** A column as a reader calls it: the table's own label, else a common one, else the column name. */
function humanField(c: Ctx, table: string, key: string): string {
  const base = key.replace(/_enc$/, "");
  const own = c.fields[table]?.[key] ?? c.fields[table]?.[base];
  if (own) return own;
  const stem = base.replace(/_last4$/, "");
  const label = c.fields[table]?.[stem] ?? c.t.fields[stem] ?? capFirst(stem.replace(/_/g, " "));
  return stem === base ? label : c.t.last4(label);
}

function humanValue(c: Ctx, v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? c.t.yes : c.t.no;
  if (Array.isArray(v)) return v.length ? v.join(", ") : "—";
  if (typeof v === "object") return JSON.stringify(v).slice(0, 160);
  const s = String(v);
  return s.length > 160 ? `${s.slice(0, 157)}…` : s;
}

function rowFields(c: Ctx, table: string, row: Record<string, unknown> | null | undefined): LogDetail[] {
  if (!row) return [];
  return Object.entries(row)
    .filter(([k, v]) => !HIDDEN.has(k) && v !== null && v !== "" && !(typeof v === "string" && UUID.test(v)))
    .map(([k, v]) => ({ field: humanField(c, table, k), to: humanValue(c, v) }));
}

type Row = {
  id: number;
  at: string;
  actor_email: string | null;
  actor_name: string | null;
  actor_role: string | null;
  action: "INSERT" | "UPDATE" | "DELETE" | "VIEW" | "EVENT";
  table_name: string;
  subject: string | null;
  changes: Record<string, unknown> | null;
  event: string | null;
  row_count: number | null;
};

/** Turns one audit row into a sentence and its details. */
function describe(c: Ctx, r: Row, today: string): LogEntry {
  const { t, f } = c;
  const fallback = r.table_name.replace(/_/g, " ");
  const [one, many] = t.areas[r.table_name] ?? [fallback, fallback];
  const n = r.row_count ?? 1;
  const secret = r.table_name === "driver_private";
  const field = (k: string) => humanField(c, r.table_name, k);
  // The sentence carries a stand-in where the subject goes (see ./subject.ts).
  const s = r.subject ? SUBJECT : undefined;
  let verb: string;
  let tone: LogTone;
  let details: LogDetail[] = [];
  let note: string | null = null;

  switch (r.action) {
    case "INSERT":
      tone = "add";
      verb = n > 1 ? t.addedMany(n, many, s) : t.added(one, s);
      if (secret) note = t.filledIn(Object.keys(r.changes ?? {}).map(field).join(", "));
      else if (n > 1) note = t.importedAtOnce;
      else details = rowFields(c, r.table_name, r.changes);
      break;
    case "UPDATE": {
      tone = "change";
      const fields = Object.keys(r.changes ?? {});
      verb = t.changed(one, s);
      if (secret) note = t.changedFields(fields.map(field).join(", "));
      else
        details = Object.entries(r.changes ?? {})
          .filter(([k]) => !HIDDEN.has(k))
          .map(([k, v]) => {
            const ch = (v ?? {}) as { from?: unknown; to?: unknown };
            return { field: field(k), from: humanValue(c, ch.from), to: humanValue(c, ch.to) };
          });
      break;
    }
    case "DELETE":
      tone = "delete";
      verb = n > 1 ? t.deletedMany(n, many, s) : t.deleted(one, s);
      if (secret) note = t.neverLogged;
      else if (n > 1) note = t.deletedAtOnce;
      else details = rowFields(c, r.table_name, r.changes);
      break;
    case "VIEW": {
      tone = "view";
      const viewed = String((r.changes ?? {}).field ?? "");
      verb = t.viewed(t.privateFields[viewed] ?? t.privateFields.other, s);
      break;
    }
    default: {
      tone = r.event === "mfa_failed" ? "warn" : "event";
      verb = t.event(t.events[r.event ?? ""] ?? t.otherEvent, s);
      if (r.event === "opened_file") {
        const file = (r.changes ?? {}).file;
        verb = r.table_name === "partner_statements" ? t.openedStatement(s) : t.event(t.events.opened_file, s);
        if (file) details = [{ field: t.fields.file, to: humanValue(c, file) }];
      }
      const during = (r.changes ?? {}).during;
      if (during) note = t.during(String(during));
    }
  }

  const day = ams(r.at, { year: "numeric", month: "2-digit", day: "2-digit" }).split("/").reverse().join("-");
  return {
    id: r.id,
    at: r.at,
    time: ams(r.at, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }),
    day: day === today ? c.tc.today : day === addDays(today, -1) ? c.tc.yesterday : f.date(day),
    who: r.actor_email ? (r.actor_name ?? r.actor_email) : t.system,
    email: r.actor_email,
    role: r.actor_role,
    verb,
    // Notification settings are stored by key ("daily_summary").
    subject:
      r.table_name === "notification_prefs" && r.subject
        ? (c.notifs[r.subject]?.label ?? capFirst(r.subject.replace(/_/g, " ")))
        : r.subject,
    area: r.action === "EVENT" || r.action === "VIEW" ? null : one,
    tone,
    details,
    note,
  };
}

// ── Loader ───────────────────────────────────────────────────────────────

/** One page of the activity log, newest first. Activity log area only (the database refuses everyone else). */
export async function loadLogs(filters: LogFilters): Promise<LogsData> {
  const { supabase, allowed } = await requireAccess("logs");
  const [t, tc, tt, ts, f] = await Promise.all([getT("logs"), getT("common"), getT("table"), getT("settings"), getFormat()]);
  const options = {
    areas: AREA_GROUPS.map((g) => ({ value: g.key, label: t.groups[g.key] })),
    types: TYPES.map((k) => ({ value: k, label: t.types[k] })),
    periods: PERIODS.map((k) => ({ value: k, label: t.periods[k] })),
  };
  if (!allowed) return { allowed: false, entries: [], people: [], options, filters, stats: null, total: 0, defaultSize: PAGE_SIZE };

  const today = todayIso();
  const startOfToday = amsMidnight(today);

  let q = supabase
    .from("audit_log")
    .select("id, at, actor_email, actor_name, actor_role, action, table_name, subject, changes, event, row_count", { count: "exact" })
    .order("id", { ascending: false });

  if (filters.who === "system") q = q.is("actor_email", null);
  else if (filters.who) q = q.eq("actor_email", filters.who);
  if (filters.area) q = q.in("table_name", AREA_GROUPS.find((g) => g.key === filters.area)!.tables);
  if (filters.type === "added") q = q.eq("action", "INSERT");
  else if (filters.type === "changed") q = q.eq("action", "UPDATE");
  else if (filters.type === "deleted") q = q.eq("action", "DELETE");
  else if (filters.type === "viewed") q = q.eq("action", "VIEW");
  else if (filters.type === "signin") q = q.eq("action", "EVENT").eq("table_name", "session");
  else if (filters.type === "files") q = q.eq("event", "opened_file");
  if (filters.period === "today") q = q.gte("at", startOfToday);
  else if (filters.period === "7d") q = q.gte("at", amsMidnight(addDays(today, -6)));
  else if (filters.period === "30d") q = q.gte("at", amsMidnight(addDays(today, -29)));
  if (filters.q) q = q.or(`subject.ilike.*${filters.q}*,actor_name.ilike.*${filters.q}*,actor_email.ilike.*${filters.q}*`);

  const from = (filters.page - 1) * filters.size;
  q = q.range(from, from + filters.size - 1);

  const head = { count: "exact" as const, head: true };
  const [rows, people, actions, signIns, views, deletions] = await Promise.all([
    q,
    supabase.rpc("audit_actors"),
    supabase.from("audit_log").select("id", head).gte("at", startOfToday),
    supabase.from("audit_log").select("id", head).gte("at", startOfToday).eq("event", "signed_in"),
    supabase.from("audit_log").select("id", head).gte("at", startOfToday).eq("action", "VIEW"),
    supabase.from("audit_log").select("id", head).gte("at", startOfToday).eq("action", "DELETE"),
  ]);
  if (rows.error) throw new Error(t.errors.load(rows.error.message));
  if (people.error) throw new Error(t.errors.people(people.error.message));

  const all = (rows.data ?? []) as Row[];
  const ctx: Ctx = {
    t,
    tc,
    fields: tt.fields as Record<string, Record<string, string> | undefined>,
    notifs: ts.notifs as Record<string, { label: string } | undefined>,
    f,
  };
  return {
    allowed: true,
    entries: all.map((r) => describe(ctx, r, today)),
    people: ((people.data ?? []) as { email: string | null; name: string | null; entries: number }[]).map((p) => ({
      value: p.email ?? "system",
      label: p.email ? `${p.name ?? p.email}` : t.systemPerson,
    })),
    options,
    filters,
    stats: {
      actions: actions.count ?? 0,
      signIns: signIns.count ?? 0,
      views: views.count ?? 0,
      deletions: deletions.count ?? 0,
    },
    total: rows.count ?? all.length,
    defaultSize: PAGE_SIZE,
  };
}
