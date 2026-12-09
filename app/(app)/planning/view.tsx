"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DepotSwitch } from "./DepotSwitch";
import { useRouter, useSearchParams } from "next/navigation";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { CountUp } from "@/components/CountUp";
import { EmptyState } from "@/components/EmptyState";
import { Icon, ICONS } from "@/components/Icon";
import { Topbar } from "@/components/Topbar";
import { addDays, mondayOf, todayIso } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { addShift, publishWeek, updateShift, type TextKind } from "./actions";
import { Board } from "./Board";
import { ConfirmHoursDialog } from "./ConfirmHoursDialog";
import { CopyDayDialog } from "./CopyDay";
import { CopyWeeksDialog } from "./CopyWeeks";
import { DayDialog } from "./DayDialog";
import { DriverWeekDialog } from "./DriverWeekDialog";
import { ALL_DEPOTS, DEPOT_COOKIE, dayKey, dayMap, defaultsFor, freeVanFor, inputOf, run, vanOn } from "./plan";
import { ShiftDialog } from "./ShiftDialog";
import { StandardWeekDialog } from "./StandardWeekDialog";
import { TextDialog } from "./TextDialog";
import type { PlanShift, PlanningData } from "./types";
import { lookup } from "./warnings";

type Open =
  | { kind: "shift"; depotId: string; day: string; shift?: PlanShift; driverId?: string }
  | { kind: "day"; depotId: string; day: string }
  | { kind: "standard" }
  | { kind: "driver"; driverId: string }
  | { kind: "copy" }
  | { kind: "copyWeeks" }
  | { kind: "publish" }
  | { kind: "text"; textKind: TextKind }
  | { kind: "confirm" }
  | null;

const CUBE = (
  <svg viewBox="0 0 28 28" aria-hidden="true" style={{ width: 28, height: 28, flex: "none" }}>
    <path d="M14 2L26 9L14 16L2 9Z" fill="#37B34A" />
    <path d="M2 9L14 16V27L2 20Z" fill="#006838" />
    <path d="M26 9L14 16V27L26 20Z" fill="#009345" />
  </svg>
);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Weeks kept loaded: the ones nearest the week shown. */
const KEEP = 12;
/** A loaded week shown again after this long is loaded again behind it. */
const FRESH_MS = 30_000;
const stamp = () => Date.now();
type Loaded = { data: PlanningData; at: number };

/**
 * The Planning board, week by week, without reloading the page. The weeks
 * around the one shown are loaded in the background (two either side), so the
 * week arrows switch at once; the address changes with them (back and forward
 * work). Anything saved refreshes the page's own week, and the others are
 * loaded again.
 *
 * `notice` shows under the tiles: leave, swap and sick reports from the driver app.
 */
export function PlanningView({ notice, ...initial }: PlanningData & { notice?: ReactNode }) {
  const router = useRouter();
  const params = useSearchParams();
  const asked = params.get("week");
  const wanted = mondayOf(asked && ISO_DATE.test(asked) ? asked : initial.week.today);

  const [weeks, setWeeks] = useState<Record<string, Loaded>>(() => ({ [initial.week.monday]: { data: initial, at: stamp() } }));
  const [depot, setDepot] = useState(initial.depot);
  const [shownMonday, setShownMonday] = useState(initial.week.monday);
  // New data from the server (after a save, or back to a week it rendered):
  // it replaces everything loaded, which may be out of date now.
  const [fromServer, setFromServer] = useState(initial.week);
  const [round, setRound] = useState(0);
  if (fromServer !== initial.week) {
    setFromServer(initial.week);
    setWeeks({ [initial.week.monday]: { data: initial, at: stamp() } });
    setRound((r) => r + 1);
  }
  const current = weeks[wanted];
  if (current && shownMonday !== wanted) setShownMonday(wanted);
  const shown = current ?? weeks[shownMonday] ?? { data: initial, at: 0 };
  const board = useMemo(() => ({ ...shown.data, depot }), [shown.data, depot]);

  // Loads that started before the last refresh are dropped when they arrive.
  const roundRef = useRef(round);
  const loading = useRef(new Set<string>());
  const weeksRef = useRef(weeks);
  useEffect(() => {
    roundRef.current = round;
    weeksRef.current = weeks;
  }, [round, weeks]);

  useEffect(() => {
    const load = async (monday: string, mustHave: boolean) => {
      const key = `${round}|${monday}`;
      if (loading.current.has(key)) return;
      loading.current.add(key);
      try {
        const res = await fetch(`/planning/week?w=${monday}`, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as PlanningData;
        if (roundRef.current !== round) return;
        setWeeks((cur) => {
          const next = { ...cur, [data.week.monday]: { data, at: stamp() } };
          const keys = Object.keys(next);
          if (keys.length <= KEEP) return next;
          // Too many: drop the weeks furthest from this one.
          const far = keys.sort((a, b) => Math.abs(Date.parse(b) - Date.parse(wanted)) - Math.abs(Date.parse(a) - Date.parse(wanted)));
          for (const k of far.slice(0, keys.length - KEEP)) delete next[k];
          return next;
        });
      } catch {
        // The week asked for could not load here: let the server render it.
        if (mustHave && roundRef.current === round) router.refresh();
      } finally {
        loading.current.delete(key);
      }
    };
    const have = weeksRef.current;
    const mine = have[wanted];
    if (!mine) void load(wanted, true);
    else if (stamp() - mine.at > FRESH_MS) void load(wanted, false);
    for (const step of [7, -7, 14, -14]) {
      const m = addDays(wanted, step);
      if (!have[m]) void load(m, false);
    }
  }, [wanted, round, router]);

  const pickDepot = (id: string) => {
    setDepot(id);
    document.cookie = `${DEPOT_COOKIE}=${encodeURIComponent(id)}; path=/; max-age=31536000; samesite=lax`;
    const url = new URL(window.location.href);
    url.searchParams.set("depot", id);
    window.history.replaceState(null, "", url);
  };
  const goTo = (monday: string | null) => window.history.pushState(null, "", monday ? `/planning?week=${monday}` : "/planning");

  return <PlanningBoard data={board} onDepot={pickDepot} onWeek={goTo} switching={!current} target={wanted} notice={notice} />;
}

/** One week of the board: tiles, the week bar, depots × days, and the dialogs. */
function PlanningBoard({
  data: all,
  notice,
  onDepot,
  onWeek: goTo,
  switching,
  target,
}: {
  /** The week shown, with the depot picked in the switcher. */
  data: PlanningData;
  notice?: ReactNode;
  onDepot: (id: string) => void;
  /** Another week, or null for this week. */
  onWeek: (monday: string | null) => void;
  /** The week asked for is still loading (shown when it was not loaded ahead). */
  switching: boolean;
  /** The Monday of the week asked for: the arrows step from it, also while it loads. */
  target: string;
}) {
  const t = useT("planning");
  const tc = useT("common");
  const page = useT("pages").app.planning;
  const f = useFormat();
  const { week, canEdit, depot } = all;

  // The board shows the depot picked in the switcher (or all of them). Warnings
  // still see every shift, so a driver planned at another depot is flagged.
  const data = useMemo<PlanningData>(() => {
    if (depot === ALL_DEPOTS) return all;
    const here = (id: string) => id === depot;
    const plannedHere = new Set(all.shifts.filter((s) => here(s.depotId)).map((s) => s.driverId));
    return {
      ...all,
      depots: all.depots.filter((d) => here(d.id)),
      days: all.days.filter((d) => here(d.depotId)),
      shifts: all.shifts.filter((s) => here(s.depotId)),
      drivers: all.drivers.filter((d) => plannedHere.has(d.id) || d.placements.some((p) => here(p.depotId))),
    };
  }, [all, depot]);
  const { depots } = data;

  const pickDepot = onDepot;
  const [open, setOpen] = useState<Open>(null);
  // Dialogs belong to the week they were opened in.
  const [openWeek, setOpenWeek] = useState(week.monday);
  if (openWeek !== week.monday) {
    setOpenWeek(week.monday);
    setOpen(null);
  }
  const [busy, setBusy] = useState(false);

  const days = useMemo(() => dayMap(all.days), [all.days]);
  const look = useMemo(
    () => lookup(all.drivers, all.vehicles, all.shifts, all.elsewhere, all.days),
    [all.drivers, all.vehicles, all.shifts, all.elsewhere, all.days],
  );
  // Every depot this person sees, so names of other depots still show in warnings.
  const depotMap = useMemo(() => new Map(all.depots.map((d) => [d.id, d])), [all.depots]);

  // ── Tiles ──
  const needed = data.days.reduce((n, d) => n + d.needed, 0);
  const planned = data.shifts.length;
  let openSpots = 0;
  for (const d of data.days)
    openSpots += Math.max(0, d.needed - data.shifts.filter((s) => s.depotId === d.depotId && s.day === d.day).length);
  const placed = data.drivers.filter((d) => d.placements.length > 0);
  // Planned shifts from today back that still need their hours confirmed.
  const toConfirm = data.shifts.filter((s) => s.status === "planned" && s.day <= week.today).length;
  const answered = placed.filter((d) => d.link?.answeredAt).length;
  const tiles = [
    { value: needed, label: t.tiles.needed },
    { value: planned, label: t.tiles.planned },
    { value: openSpots, label: t.tiles.open },
    { value: t.tiles.of(answered, placed.length), label: t.tiles.answered },
  ];
  const noStandard = depots.length > 0 && needed === 0 && depots.every((d) => d.standard.every((s) => s.needed === 0));

  const done = (message: string) => {
    setOpen(null);
    toast({ text: message });
  };
  const fail = (error: string) => toast({ text: error, tone: "crit" });
  // ── Drag and drop ──
  const dropDriver = async (driverId: string, depotId: string, day: string) => {
    const driver = look.drivers.get(driverId);
    if (!driver) return;
    const res = await run(() => addShift(defaultsFor(driver, depotId, day, all, days)), t.unreachable);
    if (res.ok) toast({ text: t.shift.added(driver.name) });
    else fail(res.error);
  };
  const moveShift = async (s: PlanShift, depotId: string, day: string) => {
    const driver = look.drivers.get(s.driverId);
    const settings = days.get(dayKey(depotId, day));
    const sameDepot = s.depotId === depotId;
    const input = {
      ...inputOf(s),
      depotId,
      day,
      // Another depot brings the driver's usual route there and that day's times.
      route: sameDepot ? s.route : (driver?.placements.find((p) => p.depotId === depotId)?.route ?? null),
      startsAt: settings?.startsAt ?? s.startsAt,
      endsAt: settings?.endsAt ?? s.endsAt,
      // Another day brings the van the driver had then, unless a different van was picked by hand.
      vehicleId:
        driver && (!s.vehicleId || s.vehicleId === vanOn(driver, s.day))
          ? (freeVanFor(driver, day, all, s.id) ?? s.vehicleId)
          : s.vehicleId,
    };
    const res = await run(() => updateShift(s.id, input), t.unreachable);
    if (res.ok) toast({ text: t.shift.saved });
    else fail(res.error);
  };

  const publish = async () => {
    setBusy(true);
    const res = await run(() => publishWeek(week.monday), t.unreachable);
    setBusy(false);
    if (!res.ok) return fail(res.error);
    done(t.publishDialog.done);
  };

  const showPublish = all.canPublish && (!week.publishedAt || week.changesSincePublish > 0);
  const { publishedAt, publishedBy } = week;
  const publishedLine = useMemo(
    () =>
      publishedAt
        ? t.published(
            `${f.weekdayDay(todayIso(new Date(publishedAt)))} ${new Date(publishedAt).toLocaleTimeString("nl-NL", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit" })}`,
            publishedBy,
          )
        : t.notPublished,
    [publishedAt, publishedBy, f, t],
  );

  return (
    <>
      <Topbar eyebrow={page.eyebrow} heading={page.heading} />

      <div className="tiles" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 16 }}>
        {tiles.map((tile) => (
          <div
            key={tile.label}
            className="glass lift"
            style={{ borderRadius: 22, padding: "14px 18px", display: "flex", alignItems: "center", gap: 14 }}
          >
            {CUBE}
            <div style={{ minWidth: 0 }}>
              <div style={{ font: `700 24px ${F.display}`, letterSpacing: "-.03em", color: "var(--text)" }}>
                <CountUp value={tile.value} />
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{tile.label}</div>
            </div>
          </div>
        ))}
      </div>

      {notice}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button type="button" className="btn2" aria-label={t.prevWeek} onClick={() => goTo(addDays(target, -7))} style={weekBtn}>
            <Icon d="M15 18l-6-6 6-6" />
          </button>
          <div style={{ padding: "0 10px", color: "var(--text)", position: "relative" }}>
            <div style={{ font: `700 17px ${F.display}`, display: "flex", alignItems: "center", gap: 8 }}>
              {week.label}
              {switching && <span className="spin" role="status" aria-label={t.loadingWeek} style={spinner} />}
            </div>
            <div style={{ fontSize: 13, color: "var(--muted)" }}>{week.range}</div>
          </div>
          <button type="button" className="btn2" aria-label={t.nextWeek} onClick={() => goTo(addDays(target, 7))} style={weekBtn}>
            <Icon d="M9 18l6-6-6-6" />
          </button>
          {target !== mondayOf(week.today) && (
            <button type="button" className="btn2" onClick={() => goTo(null)} style={{ ...toolBtn, marginLeft: 4 }}>
              {t.thisWeek}
            </button>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, color: week.publishedAt ? "var(--ok)" : "var(--muted)", fontWeight: 600 }}>{publishedLine}</span>
          <button type="button" className="btn2" onClick={() => setOpen({ kind: "standard" })} style={toolBtn}>
            {t.standardWeek}
          </button>
          {canEdit && (
            <>
              <button type="button" className="btn2" onClick={() => setOpen({ kind: "copy" })} style={toolBtn}>
                {t.copyDay}
              </button>
              <button type="button" className="btn2" onClick={() => setOpen({ kind: "copyWeeks" })} style={toolBtn}>
                {t.copyWeeksButton}
              </button>
            </>
          )}
          {data.canConfirm && week.monday <= week.today && (
            <button
              type="button"
              className="btn2"
              onClick={() => setOpen({ kind: "confirm" })}
              aria-label={toConfirm > 0 ? t.confirm.buttonCount(toConfirm) : undefined}
              style={{ ...toolBtn, display: "inline-flex", alignItems: "center", gap: 8 }}
            >
              {t.confirm.button}
              {toConfirm > 0 && (
                <span aria-hidden="true" style={badge}>
                  {toConfirm}
                </span>
              )}
            </button>
          )}
          {canEdit && week.publishedAt && (
            <button type="button" className="btn2" onClick={() => setOpen({ kind: "text", textKind: "schedule" })} style={toolBtn}>
              {t.sms.textSchedule}
            </button>
          )}
          {showPublish && (
            <button
              type="button"
              className="btn1"
              onClick={() => setOpen({ kind: "publish" })}
              style={{ ...toolBtn, border: 0, background: "var(--btn)", color: "#FFFFFF" }}
            >
              {week.publishedAt ? t.publishChanges(week.changesSincePublish) : t.publish}
            </button>
          )}
        </div>
      </div>

      {all.depots.length > 1 && <DepotSwitch data={all} value={depot} onChange={pickDepot} />}

      {!canEdit && <p style={note}>{t.readOnly}</p>}
      {canEdit && all.limited && <p style={note}>{t.depotSwitch.limited(all.depots.length)}</p>}
      {noStandard && (
        <div
          role="status"
          style={{
            ...note,
            display: "flex",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            background: "var(--info-bg)",
            color: "var(--info)",
          }}
        >
          <span style={{ flex: 1 }}>{t.noStandard}</span>
          <button type="button" className="btn2" onClick={() => setOpen({ kind: "standard" })} style={{ ...toolBtn, height: 36 }}>
            {t.setStandard}
          </button>
        </div>
      )}

      {depots.length === 0 ? (
        <div className="glass" style={{ borderRadius: 24 }}>
          <EmptyState icon={ICONS.planning} title={t.empty.noDepotsTitle}>
            {t.empty.noDepotsBody}
          </EmptyState>
        </div>
      ) : (
        <div className="wrap" aria-busy={switching} style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
          <Board
            data={data}
            look={look}
            days={days}
            onDay={(depotId, day) => setOpen({ kind: "day", depotId, day })}
            onAdd={(depotId, day) => setOpen({ kind: "shift", depotId, day })}
            onShift={(shift) => setOpen({ kind: "shift", depotId: shift.depotId, day: shift.day, shift })}
            onDropDriver={(driverId, depotId, day) => void dropDriver(driverId, depotId, day)}
            onMoveShift={(s, depotId, day) => void moveShift(s, depotId, day)}
          />
        </div>
      )}

      {open?.kind === "shift" && (
        <ShiftDialog
          data={all}
          days={days}
          look={look}
          shift={open.shift}
          depotId={open.depotId}
          day={open.day}
          driverId={open.driverId}
          onClose={() => setOpen(null)}
          onDone={done}
        />
      )}
      {open?.kind === "day" && depotMap.get(open.depotId) && days.get(dayKey(open.depotId, open.day)) && (
        <DayDialog
          depot={depotMap.get(open.depotId)!}
          day={days.get(dayKey(open.depotId, open.day))!}
          week={week}
          boardDepotIds={depot === ALL_DEPOTS ? all.depots.map((d) => d.id) : [open.depotId]}
          canEdit={canEdit}
          onClose={() => setOpen(null)}
          onDone={done}
        />
      )}
      {open?.kind === "text" && (
        <TextDialog
          monday={week.monday}
          kind={open.textKind}
          driverIds={null}
          title={open.textKind === "ask" ? t.sms.askTitle : t.sms.scheduleTitle(week.label)}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === "confirm" && (
        <ConfirmHoursDialog data={data} look={look} days={days} initialDay={null} onClose={() => setOpen(null)} />
      )}
      {open?.kind === "copy" && (
        <CopyDayDialog
          week={week}
          depots={all.depots}
          depotId={depot === ALL_DEPOTS ? null : depot}
          days={data.days}
          shifts={data.shifts}
          onClose={() => setOpen(null)}
          onDone={done}
        />
      )}
      {open?.kind === "copyWeeks" && (
        <CopyWeeksDialog
          week={week}
          depots={all.depots}
          depotId={depot === ALL_DEPOTS ? null : depot}
          onClose={() => setOpen(null)}
          onDone={done}
        />
      )}
      {open?.kind === "standard" && <StandardWeekDialog depots={depots} canEdit={canEdit} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === "driver" && look.drivers.get(open.driverId) && (
        <DriverWeekDialog
          driver={look.drivers.get(open.driverId)!}
          week={week}
          shifts={all.shifts}
          depots={depotMap}
          vehicles={look.vehicles}
          canEdit={canEdit}
          onClose={() => setOpen(null)}
        />
      )}
      <ConfirmDialog
        open={open?.kind === "publish"}
        title={t.publishDialog.title(week.label)}
        icon={ICONS.checkAll}
        confirmLabel={t.publishDialog.confirm}
        cancelLabel={tc.cancel}
        confirmDisabled={busy}
        onConfirm={() => void publish()}
        onCancel={() => setOpen(null)}
      >
        {t.publishDialog.body}
      </ConfirmDialog>
    </>
  );
}

const weekBtn: CSSProperties = {
  width: 44,
  height: 44,
  borderRadius: 12,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  cursor: "pointer",
  display: "grid",
  placeItems: "center",
};

const toolBtn: CSSProperties = {
  height: 42,
  padding: "0 16px",
  borderRadius: 12,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  font: `600 14px ${F.body}`,
  cursor: "pointer",
};

const note: CSSProperties = {
  margin: 0,
  padding: "10px 14px",
  borderRadius: 14,
  background: "var(--chip)",
  color: "var(--text2)",
  fontSize: 13,
};

const badge: CSSProperties = {
  minWidth: 22,
  height: 22,
  padding: "0 6px",
  borderRadius: 11,
  background: "var(--warn-bg)",
  color: "var(--warn)",
  font: `700 12px ${F.body}`,
  display: "inline-grid",
  placeItems: "center",
};

/** Small, quiet: only while a week that was not loaded ahead is on its way. */
const spinner: CSSProperties = {
  width: 14,
  height: 14,
  borderRadius: "50%",
  border: "2px solid var(--line)",
  borderTopColor: "var(--text2)",
  animation: "spin .8s linear infinite",
};
