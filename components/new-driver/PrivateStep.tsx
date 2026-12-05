"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { Checkbox, Segmented } from "@/components/Choice";
import { DateField } from "@/components/DateField";
import { useT } from "@/lib/i18n/client";
import { formatIban, isIban } from "@/lib/validate";
import type { PrivateInput } from "@/lib/new-driver";
import type { StepApi } from "./state";
import { Field, Grid, Section, TextInput } from "./ui";

export function PrivateStep({ api }: { api: StepApi }) {
  const { form, marks, errors, disabled, setPriv } = api;
  const v = form.priv;
  const t = useT("newDriver").priv;
  const tc = useT("common");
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
      <Section title={t.personal} note={t.personalNote}>
        <Grid>
          <Field label={t.dateOfBirth} span={2} {...f("dateOfBirth")}>
            <DateField
              value={v.dateOfBirth}
              onChange={(d) => setPriv("dateOfBirth", d)}
              disabled={disabled}
              max={today}
              pickYearFirst
              ariaLabel={t.dateOfBirth}
            />
          </Field>
          <Field label={t.nationality} span={2} {...f("nationality")}>
            {text("nationality", { placeholder: t.nationalityPlaceholder })}
          </Field>
          <Field label={t.euCitizen} span={2} as="div" {...f("euCitizen")} hint={t.euCitizenHint}>
            <Segmented
              label={t.euCitizen}
              value={v.euCitizen}
              onChange={(val) => setPriv("euCitizen", val as PrivateInput["euCitizen"])}
              disabled={disabled}
              options={[
                { value: "yes", label: tc.yes },
                { value: "no", label: tc.no },
                { value: "", label: tc.unknown },
              ]}
            />
          </Field>
        </Grid>
      </Section>

      <Section title={t.address}>
        <Grid>
          <Field label={t.street} span={4} {...f("street")}>
            {text("street")}
          </Field>
          <Field label={t.postcode} span={2} {...f("postcode")}>
            {text("postcode", { placeholder: "1012 AB" })}
          </Field>
          <Field label={t.city} span={3} {...f("city")}>
            {text("city")}
          </Field>
          <Field label={t.country} span={3} {...f("country")}>
            {text("country", { placeholder: t.countryPlaceholder })}
          </Field>
          <Field label={t.privateEmail} span={6} {...f("privateEmail")}>
            {text("privateEmail", { type: "email" })}
          </Field>
        </Grid>
      </Section>

      <Section title={t.payroll}>
        <Grid>
          <Field label="BSN" span={2} {...f("bsn")}>
            {text("bsn", { mono: true, placeholder: t.bsnPlaceholder })}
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
          <Field label={t.taxCredit} span={4} as="div" {...f("payrollTaxCredit")}>
            <Checkbox
              checked={v.payrollTaxCredit}
              onChange={(c) => setPriv("payrollTaxCredit", c)}
              disabled={disabled}
              label={t.taxCreditApply}
              hint={t.taxCreditHint}
            />
          </Field>
          {v.payrollTaxCredit && (
            <Field label={t.from} span={2}>
              <DateField
                value={v.payrollTaxCreditFrom}
                onChange={(d) => setPriv("payrollTaxCreditFrom", d)}
                disabled={disabled}
                ariaLabel={t.taxCreditFrom}
              />
            </Field>
          )}
        </Grid>
      </Section>

      <Section title={t.permitSection} note={t.permitNote}>
        <Grid>
          <Field label={t.workPermit} span={4} {...f("workPermit")}>
            {text("workPermit", { placeholder: t.workPermitPlaceholder })}
          </Field>
          <Field label={t.validUntil} span={2} {...f("workPermitUntil")}>
            <DateField
              value={v.workPermitUntil}
              onChange={(d) => setPriv("workPermitUntil", d)}
              disabled={disabled}
              ariaLabel={t.workPermitUntil}
            />
          </Field>
          <Field label={t.rniRegisteredOn} span={3} {...f("rniRegisteredOn")}>
            <DateField
              value={v.rniRegisteredOn}
              onChange={(d) => setPriv("rniRegisteredOn", d)}
              disabled={disabled}
              ariaLabel={t.rniRegisteredOn}
            />
          </Field>
          <Field label={t.rniEndsOn} span={3} {...f("rniEndsOn")}>
            <DateField
              value={v.rniEndsOn}
              onChange={(d) => setPriv("rniEndsOn", d)}
              disabled={disabled}
              min={v.rniRegisteredOn || undefined}
              ariaLabel={t.rniEndsOn}
            />
          </Field>
        </Grid>
      </Section>

      <Section title={t.emergency}>
        <Grid>
          <Field label={t.name} span={2} {...f("emergencyName")}>
            {text("emergencyName")}
          </Field>
          <Field label={t.phone} span={2} {...f("emergencyPhone")}>
            {text("emergencyPhone", { type: "tel" })}
          </Field>
          <Field label={t.relation} span={2} {...f("emergencyRelation")}>
            {text("emergencyRelation", { placeholder: t.relationPlaceholder })}
          </Field>
        </Grid>
      </Section>
    </div>
  );
}
