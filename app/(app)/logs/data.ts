/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { addDays, fmtDate, todayIso } from "@/lib/dates";
import { pageSizeFrom } from "@/lib/pagination";
import { requireAccess } from "@/lib/supabase/server";
import type { LogDetail, LogEntry, LogFilters, LogsData, LogTone } from "./view";

/** Rows per page when the URL does not say. */
const PAGE_SIZE = 50;

// ── What each table is called on screen ──────────────────────────────────

/** [singular, plural] */
const AREA: Record<string, [string, string]> = {
  drivers: ["driver", "drivers"],
  driver_private: ["private details", "private details"],
  driver_documents: ["document", "documents"],
  driver_contracts: ["contract", "contracts"],
  driver_external_ids: ["system number", "system numbers"],
  driver_charges: ["charge", "charges"],
  driver_charge_payments: ["instalment", "instalments"],
  driver_items: ["item on loan", "items on loan"],
  driver_housing: ["housing", "housing records"],
  applications: ["application", "applications"],
  placements: ["placement", "placements"],
  partners: ["partner", "partners"],
  depots: ["depot", "depots"],
  partner_requests: ["partner request", "partner requests"],
  roster_days: ["roster day", "roster days"],
  timesheets: ["timesheet", "timesheets"],
  shifts: ["shift", "shifts"],
  vehicles: ["vehicle", "vehicles"],
  vehicle_assignments: ["vehicle assignment", "vehicle assignments"],
  fuel_cards: ["fuel card", "fuel cards"],
  invoices: ["invoice", "invoices"],
  partner_statements: ["statement", "statements"],
  partner_statement_routes: ["statement route", "statement routes"],
  partner_statement_lines: ["statement line", "statement lines"],
  partner_work: ["partner work line", "partner work lines"],
  pay_codes: ["pay code", "pay codes"],
  payroll_periods: ["payroll period", "payroll periods"],
  payroll_lines: ["payroll line", "payroll lines"],
  leave_balances: ["leave balance", "leave balances"],
  leave_taken: ["leave entry", "leave entries"],
  bank_transactions: ["bank transaction", "bank transactions"],
  team_members: ["team member", "team members"],
  company_settings: ["company details", "company details"],
  profiles: ["profile", "profiles"],
  notification_prefs: ["notification setting", "notification settings"],
  report_months: ["report month", "report months"],
  partner_retention: ["retention figure", "retention figures"],
};

/** Filter groups for the "Area" select. */
const AREA_GROUPS: { key: string; label: string; tables: string[] }[] = [
  {
    key: "people",
    label: "Drivers and applicants",
    tables: [
      "drivers",
      "driver_private",
      "driver_documents",
      "driver_contracts",
      "driver_external_ids",
      "driver_items",
      "driver_housing",
      "applications",
    ],
  },
  { key: "work", label: "Partners and planning", tables: ["partners", "depots", "placements", "partner_requests", "roster_days"] },
  { key: "hours", label: "Hours and shifts", tables: ["timesheets", "shifts"] },
  { key: "fleet", label: "Vehicles and fuel cards", tables: ["vehicles", "vehicle_assignments", "fuel_cards"] },
  {
    key: "money",
    label: "Invoicing and bank",
    tables: ["invoices", "partner_statements", "partner_statement_routes", "partner_statement_lines", "partner_work", "bank_transactions"],
  },
  {
    key: "payroll",
    label: "Payroll, leave and charges",
    tables: ["pay_codes", "payroll_periods", "payroll_lines", "leave_balances", "leave_taken", "driver_charges", "driver_charge_payments"],
  },
  {
    key: "settings",
    label: "Team and settings",
    tables: ["team_members", "company_settings", "profiles", "notification_prefs", "report_months", "partner_retention"],
  },
  { key: "session", label: "Sign-ins", tables: ["session"] },
];

const TYPES: { key: string; label: string }[] = [
  { key: "all", label: "Everything" },
  { key: "added", label: "Added" },
  { key: "changed", label: "Changed" },
  { key: "deleted", label: "Deleted" },
  { key: "viewed", label: "Private details viewed" },
  { key: "signin", label: "Sign-ins and security" },
  { key: "files", label: "Files opened" },
];

const PERIODS: { key: string; label: string }[] = [
  { key: "all", label: "All time" },
  { key: "today", label: "Today" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
];

const EVENTS: Record<string, string> = {
  signed_in: "Signed in",
  signed_out: "Signed out",
  mfa_enrolled: "Set up two-step sign-in",
  mfa_failed: "Entered a wrong authenticator code",
  password_changed: "Changed their password",
  opened_file: "Opened a file",
};

const PRIVATE_FIELDS: Record<string, string> = { bsn: "BSN", iban: "IBAN", id_number: "ID number" };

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
    type: TYPES.some((t) => t.key === type) ? type : "all",
    period: PERIODS.some((p) => p.key === period) ? period : "all",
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

const ams = (ts: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Amsterdam", ...opts }).format(new Date(ts));

function humanField(key: string): string {
  const s = key
    .replace(/_enc$/, "")
    .replace(/_last4$/, " (last 4)")
    .replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function humanValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.length ? v.join(", ") : "—";
  if (typeof v === "object") return JSON.stringify(v).slice(0, 160);
  const s = String(v);
  return s.length > 160 ? `${s.slice(0, 157)}…` : s;
}

function rowFields(row: Record<string, unknown> | null | undefined): LogDetail[] {
  if (!row) return [];
  return Object.entries(row)
    .filter(([k, v]) => !HIDDEN.has(k) && v !== null && v !== "" && !(typeof v === "string" && UUID.test(v)))
    .map(([k, v]) => ({ field: humanField(k), to: humanValue(v) }));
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
function describe(r: Row, today: string): LogEntry {
  const [one, many] = AREA[r.table_name] ?? [r.table_name.replace(/_/g, " "), r.table_name.replace(/_/g, " ")];
  const n = r.row_count ?? 1;
  const secret = r.table_name === "driver_private";
  let verb: string;
  let tone: LogTone;
  let details: LogDetail[] = [];
  let note: string | null = null;

  switch (r.action) {
    case "INSERT":
      tone = "add";
      verb = n > 1 ? `Added ${n.toLocaleString("en-US")} ${many}` : `Added ${one}`;
      if (secret)
        note =
          "Fields filled in: " +
          Object.keys(r.changes ?? {})
            .map(humanField)
            .join(", ") +
          ". Values are never logged.";
      else if (n > 1) note = "Imported in one go.";
      else details = rowFields(r.changes);
      break;
    case "UPDATE": {
      tone = "change";
      const fields = Object.keys(r.changes ?? {});
      verb = `Changed ${one}`;
      if (secret) note = "Fields changed: " + fields.map(humanField).join(", ") + ". Values are never logged.";
      else
        details = Object.entries(r.changes ?? {})
          .filter(([k]) => !HIDDEN.has(k))
          .map(([k, v]) => {
            const c = (v ?? {}) as { from?: unknown; to?: unknown };
            return { field: humanField(k), from: humanValue(c.from), to: humanValue(c.to) };
          });
      break;
    }
    case "DELETE":
      tone = "delete";
      verb = n > 1 ? `Deleted ${n.toLocaleString("en-US")} ${many}` : `Deleted ${one}`;
      if (secret) note = "Values are never logged.";
      else if (n > 1) note = "Deleted in one go.";
      else details = rowFields(r.changes);
      break;
    case "VIEW": {
      tone = "view";
      const field = String((r.changes ?? {}).field ?? "");
      verb = `Viewed the ${PRIVATE_FIELDS[field] ?? "private details"} of`;
      break;
    }
    default: {
      tone = r.event === "mfa_failed" ? "warn" : "event";
      verb = EVENTS[r.event ?? ""] ?? "Did something";
      if (r.event === "opened_file") {
        const file = (r.changes ?? {}).file;
        verb = r.table_name === "partner_statements" ? "Opened the PDF of statement" : "Opened a file";
        if (file) details = [{ field: "File", to: humanValue(file) }];
      }
      const during = (r.changes ?? {}).during;
      if (during) note = `During ${during}.`;
    }
  }

  const day = ams(r.at, { year: "numeric", month: "2-digit", day: "2-digit" }).split("/").reverse().join("-");
  return {
    id: r.id,
    at: r.at,
    time: ams(r.at, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }),
    day: day === today ? "Today" : day === addDays(today, -1) ? "Yesterday" : fmtDate(day),
    who: r.actor_email ? (r.actor_name ?? r.actor_email) : "System",
    email: r.actor_email,
    role: r.actor_role,
    verb,
    // Notification settings are stored by key ("daily_summary").
    subject: r.table_name === "notification_prefs" && r.subject ? humanField(r.subject) : r.subject,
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
  const options = {
    areas: AREA_GROUPS.map((g) => ({ value: g.key, label: g.label })),
    types: TYPES.map((t) => ({ value: t.key, label: t.label })),
    periods: PERIODS.map((p) => ({ value: p.key, label: p.label })),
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
  if (rows.error) throw new Error(`Could not load the activity log: ${rows.error.message}`);
  if (people.error) throw new Error(`Could not load the people in the log: ${people.error.message}`);

  const all = (rows.data ?? []) as Row[];
  return {
    allowed: true,
    entries: all.map((r) => describe(r, today)),
    people: ((people.data ?? []) as { email: string | null; name: string | null; entries: number }[]).map((p) => ({
      value: p.email ?? "system",
      label: p.email ? `${p.name ?? p.email}` : "System (imports, database)",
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
