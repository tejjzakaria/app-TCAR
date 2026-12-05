"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { CheckChips, Checkbox, Segmented } from "@/components/Choice";
import { DateField } from "@/components/DateField";
import { Icon, ICONS } from "@/components/Icon";
import { Select } from "@/components/Select";
import { useFormat, useT } from "@/lib/i18n/client";
import { CONTRACT_TYPES, PLACEMENT_TYPES, SYSTEMS } from "@/lib/new-driver";
import type { StepApi } from "./state";
import { card, Field, ghostBtn, Grid, Section, TextInput } from "./ui";

export function WorkStep({ api }: { api: StepApi }) {
  const { form, errors, disabled, ctx, setWork, setPlacement, addPlacement, removePlacement, setExternalId, setContract } = api;
  const w = form.work;
  const t = useT("newDriver").work;
  const tc = useT("common");
  const f = useFormat();
  // ISO weekdays, "1" = Monday … "7" = Sunday.
  const days = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: String(n), label: f.dayShort(n % 7) }));
  const depotOptions = [{ value: "", label: t.chooseDepot }, ...ctx.depots.map((d) => ({ value: d.id, label: d.label, group: d.partner }))];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <Section title={t.planning} note={t.planningNote}>
        <Grid>
          <Field label={t.status} span={3} as="div">
            <Segmented
              label={t.status}
              value={w.status}
              onChange={(v) => setWork("status", v as typeof w.status)}
              disabled={disabled}
              options={[
                { value: "Available", label: "Available", hint: t.availableHint },
                { value: "Starting", label: "Starting", hint: t.startingHint },
              ]}
            />
          </Field>
          <Field label={t.startDate} span={3}>
            <DateField value={w.startedOn} onChange={(v) => setWork("startedOn", v)} disabled={disabled} ariaLabel={t.startDate} />
          </Field>
          <Field label={t.days} span={6} as="div">
            <CheckChips
              label={t.days}
              options={days}
              value={w.availableDays}
              onChange={(v) => setWork("availableDays", v)}
              disabled={disabled}
            />
          </Field>
        </Grid>
      </Section>

      <Section
        title={t.placements}
        note={t.placementsNote}
        action={
          <button type="button" onClick={addPlacement} disabled={disabled} style={ghostBtn}>
            <Icon d={ICONS.plus} size={15} strokeWidth={2.4} />
            {w.placements.length ? t.addAnotherDepot : t.addDepot}
          </button>
        }
      >
        {w.placements.length === 0 ? (
          <div style={{ ...card, fontSize: 13, color: "var(--muted)" }}>{t.noPlacement}</div>
        ) : (
          w.placements.map((pl, i) => (
            <div key={pl.key} style={{ ...card, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center" }}>
                <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{t.placement(i + 1)}</span>
                <button
                  type="button"
                  aria-label={t.removePlacement(i + 1)}
                  onClick={() => removePlacement(pl.key)}
                  disabled={disabled}
                  style={{ ...ghostBtn, color: "var(--muted)", height: 30 }}
                >
                  <Icon d={ICONS.trash} size={15} />
                  {tc.remove}
                </button>
              </div>
              <Grid>
                <Field label={t.depot} span={3} as="div" error={errors[`work.placements.${pl.key}.depotId`]}>
                  <Select
                    ariaLabel={t.depotAria}
                    options={depotOptions}
                    value={pl.depotId}
                    onChange={(v) => setPlacement(pl.key, { depotId: v })}
                    disabled={disabled}
                    height={42}
                  />
                </Field>
                <Field label={t.contract} span={3} as="div">
                  <Segmented
                    label={t.contractType}
                    value={pl.contractType}
                    onChange={(v) => setPlacement(pl.key, { contractType: v as typeof pl.contractType })}
                    disabled={disabled}
                    options={PLACEMENT_TYPES.map((t) => ({ value: t, label: t }))}
                  />
                </Field>
                <Field label={t.startsOn} span={2} hint={pl.startsOn ? undefined : t.startsOnHint}>
                  <DateField
                    value={pl.startsOn}
                    onChange={(v) => setPlacement(pl.key, { startsOn: v })}
                    disabled={disabled}
                    ariaLabel={t.placementStartsOn}
                  />
                </Field>
                <Field label={t.route} span={2}>
                  <TextInput value={pl.route} onChange={(v) => setPlacement(pl.key, { route: v })} disabled={disabled} placeholder="M58" />
                </Field>
                <Field label={t.partnerRef} span={2} hint={t.partnerRefHint}>
                  <TextInput value={pl.partnerRef} onChange={(v) => setPlacement(pl.key, { partnerRef: v })} disabled={disabled} mono />
                </Field>
              </Grid>
            </div>
          ))
        )}
      </Section>

      <Section title={t.systems} note={t.systemsNote}>
        <Grid>
          {SYSTEMS.map((s) => (
            <Field key={s} label={s} span={s === "ADP" || s === "Shiftbase" ? 3 : 2}>
              <TextInput value={w.externalIds[s]} onChange={(v) => setExternalId(s, v)} disabled={disabled} mono />
            </Field>
          ))}
        </Grid>
      </Section>

      {ctx.canSavePrivate && (
        <Section title={t.contractSection} note={t.contractNote}>
          <Checkbox
            checked={w.addContract}
            onChange={(v) => {
              setWork("addContract", v);
              if (v && !w.contract.startsOn && w.startedOn) setContract("startsOn", w.startedOn);
            }}
            disabled={disabled}
            label={t.addContract}
            hint={t.addContractHint}
          />
          {w.addContract && (
            <Grid>
              <Field label={t.employer} span={3} error={errors["work.contract.employer"]}>
                <TextInput value={w.contract.employer} onChange={(v) => setContract("employer", v)} disabled={disabled} />
              </Field>
              <Field label={t.type} span={3} as="div">
                <Select
                  ariaLabel={t.contractType}
                  options={CONTRACT_TYPES.map((t) => ({ value: t, label: t }))}
                  value={w.contract.type}
                  onChange={(v) => setContract("type", v as typeof w.contract.type)}
                  disabled={disabled}
                  height={42}
                />
              </Field>
              <Field label={t.hoursPerWeek} span={2} error={errors["work.contract.hoursPerWeek"]}>
                <TextInput
                  inputMode="decimal"
                  value={w.contract.hoursPerWeek}
                  onChange={(v) => setContract("hoursPerWeek", v)}
                  disabled={disabled}
                  placeholder="40"
                />
              </Field>
              <Field label={t.contractStartsOn} span={2} error={errors["work.contract.startsOn"]}>
                <DateField
                  value={w.contract.startsOn}
                  onChange={(v) => setContract("startsOn", v)}
                  disabled={disabled}
                  ariaLabel={t.contractStartsOnAria}
                />
              </Field>
              <Field label={t.endsOn} span={2} error={errors["work.contract.endsOn"]} hint={w.contract.endsOn ? undefined : t.endsOnHint}>
                <DateField
                  value={w.contract.endsOn}
                  onChange={(v) => setContract("endsOn", v)}
                  disabled={disabled}
                  min={w.contract.startsOn || undefined}
                  ariaLabel={t.contractEndsOnAria}
                />
              </Field>
            </Grid>
          )}
        </Section>
      )}
    </div>
  );
}
