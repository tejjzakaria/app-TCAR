"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, useTransition, type CSSProperties } from "react";
import { useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { setDriverVoorman } from "../actions";
import { AppDialog, AskRow, btnPrimary, btnSecondary, Section } from "./app-access";

/**
 * The driver's team leader (voorman) role: the depots they lead (none = not a
 * team leader) and every depot to pick from. Null when the database has no
 * such role yet (migration 20261209070000).
 */
export type VoormanState = {
  depots: string[];
  options: { id: string; partner: string; city: string }[];
} | null;

const TEAM_ICON = "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8";

/**
 * "Team leader" on the driver's profile: a dialog to make the driver a team
 * leader of one or more depots, change the depots, or end the role (untick
 * every depot). Needs Drivers "edit"; others see the dialog read-only.
 */
export function VoormanAccess({
  driverId,
  driverName,
  employment,
  hasApp,
  state,
  canEdit,
  style,
}: {
  driverId: string;
  driverName: string;
  employment: string;
  hasApp: boolean;
  state: NonNullable<VoormanState>;
  canEdit: boolean;
  style: CSSProperties;
}) {
  const t = useT("driver").voorman;
  const tc = useT("common");
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>(state.depots);
  const [pending, start] = useTransition();

  const active = employment === "Onboarding" || employment === "Active";
  const blocked = !canEdit ? t.noRights : !active && state.depots.length === 0 ? t.inactive : null;
  const editable = !blocked && !pending;
  const on = state.depots.length > 0;
  const changed = [...picked].sort().join("|") !== [...state.depots].sort().join("|");

  const openDialog = () => {
    setPicked(state.depots);
    setOpen(true);
  };

  const save = () =>
    start(async () => {
      const res = await setDriverVoorman(driverId, picked);
      if (!res.ok) return void toast({ text: res.error, tone: "crit" });
      setOpen(false);
      toast({ text: picked.length ? t.saved(driverName) : t.removed(driverName) });
    });

  // Depots under their partner, partners in order.
  const partners = [...new Set(state.options.map((o) => o.partner))];
  const status = on
    ? { text: `${t.on} · ${t.depotsCount(state.depots.length)}`, tone: "var(--ok)" }
    : { text: t.depotsCount(0), tone: "var(--muted)" };

  return (
    <>
      <button type="button" className="btn2" style={{ ...style, gap: 8, cursor: "pointer" }} onClick={openDialog}>
        {on && <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--ok)", flex: "none" }} />}
        {t.button}
      </button>

      <AppDialog
        open={open}
        title={t.title}
        subtitle={driverName}
        status={status}
        icon={TEAM_ICON}
        onClose={() => setOpen(false)}
        onSubmit={() => editable && changed && save()}
        footer={
          <>
            <span style={{ flex: 1 }} />
            <button type="button" className="btn2" onClick={() => setOpen(false)} style={btnSecondary}>
              {tc.cancel}
            </button>
            <button
              type="submit"
              className="btnl"
              disabled={!editable || !changed}
              style={{ ...btnPrimary, opacity: !editable || !changed ? 0.5 : 1, cursor: !editable || !changed ? "default" : "pointer" }}
            >
              {t.save}
            </button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: "var(--muted)" }}>{t.intro}</p>
        {(blocked || !hasApp) && (
          <p role="status" style={{ margin: 0, padding: "10px 14px", borderRadius: 12, background: "var(--chip)", color: "var(--warn)", fontWeight: 600, fontSize: 13 }}>
            {blocked ?? t.noApp(driverName)}
          </p>
        )}
        <Section title={t.depots} aside={t.depotsCount(picked.length)}>
          {partners.map((partner) => {
            const depots = state.options.filter((o) => o.partner === partner);
            return (
              <div
                key={partner}
                role="group"
                aria-label={partner}
                style={{ display: "flex", flexDirection: "column", borderRadius: 14, border: "1px solid var(--line)", overflow: "hidden" }}
              >
                <div style={{ padding: "8px 12px", fontSize: 12, fontWeight: 700, color: "var(--muted)", background: "var(--head)" }}>{partner}</div>
                {depots.map((d) => (
                  <AskRow
                    key={d.id}
                    label={d.city}
                    checked={picked.includes(d.id)}
                    first={false}
                    disabled={!editable}
                    badge={null}
                    files={null}
                    onChange={(next) => setPicked((cur) => (next ? [...cur, d.id] : cur.filter((x) => x !== d.id)))}
                  />
                ))}
              </div>
            );
          })}
          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: "var(--muted)" }}>{t.depotsHint}</p>
        </Section>
      </AppDialog>
    </>
  );
}
