"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { CheckChips, Checkbox } from "@/components/Choice";
import { LANGUAGES, LICENCE_CATEGORIES } from "@/lib/new-driver";
import type { StepApi } from "./state";
import { Field, Grid, Notice, Section, TextInput } from "./ui";

export function PersonStep({
  api,
  matches,
  onOpenMatch,
}: {
  api: StepApi;
  matches: { id: string; name: string }[];
  onOpenMatch: () => void;
}) {
  const { form, marks, errors, disabled, setPerson } = api;
  const p = form.person;
  const f = (k: string) => ({ fromDoc: marks.has(`person.${k}`), error: errors[`person.${k}`] });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      {matches.length > 0 && (
        <Notice tone="warn">
          Already in the portal:{" "}
          {matches.map((m, i) => (
            <span key={m.id}>
              {i > 0 && ", "}
              <Link href={`/drivers/${m.id}`} onClick={onOpenMatch} style={{ color: "inherit", fontWeight: 600 }}>
                {m.name}
              </Link>
            </span>
          ))}
          . Open their profile instead of adding them twice.
        </Notice>
      )}

      <Section title="NAME">
        <Grid>
          <Field label="First name *" span={3} {...f("firstName")}>
            <TextInput value={p.firstName} onChange={(v) => setPerson("firstName", v)} disabled={disabled} autoComplete="given-name" />
          </Field>
          <Field label="Prefix" span={1} {...f("prefix")}>
            <TextInput value={p.prefix} onChange={(v) => setPerson("prefix", v)} disabled={disabled} placeholder="van, de…" />
          </Field>
          <Field label="Last name *" span={2} {...f("lastName")}>
            <TextInput value={p.lastName} onChange={(v) => setPerson("lastName", v)} disabled={disabled} autoComplete="family-name" />
          </Field>
        </Grid>
      </Section>

      <Section title="CONTACT" note="The work email is the one the driver uses for Team Cargo. A private email goes under Private.">
        <Grid>
          <Field label="Phone" span={3} {...f("phone")}>
            <TextInput
              type="tel"
              inputMode="tel"
              value={p.phone}
              onChange={(v) => setPerson("phone", v)}
              disabled={disabled}
              placeholder="+31 6 1234 5678"
            />
          </Field>
          <Field label="Work email" span={3} {...f("email")}>
            <TextInput type="email" inputMode="email" value={p.email} onChange={(v) => setPerson("email", v)} disabled={disabled} />
          </Field>
          <Field label="Languages" span={6} as="div" {...f("languages")}>
            <CheckChips
              label="Languages"
              options={LANGUAGES.map((l) => ({ value: l, label: l }))}
              value={p.languages}
              onChange={(v) => setPerson("languages", v)}
              disabled={disabled}
            />
          </Field>
          <Field label="Other languages" span={6} hint="Separate with commas.">
            <TextInput
              value={p.otherLanguages}
              onChange={(v) => setPerson("otherLanguages", v)}
              disabled={disabled}
              placeholder="Tigrinya, Hungarian…"
            />
          </Field>
        </Grid>
      </Section>

      <Section title="DRIVING LICENCE" note="Categories the driver may drive. B is the usual van licence; C1 and C for box trucks.">
        <Grid>
          <Field label="Categories" span={6} as="div" {...f("licences")}>
            <CheckChips
              label="Licence categories"
              options={LICENCE_CATEGORIES.map((c) => ({ value: c, label: c }))}
              value={p.licences}
              onChange={(v) => setPerson("licences", v)}
              disabled={disabled}
            />
          </Field>
          <Field label="Gearbox" span={6} as="div" fromDoc={marks.has("person.automaticOnly")}>
            <Checkbox
              checked={p.automaticOnly}
              onChange={(v) => setPerson("automaticOnly", v)}
              disabled={disabled}
              label="Automatic only (code 78)"
              hint="The driver may only drive vans with an automatic gearbox."
            />
          </Field>
        </Grid>
      </Section>
    </div>
  );
}
