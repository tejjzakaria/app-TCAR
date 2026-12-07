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
import { num } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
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
  /** "Timesheet" (in the page's language), or where the shifts came from ("Shiftbase", "Kenjo"…). */
  source: string;
  /** The shifts behind a row built from imported shifts; null for a timesheet. */
  shiftIds: string[] | null;
};

export type HoursData = {
  week: { monday: string; label: string; range: string } | null;
  prevWeek: string | null;
  nextWeek: string | null;
  /** Column heads, e.g. "MON 23" / "MA 23". */
  dayHead: string[];
  /** Partner names for the filter. */
  partners: string[];
  timesheets: Timesheet[];
};

/** The partner filter's "all partners" value (partner names are never empty). */
const ALL = "";
const OVERTIME_AFTER = 40;

/** "14.872" or "330,5": one decimal only when needed, thousands grouped. */
const fmtTotal = (v: number) => num(v, 1);

const fmt = (v: number) => (v === 0 ? "–" : num(v, 1));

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
  const t = useT("hours");
  const tc = useT("common");
  const page = useT("pages").app.hours;
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Local approval state, seeded from the database (the view is keyed by week).
  const [ok, setOk] = useState<Record<string, boolean>>(() => Object.fromEntries(timesheets.map((ts) => [ts.id, ts.approved])));
  const [partner, setPartner] = useState(ALL);
  const [error, setError] = useState<string | null>(null);
  const partnerOptions = [ALL, ...partners];

  const [q, setQ] = useState("");
  const [state, setState] = useState<"all" | "waiting" | "approved" | "overtime">("all");
  const total = (ts: Timesheet) => ts.days.reduce((a, b) => a + b, 0);
  const rows = timesheets.filter(
    (ts) =>
      (partner === ALL || ts.partner === partner) &&
      (state === "all" ||
        (state === "waiting" && !ok[ts.id]) ||
        (state === "approved" && !!ok[ts.id]) ||
        (state === "overtime" && total(ts) > 40)) &&
      matches(q, ts.name, ts.partner, ts.source),
  );
  const narrowed = q.trim() !== "" || state !== "all";
  const { rows: shownRows, bar } = usePagination(rows, { storageKey: "hours", resetKey: `${week?.monday ?? ""}|${partner}|${state}|${q}` });
  const approvedCount = timesheets.filter((ts) => ok[ts.id]).length;
  const totals = timesheets.map((ts) => ts.days.reduce((a, b) => a + b, 0));
  const logged = totals.reduce((a, b) => a + b, 0);
  const overtime = totals.reduce((a, b) => a + Math.max(0, b - OVERTIME_AFTER), 0);

  const tiles = [
    {
      value: fmtTotal(logged),
      label: week ? t.tiles.loggedIn(week.label.toLowerCase()) : t.tiles.loggedThisWeek,
    },
    {
      value: String(timesheets.length - approvedCount),
      label: t.tiles.awaiting,
    },
    { value: String(approvedCount), label: t.tiles.approved },
    { value: t.hoursValue(fmtTotal(overtime)), label: t.tiles.overtime },
  ];

  const byId = new Map(timesheets.map((ts) => [ts.id, ts]));

  /** Optimistically sets approval for `ids`, saves it, and rolls back on failure. */
  const save = (ids: string[], v: boolean) => {
    if (ids.length === 0) return;
    const before = Object.fromEntries(ids.map((id) => [id, !!ok[id]]));
    setOk((s) => ({ ...s, ...Object.fromEntries(ids.map((id) => [id, v])) }));
    setError(null);
    startTransition(async () => {
      const picked = ids.map((id) => byId.get(id)).filter((ts): ts is Timesheet => !!ts);
      const sheetIds = picked.filter((ts) => !ts.shiftIds).map((ts) => ts.id);
      const shiftIds = picked.flatMap((ts) => ts.shiftIds ?? []);
      const res = await setHoursApproved(sheetIds, shiftIds, v).catch(() => ({
        ok: false as const,
        error: t.unreachable,
      }));
      if (!res.ok) {
        setOk((s) => ({ ...s, ...before }));
        setError(res.error);
      }
    });
  };
  const setRow = (id: string, v: boolean) => save([id], v);
  const approveMany = (list: Timesheet[], v: boolean) => {
    save(
      list.map((ts) => ts.id),
      v,
    );
    kit.bulk.clear();
  };
  // A row is a timesheet (one database row: deletable) or a week of imported
  // shifts added up per driver and depot (several rows: approval only).
  const kit = useRowKit<Timesheet>({
    table: "timesheets",
    id: (ts) => ts.id,
    name: (ts) => `${ts.name} · ${ts.partner}`,
    values: () => ({}),
    canDelete: (ts) => !ts.shiftIds,
    actions: (ts) =>
      ok[ts.id]
        ? [{ label: t.undoApproval, icon: ICONS.close, onSelect: () => setRow(ts.id, false) }]
        : [{ label: t.approve, icon: ICONS.check, onSelect: () => setRow(ts.id, true) }],
    bulk: {
      actions: [
        { label: t.approve, icon: ICONS.check, only: (ts) => !ok[ts.id], run: (list) => approveMany(list, true) },
        { label: t.undoApproval, icon: ICONS.close, only: (ts) => !!ok[ts.id], run: (list) => approveMany(list, false) },
      ],
      csv: [
        { label: t.cols.driver, value: (ts) => ts.name },
        { label: t.cols.partner, value: (ts) => ts.partner },
        ...dayHead.map((dh, i) => ({ label: dh, value: (ts: Timesheet) => ts.days[i] ?? 0 })),
        { label: t.cols.total, value: (ts) => total(ts) },
        { label: t.cols.status, value: (ts) => (ok[ts.id] ? t.filter.approved : t.filter.waiting) },
        { label: t.csvSource, value: (ts) => ts.source },
      ],
      file: week ? `${t.noun.many}-${week.monday}` : t.noun.many,
    },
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
      <Topbar eyebrow={page.eyebrow} heading={page.heading} />

      <div
        className="tiles"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {tiles.map((tile) => (
          <div
            key={tile.label}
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
                <CountUp value={tile.value} />
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{tile.label}</div>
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
              aria-label={t.prevWeek}
              disabled={!prevWeek}
              onClick={() => goTo(prevWeek)}
              style={{ ...navBtn, ...(prevWeek ? null : navBtnOff) }}
            >
              <Icon d="M15 18l-6-6 6-6" size={16} />
            </button>
            <div style={{ padding: "0 6px" }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{week ? week.label : t.noTimesheets}</h2>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>{week ? week.range : t.noWeeks}</div>
            </div>
            <button
              type="button"
              className="btn2"
              aria-label={t.nextWeek}
              disabled={!nextWeek}
              onClick={() => goTo(nextWeek)}
              style={{ ...navBtn, ...(nextWeek ? null : navBtnOff) }}
            >
              <Icon d="M9 18l6-6-6-6" size={16} />
            </button>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <SearchBox label={t.searchLabel} placeholder={t.searchPlaceholder} height={40} width={200} value={q} onChange={setQ} />
            <Select
              variant="pill"
              label={t.status}
              height={40}
              value={state}
              onChange={(v) => setState(v as typeof state)}
              options={[
                { value: "all", label: t.filter.all },
                { value: "waiting", label: t.filter.waiting },
                { value: "approved", label: t.filter.approved },
                { value: "overtime", label: t.filter.overtime },
              ]}
              style={{ background: "transparent" }}
            />
            <Select
              variant="pill"
              label={t.partner}
              height={40}
              value={partner}
              onChange={setPartner}
              options={partnerOptions.map((p) => ({ value: p, label: p === ALL ? t.allPartners : p }))}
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
              {t.approveAll}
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
              {t.exportPayroll}
            </button>
          </div>
        </div>

        {kit.bulk.bar(rows)}
        <div style={{ overflowX: "auto" }}>
          <table
            className="mt"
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
                {kit.bulk.headCell(pageRows)}
                <th style={{ ...th, padding: kit.bulk.on ? "10px 8px" : "10px 18px" }}>{t.cols.driver}</th>
                <th style={th}>{t.cols.partner}</th>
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
                <th style={{ ...th, textAlign: "right" }}>{t.cols.total}</th>
                <th style={th}>{t.cols.status}</th>
                <th style={{ padding: "10px 8px" }}>
                  <span className="sr-only-tc">{t.cols.action}</span>
                </th>
                <th style={{ width: 46 }}>
                  <span className="sr-only-tc">{t.cols.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <EmptyRow
                  colSpan={dayHead.length + 6 + kit.bulk.cols}
                  icon={ICONS.hours}
                  title={
                    timesheets.length === 0
                      ? t.empty.noneTitle
                      : q.trim()
                        ? t.empty.matchTitle(q.trim())
                        : narrowed
                          ? t.empty.statusTitle
                          : t.empty.partnerTitle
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
                        {narrowed ? t.empty.clear : t.empty.showAll}
                      </EmptyAction>
                    ) : undefined
                  }
                >
                  {timesheets.length === 0 ? t.empty.noneBody : narrowed ? t.empty.narrowedBody : t.empty.partnerBody}
                </EmptyRow>
              )}
              {pageRows.map((r) => {
                const total = r.days.reduce((a, b) => a + b, 0);
                const approved = !!ok[r.id];
                return (
                  <tr key={r.id} {...kit.rowProps(r)} className="hov" style={{ borderTop: "1px solid var(--row-line)" }}>
                    {kit.bulk.cell(r)}
                    <td
                      className="mt-main"
                      style={{
                        padding: kit.bulk.on ? "10px 8px" : "10px 18px",
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                      }}
                    >
                      <Link href={`/drivers/${r.driverId}`} style={{ color: "inherit", textDecoration: "none" }}>
                        {r.name}
                      </Link>
                      <div style={{ fontSize: 12, fontWeight: 400, color: "var(--muted)", marginTop: 2 }}>
                        {r.shiftIds ? t.shiftsFrom(r.shiftIds.length, r.source) : r.source}
                      </div>
                    </td>
                    <td data-label={t.cols.partner} style={{ padding: "10px 8px", color: "var(--text2)" }}>
                      {r.partner}
                    </td>
                    {r.days.map((v, d) => (
                      <td
                        key={d}
                        // On a card only the days with hours are listed.
                        className={v === 0 ? "mt-hide" : undefined}
                        data-label={dayHead[d]}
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
                      data-label={t.cols.total}
                      style={{
                        padding: "10px 8px",
                        textAlign: "right",
                        font: `600 14px ${F.mono}`,
                        color: total > 40 ? "var(--warn)" : "var(--text)",
                      }}
                    >
                      {num(total, 1, 1)}
                    </td>
                    <td data-label={t.cols.status} style={{ padding: "10px 8px" }}>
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
                        {approved ? t.approvedChip : t.awaitingChip}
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
                          {tc.undo}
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
                          {t.approve}
                        </button>
                      )}
                    </td>
                    <td className="mt-act" style={{ textAlign: "right", padding: "8px 12px 8px 4px" }}>
                      {kit.menu(r)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length > 0 && <Pagination {...bar} noun={t.noun} />}

        <div
          style={{
            padding: "12px 18px",
            borderTop: "1px solid var(--row-line)",
            fontSize: 13,
            color: "var(--muted)",
          }}
        >
          {t.overtimeNote}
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
