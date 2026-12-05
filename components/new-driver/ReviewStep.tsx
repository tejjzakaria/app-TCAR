"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { ReactNode } from "react";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { languagesText, stepOf, type StepApi, type StepKey } from "./state";
import { card, ghostBtn, Notice } from "./ui";

/** Only the last four characters, as the rest of the portal shows them. */
const masked = (v: string) => (v ? `•••• ${v.replace(/[\s.]/g, "").toUpperCase().slice(-4)}` : "");

export function ReviewStep({ api, allErrors, matches }: { api: StepApi; allErrors: Record<string, string>; matches: number }) {
  const { form, ctx, goTo } = api;
  const { person: p, work: w, priv: v } = form;
  const nd = useT("newDriver");
  const t = nd.review;
  const tc = useT("common");
  const f = useFormat();
  const d = (x: string) => (x ? f.date(x) : "");
  const depot = (id: string) => {
    const x = ctx.depots.find((dp) => dp.id === id);
    return x ? `${x.partner} · ${x.label}` : "";
  };
  const errorSteps = [...new Set(Object.keys(allErrors).map(stepOf))];
  const ids = Object.entries(w.externalIds).filter(([, x]) => x.trim());

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {errorSteps.length > 0 && (
        <Notice tone="crit">
          {t.fixBefore}{" "}
          {errorSteps.map((s, i) => (
            <span key={s}>
              {i > 0 && ", "}
              <button type="button" onClick={() => goTo(s)} style={{ ...inlineLink }}>
                {nd.steps[s]}
              </button>
            </span>
          ))}
          .
        </Notice>
      )}
      {matches > 0 && <Notice tone="warn">{t.matchWarn}</Notice>}

      <Block title={nd.steps.person} edit={tc.edit} step="person" goTo={goTo}>
        <Row k={t.name} v={[p.firstName, p.prefix, p.lastName].filter(Boolean).join(" ")} />
        <Row k={t.phone} v={p.phone} />
        <Row k={t.workEmail} v={p.email} />
        <Row k={t.languages} v={languagesText(p)} />
        <Row k={t.licence} v={[p.licences.join(", ") || "B", p.automaticOnly ? t.automaticOnly : ""].filter(Boolean).join(" · ")} />
      </Block>

      <Block title={nd.steps.work} edit={tc.edit} step="work" goTo={goTo}>
        <Row k={t.status} v={`${w.status} · Onboarding`} />
        <Row k={t.startDate} v={d(w.startedOn)} />
        <Row k={t.available} v={w.availableDays.map((x) => f.dayShort(+x % 7)).join(", ")} />
        <Row
          k={t.placements}
          v={
            w.placements.length
              ? w.placements.map((pl) => (
                  <div key={pl.key}>
                    {depot(pl.depotId) || t.noDepot} · {pl.contractType}
                    {pl.route && ` · ${t.route(pl.route)}`}
                    {pl.partnerRef && ` · ID ${pl.partnerRef}`}
                  </div>
                ))
              : ""
          }
        />
        <Row k={t.systemNumbers} v={ids.map(([s, x]) => `${s} ${x}`).join(" · ")} />
        {ctx.canSavePrivate && (
          <Row
            k={t.contract}
            v={
              w.addContract
                ? [
                    w.contract.employer,
                    w.contract.type,
                    w.contract.hoursPerWeek && t.hoursWeek(w.contract.hoursPerWeek),
                    d(w.contract.startsOn) && t.from(d(w.contract.startsOn)),
                    d(w.contract.endsOn) && t.to(d(w.contract.endsOn)),
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : t.notAdded
            }
          />
        )}
      </Block>

      <Block title={nd.steps.docs} edit={tc.edit} step="docs" goTo={goTo}>
        {form.docs.length === 0 ? (
          <Row k="" v={t.noDocuments} />
        ) : (
          form.docs.map((doc) => (
            <Row
              key={doc.key}
              k={doc.kind}
              v={[
                doc.number && t.numberShort(masked(doc.number)),
                doc.expiresOn && t.validUntil(d(doc.expiresOn)),
                t.scans(doc.scans.length),
              ]
                .filter(Boolean)
                .join(" · ")}
            />
          ))
        )}
      </Block>

      {ctx.canSavePrivate && (
        <Block title={nd.steps.private} edit={tc.edit} step="private" goTo={goTo}>
          <Row k={t.dateOfBirth} v={d(v.dateOfBirth)} />
          <Row
            k={t.nationality}
            v={[v.nationality, v.euCitizen === "yes" ? t.euCitizen : v.euCitizen === "no" ? t.notEu : ""].filter(Boolean).join(" · ")}
          />
          <Row k={t.address} v={[v.street, [v.postcode, v.city].filter(Boolean).join(" "), v.country].filter(Boolean).join(", ")} />
          <Row k={t.privateEmail} v={v.privateEmail} />
          <Row k="BSN" v={masked(v.bsn)} />
          <Row k="IBAN" v={masked(v.iban)} />
          <Row k={t.taxCredit} v={v.payrollTaxCredit ? (v.payrollTaxCreditFrom ? t.yesFrom(d(v.payrollTaxCreditFrom)) : tc.yes) : tc.no} />
          <Row k={t.workPermit} v={[v.workPermit, v.workPermitUntil && t.until(d(v.workPermitUntil))].filter(Boolean).join(" · ")} />
          <Row
            k="RNI"
            v={[d(v.rniRegisteredOn) && t.from(d(v.rniRegisteredOn)), d(v.rniEndsOn) && t.to(d(v.rniEndsOn))].filter(Boolean).join(" ")}
          />
          <Row k={t.emergency} v={[v.emergencyName, v.emergencyRelation, v.emergencyPhone].filter(Boolean).join(" · ")} />
        </Block>
      )}
      {!ctx.canSavePrivate && <Notice tone="info">{t.privateLater}</Notice>}
    </div>
  );
}

function Block({
  title,
  edit,
  step,
  goTo,
  children,
}: {
  title: string;
  edit: string;
  step: StepKey;
  goTo: (s: StepKey) => void;
  children: ReactNode;
}) {
  return (
    <section style={{ ...card, padding: "10px 14px 12px" }}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 4 }}>
        <span style={{ flex: 1, font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--faint)" }}>{title.toUpperCase()}</span>
        <button type="button" onClick={() => goTo(step)} style={{ ...ghostBtn, height: 28 }}>
          {edit}
        </button>
      </div>
      <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "150px 1fr", gap: "6px 12px", fontSize: 13 }}>{children}</dl>
    </section>
  );
}

function Row({ k, v }: { k: string; v: ReactNode }) {
  const empty = v === "" || v === null || v === undefined;
  return (
    <>
      <dt style={{ color: "var(--muted)" }}>{k}</dt>
      <dd style={{ margin: 0, color: empty ? "var(--faint)" : "var(--text)", minWidth: 0, overflowWrap: "anywhere" }}>{empty ? "—" : v}</dd>
    </>
  );
}

const inlineLink = {
  padding: 0,
  border: 0,
  background: "none",
  color: "inherit",
  font: "inherit",
  fontWeight: 600,
  textDecoration: "underline",
  cursor: "pointer",
} as const;
