"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useMemo, useState } from "react";
import { Select, type SelectOption } from "@/components/Select";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { addShift, removeShift, updateShift, type ShiftInput } from "./actions";
import { btn1, btn2, btnDanger, label, PlanDialog, WarningList } from "./Dialog";
import { dayKey, defaultsFor, freeVanFor, inputOf, joinRoutes, routesAt, run, splitRoutes, vanOn } from "./plan";
import type { PlanDay, PlanDriver, PlanShift, PlanningData } from "./types";
import { depotName, describe, isSerious, plannedOn, shiftWarnings, type Lookup } from "./warnings";

/**
 * Plans a driver (from a cell's +, with the depot and day set) or changes a
 * planned shift: day, depot, route, van, times and note, or takes the driver
 * off the day.
 */
export function ShiftDialog({
  data,
  days,
  look,
  shift,
  depotId,
  day,
  driverId,
  onClose,
  onDone,
}: {
  data: PlanningData;
  days: Map<string, PlanDay>;
  look: Lookup;
  /** The shift to change; leave out to plan someone new. */
  shift?: PlanShift;
  depotId: string;
  day: string;
  /** A new shift for this driver (from the side panel), with their usual route and van. */
  driverId?: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const t = useT("planning");
  const tc = useT("common");
  const f = useFormat();
  const [form, setForm] = useState<ShiftInput>(() => {
    if (shift) {
      // A shift planned without a van gets the driver's own van for that day, if it is free.
      const own = shift.vehicleId ? null : look.drivers.get(shift.driverId);
      return { ...inputOf(shift), vehicleId: shift.vehicleId ?? (own ? freeVanFor(own, shift.day, data, shift.id) : null) };
    }
    const preset = driverId ? look.drivers.get(driverId) : undefined;
    if (preset) return defaultsFor(preset, depotId, day, data, days);
    return { day, depotId, driverId: "", route: null, vehicleId: null, startsAt: null, endsAt: null, note: null };
  });
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const depots = useMemo(() => new Map(data.depots.map((d) => [d.id, d])), [data.depots]);
  const driver = look.drivers.get(form.driverId);
  const set = (patch: Partial<ShiftInput>) => {
    setError(null);
    setForm((cur) => ({ ...cur, ...patch }));
  };

  // Drivers to pick from, grouped by how well they fit this depot and day.
  const driverOptions = useMemo<SelectOption[]>(() => {
    const plannedThatDay = plannedOn(look, form.day, shift?.id);
    const rank = (d: PlanDriver) => {
      const here = d.placements.some((p) => p.depotId === form.depotId);
      const a = d.availability[form.day];
      if (plannedThatDay.has(d.id)) return 4;
      if (a === false) return 3;
      if (here && a === true) return 0;
      if (here) return 1;
      return 2;
    };
    const groups = [t.shift.groupHereYes, t.shift.groupHereNoAnswer, t.shift.groupOther, t.shift.groupNo, t.shift.groupPlanned];
    return data.drivers
      .map((d) => ({ d, r: rank(d) }))
      .sort((a, b) => a.r - b.r || a.d.name.localeCompare(b.d.name))
      .map(({ d, r }) => ({ value: d.id, label: d.name, group: groups[r] }));
  }, [data.drivers, form.day, form.depotId, look, shift?.id, t]);

  const vanOptions = useMemo<SelectOption[]>(() => {
    const usual = driver ? vanOn(driver, form.day) : null;
    const list = [...data.vehicles].sort((a, b) => Number(b.id === usual) - Number(a.id === usual));
    return [
      { value: "", label: t.shift.noVan },
      ...list.map((v) => ({
        value: v.id,
        label: `${t.shift.vanLabel(v.plate, v.label)}${v.id === usual ? ` (${t.shift.usual})` : ""}`,
      })),
    ];
  }, [data.vehicles, driver, form.day, t]);

  const routes = useMemo(() => routesAt(form.depotId, data.drivers), [form.depotId, data.drivers]);
  const picked = splitRoutes(form.route);
  const isPicked = (r: string) => picked.some((p) => p.toUpperCase() === r.toUpperCase());
  // A chip adds its route to the ones typed, or takes it off again.
  const toggleRoute = (r: string) =>
    set({ route: joinRoutes(isPicked(r) ? picked.filter((p) => p.toUpperCase() !== r.toUpperCase()) : [...picked, r]) });
  const warnings = driver
    ? shiftWarnings(
        {
          id: shift?.id ?? "new",
          ...form,
          route: form.route,
          note: form.note ?? null,
          status: shift?.status ?? "planned",
          changedSincePublish: false,
          worked: null,
          clock: null,
          vanCheck: null,
        },
        look,
      ).map((w) => ({ text: describe(w, t, f, depots), serious: isSerious(w) }))
    : [];

  const pickDriver = (id: string) => {
    const d = look.drivers.get(id);
    if (!d) return;
    // New pick: start from their usual route and van here, keep the chosen day and depot.
    set(defaultsFor(d, form.depotId, form.day, data, days, shift?.id));
  };

  const moveTo = (patch: Partial<Pick<ShiftInput, "day" | "depotId">>) => {
    const next = { ...form, ...patch };
    const d = look.drivers.get(next.driverId);
    const settings = days.get(dayKey(next.depotId, next.day));
    // Another day brings the van the driver had then, unless a different van was picked by hand.
    const van =
      patch.day && d && (!form.vehicleId || form.vehicleId === vanOn(d, form.day))
        ? { vehicleId: freeVanFor(d, patch.day, data, shift?.id) ?? form.vehicleId }
        : {};
    // A new depot brings its usual route and times; the van stays.
    if (patch.depotId && d)
      set({
        ...patch,
        route: d.placements.find((p) => p.depotId === patch.depotId)?.route ?? null,
        startsAt: settings?.startsAt ?? null,
        endsAt: settings?.endsAt ?? null,
      });
    else set({ ...patch, ...van });
  };

  const save = async () => {
    if (!form.driverId) return setError(t.shift.pickDriver);
    setBusy("save");
    const res = await run(() => (shift ? updateShift(shift.id, form) : addShift(form)), t.unreachable);
    setBusy(null);
    if (!res.ok) return setError(res.error);
    onDone(shift ? t.shift.saved : t.shift.added(driver?.name ?? ""));
  };

  const remove = async () => {
    if (!shift) return;
    setBusy("remove");
    const res = await run(() => removeShift(shift.id), t.unreachable);
    setBusy(null);
    if (!res.ok) return setError(res.error);
    onDone(data.week.publishedAt ? t.shift.removedPublished : t.shift.removed);
  };

  // Confirmed or no-show shifts are changed under Confirm hours.
  const editable = data.canEdit && (!shift || shift.status === "planned");
  const settledNote =
    shift?.status === "confirmed"
      ? t.shift.confirmedNote(shift.worked ? f.num(shift.worked.hours, 2) : "?")
      : shift?.status === "no_show"
        ? t.shift.noShowNote
        : null;
  const depot = depots.get(form.depotId);
  return (
    <PlanDialog
      title={shift || driverId ? t.shift.editTitle(driver?.name ?? "") : t.shift.addTitle}
      subtitle={`${depotName(depot)} · ${f.weekdayDay(form.day)}`}
      busy={busy !== null}
      error={error}
      onClose={onClose}
      onSubmit={() => void save()}
      footer={
        <>
          {shift && editable && (
            <button
              type="button"
              className="btn2"
              onClick={() => void remove()}
              disabled={busy !== null}
              style={{ ...btnDanger, marginRight: "auto" }}
            >
              {busy === "remove" ? t.shift.removing : t.shift.remove}
            </button>
          )}
          <button type="button" className="btn2" onClick={onClose} disabled={busy !== null} style={btn2}>
            {editable ? tc.cancel : tc.close}
          </button>
          {editable && (
            <button type="submit" className="btn1" disabled={busy !== null} style={{ ...btn1, opacity: busy ? 0.6 : 1 }}>
              {busy === "save" ? t.shift.saving : shift ? t.shift.save : t.shift.add}
            </button>
          )}
        </>
      }
    >
      {settledNote && (
        <p
          role="status"
          style={{ margin: 0, padding: "8px 12px", borderRadius: 12, fontSize: 13, background: "var(--chip)", color: "var(--text2)" }}
        >
          {settledNote}
        </p>
      )}
      <fieldset
        disabled={!editable || busy !== null}
        style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 14 }}
      >
        {!shift && !driverId && (
          <div style={label}>
            <span>{t.shift.driver}</span>
            <Select
              ariaLabel={t.shift.driver}
              options={driverOptions}
              value={form.driverId}
              onChange={pickDriver}
              placeholder={t.shift.pickDriver}
              autoOpen
            />
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
          <div style={label}>
            <span>{t.shift.day}</span>
            <Select
              ariaLabel={t.shift.day}
              value={form.day}
              onChange={(v) => moveTo({ day: v })}
              options={data.week.days.map((d) => ({ value: d.iso, label: f.weekdayDay(d.iso) }))}
              disabled={!editable}
            />
          </div>
          <div style={label}>
            <span>{t.shift.depot}</span>
            <Select
              ariaLabel={t.shift.depot}
              value={form.depotId}
              onChange={(v) => moveTo({ depotId: v })}
              options={data.depots.map((d) => ({ value: d.id, label: depotName(d), group: d.partner }))}
              disabled={!editable}
            />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
          <label style={label}>
            {t.shift.route}
            <input
              className="fld"
              maxLength={60}
              value={form.route ?? ""}
              onChange={(e) => set({ route: e.target.value || null })}
              onBlur={() => set({ route: joinRoutes(splitRoutes(form.route)) })}
              placeholder={t.shift.routePlaceholder}
              autoComplete="off"
            />
          </label>
          <div style={label}>
            <span>{t.shift.van}</span>
            <Select
              ariaLabel={t.shift.van}
              value={form.vehicleId ?? ""}
              onChange={(v) => set({ vehicleId: v || null })}
              options={vanOptions}
              placeholder={t.shift.noVan}
              disabled={!editable}
            />
          </div>
        </div>
        {routes.length > 0 && editable && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginTop: -6 }}>
            <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.shift.routeHint}</span>
            {routes.slice(0, 24).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => toggleRoute(r)}
                aria-pressed={isPicked(r)}
                style={{
                  height: 26,
                  padding: "0 9px",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: isPicked(r) ? "var(--btn)" : "var(--field)",
                  color: isPicked(r) ? "#FFFFFF" : "var(--text2)",
                  font: `600 12px ${F.mono}`,
                  cursor: "pointer",
                }}
              >
                {r}
              </button>
            ))}
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <label style={label}>
            {t.shift.start}
            <input className="fld" type="time" value={form.startsAt ?? ""} onChange={(e) => set({ startsAt: e.target.value || null })} />
          </label>
          <label style={label}>
            {t.shift.end}
            <input className="fld" type="time" value={form.endsAt ?? ""} onChange={(e) => set({ endsAt: e.target.value || null })} />
          </label>
        </div>
        <label style={label}>
          {t.shift.note}
          <input
            className="fld"
            maxLength={500}
            value={form.note ?? ""}
            onChange={(e) => set({ note: e.target.value || null })}
            autoComplete="off"
          />
        </label>
      </fieldset>
      <WarningList items={warnings} />
    </PlanDialog>
  );
}
