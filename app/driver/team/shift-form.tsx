"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { capFirst } from "@/lib/dates";
import { depotName, parseDriverOptions, shiftErrorKey, type TeamDepot, type TeamDriverOption, type TeamShift } from "@/lib/driver-team";
import { useFormat, useT } from "@/lib/i18n/client";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { field, muted } from "../_ui/styles";
import { ErrorLine, FieldLabel, SheetHead } from "./sheet-parts";

const TIME = /^\d{2}:\d{2}$/;

/** Minutes from..to of a shift's times; an end at or before the start is the next morning. Null when a time is missing. */
function span(start: string | null, end: string | null): [number, number] | null {
  if (!start || !end || !TIME.test(start.slice(0, 5)) || !TIME.test(end.slice(0, 5))) return null;
  const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const from = min(start);
  let to = min(end);
  if (to <= from) to += 24 * 60;
  return [from, to];
}

/**
 * Adds a shift, or changes one (`shift`), at the team leader's depots: who,
 * which day of the week (today or later), the depot, times, route and a note
 * for the driver. The driver list says who is not free that day, and why.
 * The database checks it all again (voorman_shift_save).
 */
export function ShiftForm({
  shift,
  startDay,
  startDepot,
  days,
  depots,
  times,
  onBusy,
  onSaved,
  onBack,
  onClose,
}: {
  shift: TeamShift | null;
  startDay: string;
  startDepot: string | null;
  /** The days to pick from (today or later, in the week shown). */
  days: string[];
  depots: TeamDepot[];
  /** Times to start with for a new shift (the usual ones that day). */
  times: { start: string; end: string } | null;
  onBusy: (busy: boolean) => void;
  onSaved: (text: string) => void;
  onBack?: () => void;
  onClose: () => void;
}) {
  const tAll = useT("team");
  const t = tAll.form;
  const f = useFormat();
  const router = useRouter();
  const [day, setDay] = useState(shift?.day ?? startDay);
  const [depot, setDepot] = useState(shift?.depotId ?? startDepot ?? depots[0]?.id ?? "");
  const [driver, setDriver] = useState(shift?.driverId ?? "");
  const [start, setStart] = useState(shift?.startsAt ?? times?.start ?? "");
  const [end, setEnd] = useState(shift?.endsAt ?? times?.end ?? "");
  const [route, setRoute] = useState(shift?.route ?? "");
  const [note, setNote] = useState(shift?.note ?? "");
  const [options, setOptions] = useState<{ day: string; list: TeamDriverOption[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Who is free changes per day: ask again when the day changes.
  useEffect(() => {
    let live = true;
    void createDriverBrowserClient()
      .rpc("voorman_drivers", { day })
      .then(({ data, error: err }) => {
        if (!live) return;
        setOptions({ day, list: err || !data ? [] : parseDriverOptions(data as Parameters<typeof parseDriverOptions>[0]) });
      });
    return () => {
      live = false;
    };
  }, [day]);

  const list = options?.day === day ? options.list : null;
  // The driver of the shift being changed is "planned" on its own day: that is this shift.
  const busyOf = (o: TeamDriverOption) => (shift && o.id === shift.driverId && day === shift.day ? null : o.busy);
  const busyText = (o: TeamDriverOption) => {
    const b = busyOf(o);
    return b === "planned" ? t.busy.planned(o.plannedAt) : b ? t.busy[b] : null;
  };
  // Their other shifts that day (not the one being changed): a second route is fine when the times don't overlap.
  const alsoText = (o: TeamDriverOption) => {
    const other = o.planned.filter((p) => p.id !== shift?.id);
    if (!other.length) return null;
    return t.busy.also(
      other
        .map((p) => `${p.startsAt && p.endsAt ? `${p.startsAt}–${p.endsAt}` : (p.startsAt ?? "")} ${p.route ?? p.depot}`.trim())
        .join(", "),
    );
  };
  const picked = list?.find((o) => o.id === driver) ?? null;
  // Their other shifts that day whose times overlap these (unknown times count, as in Planning): allowed, with a warning.
  const mine = span(start, end);
  const clash = (picked?.planned ?? []).filter((p) => {
    if (p.id === shift?.id) return false;
    const other = span(p.startsAt, p.endsAt);
    return !mine || !other || (mine[0] < other[1] && other[0] < mine[1]);
  });
  const dayList = shift && !days.includes(shift.day) ? [shift.day, ...days] : days;

  async function save() {
    if (!driver) {
      setError(t.errors.noDriver);
      return;
    }
    setSaving(true);
    onBusy(true);
    setError(null);
    const { error: err } = await createDriverBrowserClient().rpc("voorman_shift_save", {
      shift: shift?.id ?? null,
      day,
      depot,
      driver,
      starts_at: TIME.test(start) ? start : null,
      ends_at: TIME.test(end) ? end : null,
      route: route.trim() || null,
      note: note.trim() || null,
    });
    setSaving(false);
    onBusy(false);
    if (err) {
      setError(t.errors[shiftErrorKey(err.message, err.details)]);
      return;
    }
    const name = picked?.name ?? shift?.driver ?? "";
    onSaved(shift ? t.saved : t.added(name.split(" ")[0] || name));
    router.refresh();
  }

  return (
    <>
      <SheetHead
        id="team-sheet-title"
        title={shift ? t.titleEdit : t.titleAdd}
        busy={saving}
        backLabel={tAll.vans.back}
        closeLabel={tAll.sheet.close}
        onBack={onBack}
        onClose={onClose}
      />
      <form
        className="drv-scroll"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 14,
          overflowY: "auto",
          maxHeight: "70dvh",
          margin: "0 -4px",
          padding: "2px 4px",
        }}
      >
        <div>
          <FieldLabel htmlFor="sf-day">{t.day}</FieldLabel>
          <select id="sf-day" value={day} onChange={(e) => setDay(e.target.value)} style={field} disabled={saving}>
            {dayList.map((d) => (
              <option key={d} value={d}>
                {capFirst(f.weekdayDay(d))}
              </option>
            ))}
          </select>
        </div>

        <div>
          <FieldLabel htmlFor="sf-driver">{t.driver}</FieldLabel>
          <select id="sf-driver" value={driver} onChange={(e) => setDriver(e.target.value)} style={field} disabled={saving || !list}>
            <option value="">{list ? t.pickDriver : tAll.vans.loading}</option>
            {/* Keep the shift's own driver pickable while the list loads or when they left the team. */}
            {shift && !list?.some((o) => o.id === shift.driverId) && <option value={shift.driverId}>{shift.driver}</option>}
            {list?.map((o) => {
              const why = busyText(o);
              return (
                <option key={o.id} value={o.id} disabled={!!why}>
                  {why
                    ? `${o.name} · ${why}`
                    : alsoText(o)
                      ? `${o.name} · ${alsoText(o)}`
                      : o.licences
                        ? `${o.name} · ${o.licences}`
                        : o.name}
                </option>
              );
            })}
          </select>
          {list && list.length === 0 && <p style={{ ...muted, fontSize: 13, margin: "6px 4px 0" }}>{t.noDrivers}</p>}
        </div>

        {depots.length > 1 && (
          <div>
            <FieldLabel htmlFor="sf-depot">{t.depot}</FieldLabel>
            <select id="sf-depot" value={depot} onChange={(e) => setDepot(e.target.value)} style={field} disabled={saving}>
              {depots.map((d) => (
                <option key={d.id} value={d.id}>
                  {depotName(d)}
                </option>
              ))}
            </select>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          <div>
            <FieldLabel htmlFor="sf-start">{t.start}</FieldLabel>
            <input id="sf-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} style={field} disabled={saving} />
          </div>
          <div>
            <FieldLabel htmlFor="sf-end">{t.end}</FieldLabel>
            <input id="sf-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} style={field} disabled={saving} />
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="sf-route">{t.route}</FieldLabel>
          <input
            id="sf-route"
            value={route}
            onChange={(e) => setRoute(e.target.value)}
            maxLength={60}
            placeholder={t.routeHint}
            autoComplete="off"
            style={field}
            disabled={saving}
          />
        </div>

        <div>
          <FieldLabel htmlFor="sf-note">{t.note}</FieldLabel>
          <textarea
            id="sf-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            rows={2}
            style={{ ...field, height: "auto", minHeight: 72, padding: "10px 12px", resize: "vertical", font: "inherit", fontSize: 16 }}
            disabled={saving}
          />
        </div>

        {!shift && <p style={{ ...muted, fontSize: 13, margin: "-4px 4px 0" }}>{t.vanAfter}</p>}
        {clash.length > 0 && (
          <p
            role="status"
            style={{
              margin: 0,
              padding: "10px 12px",
              borderRadius: 14,
              fontSize: 14,
              fontWeight: 600,
              background: "var(--warn-bg)",
              color: "var(--warn)",
            }}
          >
            {t.busy.overlapWarn(
              clash
                .map((p) => `${p.startsAt && p.endsAt ? `${p.startsAt.slice(0, 5)}–${p.endsAt.slice(0, 5)} ` : ""}${p.route ?? p.depot}`)
                .join(", "),
            )}
          </p>
        )}
        {error && <ErrorLine text={error} />}
        <button type="submit" className="drv-cta press" disabled={saving || !list}>
          {saving ? t.saving : shift ? t.save : t.add}
        </button>
      </form>
    </>
  );
}
