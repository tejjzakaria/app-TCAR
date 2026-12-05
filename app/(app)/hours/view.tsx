"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, useTransition, type CSSProperties } from "react";
import { Pagination, usePagination } from "@/components/Pagination";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon, ICONS } from "@/components/Icon";
import { CountUp } from "@/components/CountUp";
import { Topbar } from "@/components/Topbar";
import { EmptyAction, EmptyRow } from "@/components/EmptyState";
import { SearchBox } from "@/components/SearchBox";
import { Select } from "@/components/Select";
import { useRowKit } from "@/components/table/useRowKit";
import { matches } from "@/lib/search";
import { F } from "@/lib/fonts";
import { setHoursApproved } from "./actions";

// ── Types (data comes from Supabase via ./data.ts) ────────────────────────

export type Timesheet = {
  /** The timesheet id, or "shifts:<driver>|<depot>" for a week of imported shifts. */
  id: string;
  driverId: string;
  name: string;
  partner: string;
  days: number[];
  approved: boolean;
  /** "Timesheet", or where the shifts came from ("Shiftbase", "Kenjo"…). */
  source: string;
  /** The shifts behind a row built from imported shifts; null for a timesheet. */
  shiftIds: string[] | null;
};

export type HoursData = {
  week: { monday: string; label: string; range: string } | null;
  prevWeek: string | null;
  nextWeek: string | null;
  /** Column heads, e.g. "MON 23". */
  dayHead: string[];
  /** Partner names for the filter. */
  partners: string[];
  timesheets: Timesheet[];
};

const ALL = "All partners";
const OVERTIME_AFTER = 40;

/** "14,872" or "330.5": one decimal only when needed, thousands grouped. */
const fmtTotal = (v: number) => {
  const r = Math.round(v * 10) / 10;
  const [int, frac] = (r % 1 ? r.toFixed(1) : String(r)).split(".");
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac ? "." + frac : "");
};

const fmt = (v: number) => (v === 0 ? "–" : v % 1 ? v.toFixed(1) : String(v));

const CUBE = (
  <svg viewBox="0 0 28 28" aria-hidden="true" style={{ width: 28, height: 28, flex: "none" }}>
    <path d="M14 2L26 9L14 16L2 9Z" fill="#37B34A" />
    <path d="M2 9L14 16V27L2 20Z" fill="#006838" />
    <path d="M26 9L14 16V27L26 20Z" fill="#009345" />
  </svg>
);

const navBtn: CSSProperties = {
  width: 40,
  height: 40,
  borderRadius: 12,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  cursor: "pointer",
  display: "grid",
  placeItems: "center",
};

const navBtnOff: CSSProperties = { opacity: 0.4, cursor: "default" };

const th: CSSProperties = {
  fontWeight: 500,
  padding: "10px 8px",
  textAlign: "left",
};

// ── View ──────────────────────────────────────────────────────────────────

export function HoursView({ week, prevWeek, nextWeek, dayHead, partners, timesheets }: HoursData) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Local approval state, seeded from the database (the view is keyed by week).
  const [ok, setOk] = useState<Record<string, boolean>>(() => Object.fromEntries(timesheets.map((t) => [t.id, t.approved])));
  const [partner, setPartner] = useState(ALL);
  const [error, setError] = useState<string | null>(null);
  const partnerOptions = [ALL, ...partners];

  const [q, setQ] = useState("");
  const [state, setState] = useState<"all" | "waiting" | "approved" | "overtime">("all");
  const total = (t: Timesheet) => t.days.reduce((a, b) => a + b, 0);
  const rows = timesheets.filter(
    (t) =>
      (partner === ALL || t.partner === partner) &&
      (state === "all" ||
        (state === "waiting" && !ok[t.id]) ||
        (state === "approved" && !!ok[t.id]) ||
        (state === "overtime" && total(t) > 40)) &&
      matches(q, t.name, t.partner, t.source),
  );
  const narrowed = q.trim() !== "" || state !== "all";
  const { rows: shownRows, bar } = usePagination(rows, { storageKey: "hours", resetKey: `${week?.monday ?? ""}|${partner}|${state}|${q}` });
  const approvedCount = timesheets.filter((t) => ok[t.id]).length;
  const totals = timesheets.map((t) => t.days.reduce((a, b) => a + b, 0));
  const logged = totals.reduce((a, b) => a + b, 0);
  const overtime = totals.reduce((a, b) => a + Math.max(0, b - OVERTIME_AFTER), 0);

  const tiles = [
    {
      value: fmtTotal(logged),
      label: week ? `Hours logged in ${week.label.toLowerCase()}` : "Hours logged this week",
    },
    {
      value: String(timesheets.length - approvedCount),
      label: "Awaiting approval",
    },
    { value: String(approvedCount), label: "Approved" },
    { value: `${fmtTotal(overtime)} h`, label: "Overtime" },
  ];

  const byId = new Map(timesheets.map((t) => [t.id, t]));

  /** Optimistically sets approval for `ids`, saves it, and rolls back on failure. */
  const save = (ids: string[], v: boolean) => {
    if (ids.length === 0) return;
    const before = Object.fromEntries(ids.map((id) => [id, !!ok[id]]));
    setOk((s) => ({ ...s, ...Object.fromEntries(ids.map((id) => [id, v])) }));
    setError(null);
    startTransition(async () => {
      const picked = ids.map((id) => byId.get(id)).filter((t): t is Timesheet => !!t);
      const sheetIds = picked.filter((t) => !t.shiftIds).map((t) => t.id);
      const shiftIds = picked.flatMap((t) => t.shiftIds ?? []);
      const res = await setHoursApproved(sheetIds, shiftIds, v).catch(() => ({
        ok: false as const,
        error: "Could not reach the server. Try again.",
      }));
      if (!res.ok) {
        setOk((s) => ({ ...s, ...before }));
        setError(res.error);
      }
    });
  };
  const setRow = (id: string, v: boolean) => save([id], v);
  // A row is a timesheet (one database row: deletable) or a week of imported
  // shifts added up per driver and depot (several rows: approval only).
  const kit = useRowKit<Timesheet>({
    table: "timesheets",
    id: (t) => t.id,
    name: (t) => `${t.name} · ${t.partner}`,
    values: () => ({}),
    canDelete: (t) => !t.shiftIds,
    actions: (t) =>
      ok[t.id]
        ? [{ label: "Undo approval", icon: ICONS.close, onSelect: () => setRow(t.id, false) }]
        : [{ label: "Approve", icon: ICONS.check, onSelect: () => setRow(t.id, true) }],
  });
  const pageRows = kit.visible(shownRows);
  // Leaves out a timesheet waiting out its delete.
  const approveAll = () =>
    save(
      kit
        .visible(rows)
        .filter((r) => !ok[r.id])
        .map((r) => r.id),
      true,
    );
  const goTo = (monday: string | null) => {
    if (monday) router.push(`/hours?week=${monday}`);
  };

  return (
    <>
      <Topbar eyebrow="ADMIN" heading="Hours" />

      <div
        className="tiles"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {tiles.map((t) => (
          <div
            key={t.label}
            className="glass lift"
            style={{
              borderRadius: 22,
              padding: "14px 18px",
              display: "flex",
              alignItems: "center",
              gap: 14,
            }}
          >
            {CUBE}
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  font: `700 24px ${F.display}`,
                  letterSpacing: "-.03em",
                  color: "var(--text)",
                }}
              >
                <CountUp value={t.value} />
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{t.label}</div>
            </div>
          </div>
        ))}
      </div>

      <section className="glass" style={{ borderRadius: 24, overflow: "hidden" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            padding: "14px 18px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              className="btn2"
              aria-label="Previous week"
              disabled={!prevWeek}
              onClick={() => goTo(prevWeek)}
              style={{ ...navBtn, ...(prevWeek ? null : navBtnOff) }}
            >
              <Icon d="M15 18l-6-6 6-6" size={16} />
            </button>
            <div style={{ padding: "0 6px" }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{week ? week.label : "No timesheets"}</h2>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>{week ? week.range : "No weeks logged yet"}</div>
            </div>
            <button
              type="button"
              className="btn2"
              aria-label="Next week"
              disabled={!nextWeek}
              onClick={() => goTo(nextWeek)}
              style={{ ...navBtn, ...(nextWeek ? null : navBtnOff) }}
            >
              <Icon d="M9 18l6-6-6-6" size={16} />
            </button>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <SearchBox label="Search timesheets" placeholder="Driver or partner…" height={40} width={200} value={q} onChange={setQ} />
            <Select
              variant="pill"
              label="Status"
              height={40}
              value={state}
              onChange={(v) => setState(v as typeof state)}
              options={[
                { value: "all", label: "All" },
                { value: "waiting", label: "Waiting for approval" },
                { value: "approved", label: "Approved" },
                { value: "overtime", label: "Over 40 hours" },
              ]}
              style={{ background: "transparent" }}
            />
            <Select
              variant="pill"
              label="Partner"
              height={40}
              value={partner}
              onChange={setPartner}
              options={partnerOptions.map((p) => ({ value: p, label: p }))}
              style={{ background: "transparent" }}
            />
            <button
              type="button"
              className="btn2"
              onClick={approveAll}
              style={{
                height: 40,
                padding: "0 14px",
                borderRadius: 12,
                border: "1px solid var(--line)",
                background: "var(--field)",
                font: `600 13px ${F.body}`,
                color: "var(--text)",
                cursor: "pointer",
              }}
            >
              Approve all shown
            </button>
            <button
              type="button"
              className="btn1"
              style={{
                height: 40,
                padding: "0 14px",
                borderRadius: 12,
                border: 0,
                background: "var(--btn)",
                font: `600 13px ${F.body}`,
                color: "#FFFFFF",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <Icon d="M12 3v12M7 10l5 5 5-5M5 21h14" size={16} />
              Export to payroll
            </button>
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              minWidth: 940,
              borderCollapse: "collapse",
              fontSize: 14,
            }}
          >
            <thead>
              <tr
                style={{
                  fontSize: 12,
                  color: "var(--muted)",
                  background: "var(--head)",
                }}
              >
                <th style={{ ...th, padding: "10px 18px" }}>Driver</th>
                <th style={th}>Partner</th>
                {dayHead.map((dh) => (
                  <th
                    key={dh}
                    style={{
                      fontWeight: 500,
                      padding: "10px 4px",
                      textAlign: "center",
                      fontFamily: F.mono,
                      fontSize: 11,
                    }}
                  >
                    {dh}
                  </th>
                ))}
                <th style={{ ...th, textAlign: "right" }}>Total</th>
                <th style={th}>Status</th>
                <th style={{ padding: "10px 8px" }}>
                  <span className="sr-only-tc">Action</span>
                </th>
                <th style={{ width: 46 }}>
                  <span className="sr-only-tc">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <EmptyRow
                  colSpan={dayHead.length + 6}
                  icon={ICONS.hours}
                  title={
                    timesheets.length === 0
                      ? "No timesheets this week"
                      : q.trim()
                        ? `No timesheets match "${q.trim()}"`
                        : narrowed
                          ? "No timesheets with this status"
                          : "No timesheets for this partner"
                  }
                  action={
                    timesheets.length > 0 ? (
                      <EmptyAction
                        onClick={() => {
                          setPartner(ALL);
                          setQ("");
                          setState("all");
                        }}
                      >
                        {narrowed ? "Clear search and filters" : "Show all partners"}
                      </EmptyAction>
                    ) : undefined
                  }
                >
                  {timesheets.length === 0
                    ? "Hours show up here once drivers log them for this week."
                    : narrowed
                      ? "Try another name, or clear the filters."
                      : "None of this partner's drivers logged hours this week."}
                </EmptyRow>
              )}
              {pageRows.map((r) => {
                const total = r.days.reduce((a, b) => a + b, 0);
                const approved = !!ok[r.id];
                return (
                  <tr key={r.id} {...kit.rowProps(r)} className="hov" style={{ borderTop: "1px solid var(--row-line)" }}>
                    <td
                      style={{
                        padding: "10px 18px",
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                      }}
                    >
                      <Link href={`/drivers/${r.driverId}`} style={{ color: "inherit", textDecoration: "none" }}>
                        {r.name}
                      </Link>
                      <div style={{ fontSize: 12, fontWeight: 400, color: "var(--muted)", marginTop: 2 }}>
                        {r.shiftIds ? `${r.shiftIds.length} shift${r.shiftIds.length === 1 ? "" : "s"} · ${r.source}` : "Timesheet"}
                      </div>
                    </td>
                    <td style={{ padding: "10px 8px", color: "var(--text2)" }}>{r.partner}</td>
                    {r.days.map((v, d) => (
                      <td
                        key={d}
                        style={{
                          padding: "10px 4px",
                          textAlign: "center",
                          font: `400 13px ${F.mono}`,
                          color: v === 0 ? "var(--faint)" : "var(--text)",
                        }}
                      >
                        {fmt(v)}
                      </td>
                    ))}
                    <td
                      style={{
                        padding: "10px 8px",
                        textAlign: "right",
                        font: `600 14px ${F.mono}`,
                        color: total > 40 ? "var(--warn)" : "var(--text)",
                      }}
                    >
                      {total.toFixed(1)}
                    </td>
                    <td style={{ padding: "10px 8px" }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          padding: "4px 10px",
                          borderRadius: 99,
                          whiteSpace: "nowrap",
                          background: approved ? "var(--ok-bg)" : "var(--warn-bg)",
                          color: approved ? "var(--ok)" : "var(--warn)",
                        }}
                      >
                        <span aria-hidden="true">{approved ? "✓" : "◷"}</span>
                        {approved ? "Approved" : "Awaiting"}
                      </span>
                    </td>
                    <td
                      style={{
                        padding: "8px",
                        textAlign: "right",
                      }}
                    >
                      {approved ? (
                        <button
                          type="button"
                          onClick={() => setRow(r.id, false)}
                          style={{
                            height: 34,
                            padding: "0 10px",
                            border: 0,
                            background: "transparent",
                            color: "var(--text2)",
                            font: `600 13px ${F.body}`,
                            textDecoration: "underline",
                            cursor: "pointer",
                          }}
                        >
                          Undo
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn1"
                          onClick={() => setRow(r.id, true)}
                          style={{
                            height: 34,
                            padding: "0 14px",
                            border: 0,
                            borderRadius: 10,
                            background: "var(--btn)",
                            color: "#FFFFFF",
                            font: `600 13px ${F.body}`,
                            cursor: "pointer",
                          }}
                        >
                          Approve
                        </button>
                      )}
                    </td>
                    <td style={{ textAlign: "right", padding: "8px 12px 8px 4px" }}>{kit.menu(r)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length > 0 && <Pagination {...bar} noun="timesheets" />}

        <div
          style={{
            padding: "12px 18px",
            borderTop: "1px solid var(--row-line)",
            fontSize: 13,
            color: "var(--muted)",
          }}
        >
          Hours over 40 in a week are shown in amber and paid as overtime.
          {error && (
            <span
              role="alert"
              style={{
                display: "block",
                marginTop: 6,
                fontWeight: 600,
                color: "var(--crit)",
              }}
            >
              {error}
            </span>
          )}
        </div>
      </section>
      {kit.dialogs}
    </>
  );
}
