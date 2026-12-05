"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { Checkbox, Segmented } from "@/components/Choice";
import { DateField } from "@/components/DateField";
import { formatIban, isIban } from "@/lib/validate";
import type { PrivateInput } from "@/lib/new-driver";
import type { StepApi } from "./state";
import { Field, Grid, Section, TextInput } from "./ui";

export function PrivateStep({ api }: { api: StepApi }) {
  const { form, marks, errors, disabled, setPriv } = api;
  const v = form.priv;
  const f = (k: keyof PrivateInput) => ({ fromDoc: marks.has(`priv.${k}`), error: errors[`priv.${k}`] });
  const text = (k: keyof PrivateInput, opts: { placeholder?: string; mono?: boolean; type?: string } = {}) => (
    <TextInput
      value={v[k] as string}
      onChange={(val) => setPriv(k, val as never)}
      disabled={disabled}
      placeholder={opts.placeholder}
      mono={opts.mono}
      type={opts.type}
    />
  );
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <Section
        title="PERSONAL"
        note="Only people allowed to see private details can see this step's details. BSN, IBAN and ID numbers are stored encrypted."
      >
        <Grid>
          <Field label="Date of birth" span={2} {...f("dateOfBirth")}>
            <DateField
              value={v.dateOfBirth}
              onChange={(d) => setPriv("dateOfBirth", d)}
              disabled={disabled}
              max={today}
              pickYearFirst
              ariaLabel="Date of birth"
            />
          </Field>
          <Field label="Nationality" span={2} {...f("nationality")}>
            {text("nationality", { placeholder: "Dutch, Polish…" })}
          </Field>
          <Field label="EU citizen" span={2} as="div" {...f("euCitizen")} hint="EU, EEA or Swiss: no work permit needed.">
            <Segmented
              label="EU citizen"
              value={v.euCitizen}
              onChange={(val) => setPriv("euCitizen", val as PrivateInput["euCitizen"])}
              disabled={disabled}
              options={[
                { value: "yes", label: "Yes" },
                { value: "no", label: "No" },
                { value: "", label: "Unknown" },
              ]}
            />
          </Field>
        </Grid>
      </Section>

      <Section title="ADDRESS">
        <Grid>
          <Field label="Street and number" span={4} {...f("street")}>
            {text("street")}
          </Field>
          <Field label="Postcode" span={2} {...f("postcode")}>
            {text("postcode", { placeholder: "1012 AB" })}
          </Field>
          <Field label="City" span={3} {...f("city")}>
            {text("city")}
          </Field>
          <Field label="Country" span={3} {...f("country")}>
            {text("country", { placeholder: "Netherlands" })}
          </Field>
          <Field label="Private email" span={6} {...f("privateEmail")}>
            {text("privateEmail", { type: "email" })}
          </Field>
        </Grid>
      </Section>

      <Section title="PAYROLL">
        <Grid>
          <Field label="BSN" span={2} {...f("bsn")}>
            {text("bsn", { mono: true, placeholder: "9 digits" })}
          </Field>
          <Field label="IBAN" span={4} {...f("iban")} hint={isIban(v.iban) ? formatIban(v.iban) : undefined}>
            <TextInput
              value={v.iban}
              onChange={(val) => setPriv("iban", val)}
              disabled={disabled}
              mono
              placeholder="NL91 ABNA 0417 1643 00"
            />
          </Field>
          <Field label="Payroll tax credit" span={4} as="div" {...f("payrollTaxCredit")}>
            <Checkbox
              checked={v.payrollTaxCredit}
              onChange={(c) => setPriv("payrollTaxCredit", c)}
              disabled={disabled}
              label="Apply the payroll tax credit (loonheffingskorting)"
              hint="Only with one employer at a time."
            />
          </Field>
          {v.payrollTaxCredit && (
            <Field label="From" span={2}>
              <DateField
                value={v.payrollTaxCreditFrom}
                onChange={(d) => setPriv("payrollTaxCreditFrom", d)}
                disabled={disabled}
                ariaLabel="Payroll tax credit from"
              />
            </Field>
          )}
        </Grid>
      </Section>

      <Section title="WORK PERMIT AND RNI" note="RNI: the BSN registration for people who do not live in the Netherlands.">
        <Grid>
          <Field label="Work permit" span={4} {...f("workPermit")}>
            {text("workPermit", { placeholder: "Free to work, no work permit needed" })}
          </Field>
          <Field label="Valid until" span={2} {...f("workPermitUntil")}>
            <DateField
              value={v.workPermitUntil}
              onChange={(d) => setPriv("workPermitUntil", d)}
              disabled={disabled}
              ariaLabel="Work permit valid until"
            />
          </Field>
          <Field label="RNI registered on" span={3} {...f("rniRegisteredOn")}>
            <DateField
              value={v.rniRegisteredOn}
              onChange={(d) => setPriv("rniRegisteredOn", d)}
              disabled={disabled}
              ariaLabel="RNI registered on"
            />
          </Field>
          <Field label="RNI ends on" span={3} {...f("rniEndsOn")}>
            <DateField
              value={v.rniEndsOn}
              onChange={(d) => setPriv("rniEndsOn", d)}
              disabled={disabled}
              min={v.rniRegisteredOn || undefined}
              ariaLabel="RNI ends on"
            />
          </Field>
        </Grid>
      </Section>

      <Section title="EMERGENCY CONTACT">
        <Grid>
          <Field label="Name" span={2} {...f("emergencyName")}>
            {text("emergencyName")}
          </Field>
          <Field label="Phone" span={2} {...f("emergencyPhone")}>
            {text("emergencyPhone", { type: "tel" })}
          </Field>
          <Field label="Relation" span={2} {...f("emergencyRelation")}>
            {text("emergencyRelation", { placeholder: "Partner, brother…" })}
          </Field>
        </Grid>
      </Section>
    </div>
  );
}
