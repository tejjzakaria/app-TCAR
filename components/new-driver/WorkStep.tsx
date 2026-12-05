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
import { CONTRACT_TYPES, PLACEMENT_TYPES, SYSTEMS } from "@/lib/new-driver";
import type { StepApi } from "./state";
import { card, Field, ghostBtn, Grid, Section, TextInput } from "./ui";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d, i) => ({ value: String(i + 1), label: d }));

export function WorkStep({ api }: { api: StepApi }) {
  const { form, errors, disabled, ctx, setWork, setPlacement, addPlacement, removePlacement, setExternalId, setContract } = api;
  const w = form.work;
  const depotOptions = [
    { value: "", label: "Choose a depot…" },
    ...ctx.depots.map((d) => ({ value: d.id, label: d.label, group: d.partner })),
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <Section title="PLANNING" note="New drivers are saved as Onboarding. Planning sees the status and the days they can work.">
        <Grid>
          <Field label="Status" span={3} as="div">
            <Segmented
              label="Status"
              value={w.status}
              onChange={(v) => setWork("status", v as typeof w.status)}
              disabled={disabled}
              options={[
                { value: "Available", label: "Available", hint: "Can be planned now" },
                { value: "Starting", label: "Starting", hint: "Starts on the start date" },
              ]}
            />
          </Field>
          <Field label="Start date" span={3}>
            <DateField value={w.startedOn} onChange={(v) => setWork("startedOn", v)} disabled={disabled} ariaLabel="Start date" />
          </Field>
          <Field label="Days the driver can work" span={6} as="div">
            <CheckChips
              label="Days the driver can work"
              options={DAYS}
              value={w.availableDays}
              onChange={(v) => setWork("availableDays", v)}
              disabled={disabled}
            />
          </Field>
        </Grid>
      </Section>

      <Section
        title="PLACEMENTS"
        note="The partner depots the driver works at. A driver can work for several partners."
        action={
          <button type="button" onClick={addPlacement} disabled={disabled} style={ghostBtn}>
            <Icon d={ICONS.plus} size={15} strokeWidth={2.4} />
            {w.placements.length ? "Add another depot" : "Add a depot"}
          </button>
        }
      >
        {w.placements.length === 0 ? (
          <div style={{ ...card, fontSize: 13, color: "var(--muted)" }}>
            No placement yet. You can also place the driver later on the Placements page.
          </div>
        ) : (
          w.placements.map((pl, i) => (
            <div key={pl.key} style={{ ...card, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center" }}>
                <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>Placement {i + 1}</span>
                <button
                  type="button"
                  aria-label={`Remove placement ${i + 1}`}
                  onClick={() => removePlacement(pl.key)}
                  disabled={disabled}
                  style={{ ...ghostBtn, color: "var(--muted)", height: 30 }}
                >
                  <Icon d={ICONS.trash} size={15} />
                  Remove
                </button>
              </div>
              <Grid>
                <Field label="Depot *" span={3} as="div" error={errors[`work.placements.${pl.key}.depotId`]}>
                  <Select
                    ariaLabel="Depot"
                    options={depotOptions}
                    value={pl.depotId}
                    onChange={(v) => setPlacement(pl.key, { depotId: v })}
                    disabled={disabled}
                    height={42}
                  />
                </Field>
                <Field label="Contract" span={3} as="div">
                  <Segmented
                    label="Contract type"
                    value={pl.contractType}
                    onChange={(v) => setPlacement(pl.key, { contractType: v as typeof pl.contractType })}
                    disabled={disabled}
                    options={PLACEMENT_TYPES.map((t) => ({ value: t, label: t }))}
                  />
                </Field>
                <Field label="Starts on" span={2} hint={pl.startsOn ? undefined : "Empty: the start date."}>
                  <DateField
                    value={pl.startsOn}
                    onChange={(v) => setPlacement(pl.key, { startsOn: v })}
                    disabled={disabled}
                    ariaLabel="Placement starts on"
                  />
                </Field>
                <Field label="Route" span={2}>
                  <TextInput value={pl.route} onChange={(v) => setPlacement(pl.key, { route: v })} disabled={disabled} placeholder="M58" />
                </Field>
                <Field label="Partner's own ID" span={2} hint="FedEx ID, Amazon transporter ID…">
                  <TextInput value={pl.partnerRef} onChange={(v) => setPlacement(pl.key, { partnerRef: v })} disabled={disabled} mono />
                </Field>
              </Grid>
            </div>
          ))
        )}
      </Section>

      <Section title="NUMBERS IN OTHER SYSTEMS" note="The driver's number in payroll and time tracking, so imports match them.">
        <Grid>
          {SYSTEMS.map((s) => (
            <Field key={s} label={s} span={s === "ADP" || s === "Shiftbase" ? 3 : 2}>
              <TextInput value={w.externalIds[s]} onChange={(v) => setExternalId(s, v)} disabled={disabled} mono />
            </Field>
          ))}
        </Grid>
      </Section>

      {ctx.canSavePrivate && (
        <Section title="CONTRACT" note="Only people allowed to see contracts see this.">
          <Checkbox
            checked={w.addContract}
            onChange={(v) => {
              setWork("addContract", v);
              if (v && !w.contract.startsOn && w.startedOn) setContract("startsOn", w.startedOn);
            }}
            disabled={disabled}
            label="Add the first contract"
            hint="Leave this off when the contract is not signed yet."
          />
          {w.addContract && (
            <Grid>
              <Field label="Employer *" span={3} error={errors["work.contract.employer"]}>
                <TextInput value={w.contract.employer} onChange={(v) => setContract("employer", v)} disabled={disabled} />
              </Field>
              <Field label="Type" span={3} as="div">
                <Select
                  ariaLabel="Contract type"
                  options={CONTRACT_TYPES.map((t) => ({ value: t, label: t }))}
                  value={w.contract.type}
                  onChange={(v) => setContract("type", v as typeof w.contract.type)}
                  disabled={disabled}
                  height={42}
                />
              </Field>
              <Field label="Hours per week" span={2} error={errors["work.contract.hoursPerWeek"]}>
                <TextInput
                  inputMode="decimal"
                  value={w.contract.hoursPerWeek}
                  onChange={(v) => setContract("hoursPerWeek", v)}
                  disabled={disabled}
                  placeholder="40"
                />
              </Field>
              <Field label="Starts on *" span={2} error={errors["work.contract.startsOn"]}>
                <DateField
                  value={w.contract.startsOn}
                  onChange={(v) => setContract("startsOn", v)}
                  disabled={disabled}
                  ariaLabel="Contract starts on"
                />
              </Field>
              <Field
                label="Ends on"
                span={2}
                error={errors["work.contract.endsOn"]}
                hint={w.contract.endsOn ? undefined : "Empty: no end date."}
              >
                <DateField
                  value={w.contract.endsOn}
                  onChange={(v) => setContract("endsOn", v)}
                  disabled={disabled}
                  min={w.contract.startsOn || undefined}
                  ariaLabel="Contract ends on"
                />
              </Field>
            </Grid>
          )}
        </Section>
      )}
    </div>
  );
}
