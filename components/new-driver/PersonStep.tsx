"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { CheckChips, Checkbox } from "@/components/Choice";
import { useT } from "@/lib/i18n/client";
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
  const t = useT("newDriver").person;
  const f = (k: string) => ({ fromDoc: marks.has(`person.${k}`), error: errors[`person.${k}`] });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      {matches.length > 0 && (
        <Notice tone="warn">
          {t.matchesBefore}{" "}
          {matches.map((m, i) => (
            <span key={m.id}>
              {i > 0 && ", "}
              <Link href={`/drivers/${m.id}`} onClick={onOpenMatch} style={{ color: "inherit", fontWeight: 600 }}>
                {m.name}
              </Link>
            </span>
          ))}
          {t.matchesAfter}
        </Notice>
      )}

      <Section title={t.name}>
        <Grid>
          <Field label={t.firstName} span={3} {...f("firstName")}>
            <TextInput value={p.firstName} onChange={(v) => setPerson("firstName", v)} disabled={disabled} autoComplete="given-name" />
          </Field>
          <Field label={t.prefix} span={1} {...f("prefix")}>
            <TextInput value={p.prefix} onChange={(v) => setPerson("prefix", v)} disabled={disabled} placeholder={t.prefixPlaceholder} />
          </Field>
          <Field label={t.lastName} span={2} {...f("lastName")}>
            <TextInput value={p.lastName} onChange={(v) => setPerson("lastName", v)} disabled={disabled} autoComplete="family-name" />
          </Field>
        </Grid>
      </Section>

      <Section title={t.contact} note={t.contactNote}>
        <Grid>
          <Field label={t.phone} span={3} {...f("phone")}>
            <TextInput
              type="tel"
              inputMode="tel"
              value={p.phone}
              onChange={(v) => setPerson("phone", v)}
              disabled={disabled}
              placeholder="+31 6 1234 5678"
            />
          </Field>
          <Field label={t.workEmail} span={3} {...f("email")}>
            <TextInput type="email" inputMode="email" value={p.email} onChange={(v) => setPerson("email", v)} disabled={disabled} />
          </Field>
          <Field label={t.languages} span={6} as="div" {...f("languages")}>
            <CheckChips
              label={t.languages}
              options={LANGUAGES.map((l) => ({ value: l, label: l }))}
              value={p.languages}
              onChange={(v) => setPerson("languages", v)}
              disabled={disabled}
            />
          </Field>
          <Field label={t.otherLanguages} span={6} hint={t.otherLanguagesHint}>
            <TextInput
              value={p.otherLanguages}
              onChange={(v) => setPerson("otherLanguages", v)}
              disabled={disabled}
              placeholder={t.otherLanguagesPlaceholder}
            />
          </Field>
        </Grid>
      </Section>

      <Section title={t.licence} note={t.licenceNote}>
        <Grid>
          <Field label={t.categories} span={6} as="div" {...f("licences")}>
            <CheckChips
              label={t.licenceCategories}
              options={LICENCE_CATEGORIES.map((c) => ({ value: c, label: c }))}
              value={p.licences}
              onChange={(v) => setPerson("licences", v)}
              disabled={disabled}
            />
          </Field>
          <Field label={t.gearbox} span={6} as="div" fromDoc={marks.has("person.automaticOnly")}>
            <Checkbox
              checked={p.automaticOnly}
              onChange={(v) => setPerson("automaticOnly", v)}
              disabled={disabled}
              label={t.automaticOnly}
              hint={t.automaticOnlyHint}
            />
          </Field>
        </Grid>
      </Section>
    </div>
  );
}
