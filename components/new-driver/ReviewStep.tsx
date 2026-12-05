"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { ReactNode } from "react";
import { fmtDate } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { languagesText, stepOf, type StepApi, type StepKey } from "./state";
import { card, ghostBtn, Notice } from "./ui";

const DAY = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const d = (v: string) => (v ? fmtDate(v) : "");
/** Only the last four characters, as the rest of the portal shows them. */
const masked = (v: string) => (v ? `•••• ${v.replace(/[\s.]/g, "").toUpperCase().slice(-4)}` : "");

export function ReviewStep({ api, allErrors, matches }: { api: StepApi; allErrors: Record<string, string>; matches: number }) {
  const { form, ctx, goTo } = api;
  const { person: p, work: w, priv: v } = form;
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
          Fix these before saving:{" "}
          {errorSteps.map((s, i) => (
            <span key={s}>
              {i > 0 && ", "}
              <button type="button" onClick={() => goTo(s)} style={{ ...inlineLink }}>
                {s === "docs" ? "Documents" : s[0].toUpperCase() + s.slice(1)}
              </button>
            </span>
          ))}
          .
        </Notice>
      )}
      {matches > 0 && <Notice tone="warn">A driver with this name is already in the portal. Check the Person step before saving.</Notice>}

      <Block title="Person" step="person" goTo={goTo}>
        <Row k="Name" v={[p.firstName, p.prefix, p.lastName].filter(Boolean).join(" ")} />
        <Row k="Phone" v={p.phone} />
        <Row k="Work email" v={p.email} />
        <Row k="Languages" v={languagesText(p)} />
        <Row k="Licence" v={[p.licences.join(", ") || "B", p.automaticOnly ? "automatic only" : ""].filter(Boolean).join(" · ")} />
      </Block>

      <Block title="Work" step="work" goTo={goTo}>
        <Row k="Status" v={`${w.status} · Onboarding`} />
        <Row k="Start date" v={d(w.startedOn)} />
        <Row k="Available" v={w.availableDays.map((x) => DAY[+x]).join(", ")} />
        <Row
          k="Placements"
          v={
            w.placements.length
              ? w.placements.map((pl) => (
                  <div key={pl.key}>
                    {depot(pl.depotId) || "No depot chosen"} · {pl.contractType}
                    {pl.route && ` · route ${pl.route}`}
                    {pl.partnerRef && ` · ID ${pl.partnerRef}`}
                  </div>
                ))
              : ""
          }
        />
        <Row k="System numbers" v={ids.map(([s, x]) => `${s} ${x}`).join(" · ")} />
        {ctx.canSavePrivate && (
          <Row
            k="Contract"
            v={
              w.addContract
                ? [
                    w.contract.employer,
                    w.contract.type,
                    w.contract.hoursPerWeek && `${w.contract.hoursPerWeek} h/week`,
                    d(w.contract.startsOn) && `from ${d(w.contract.startsOn)}`,
                    d(w.contract.endsOn) && `to ${d(w.contract.endsOn)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "Not added"
            }
          />
        )}
      </Block>

      <Block title="Documents" step="docs" goTo={goTo}>
        {form.docs.length === 0 ? (
          <Row k="" v="No documents" />
        ) : (
          form.docs.map((doc) => (
            <Row
              key={doc.key}
              k={doc.kind}
              v={[
                doc.number && `no. ${masked(doc.number)}`,
                doc.expiresOn && `valid until ${d(doc.expiresOn)}`,
                doc.scans.length ? `${doc.scans.length} scan${doc.scans.length === 1 ? "" : "s"}` : "no scan",
              ]
                .filter(Boolean)
                .join(" · ")}
            />
          ))
        )}
      </Block>

      {ctx.canSavePrivate && (
        <Block title="Private" step="private" goTo={goTo}>
          <Row k="Date of birth" v={d(v.dateOfBirth)} />
          <Row
            k="Nationality"
            v={[v.nationality, v.euCitizen === "yes" ? "EU citizen" : v.euCitizen === "no" ? "not EU" : ""].filter(Boolean).join(" · ")}
          />
          <Row k="Address" v={[v.street, [v.postcode, v.city].filter(Boolean).join(" "), v.country].filter(Boolean).join(", ")} />
          <Row k="Private email" v={v.privateEmail} />
          <Row k="BSN" v={masked(v.bsn)} />
          <Row k="IBAN" v={masked(v.iban)} />
          <Row
            k="Payroll tax credit"
            v={v.payrollTaxCredit ? `Yes${v.payrollTaxCreditFrom ? `, from ${d(v.payrollTaxCreditFrom)}` : ""}` : "No"}
          />
          <Row k="Work permit" v={[v.workPermit, v.workPermitUntil && `until ${d(v.workPermitUntil)}`].filter(Boolean).join(" · ")} />
          <Row
            k="RNI"
            v={[d(v.rniRegisteredOn) && `from ${d(v.rniRegisteredOn)}`, d(v.rniEndsOn) && `to ${d(v.rniEndsOn)}`].filter(Boolean).join(" ")}
          />
          <Row k="Emergency contact" v={[v.emergencyName, v.emergencyRelation, v.emergencyPhone].filter(Boolean).join(" · ")} />
        </Block>
      )}
      {!ctx.canSavePrivate && (
        <Notice tone="info">Private details (date of birth, address, BSN, IBAN, contract) are added later by HR.</Notice>
      )}
    </div>
  );
}

function Block({ title, step, goTo, children }: { title: string; step: StepKey; goTo: (s: StepKey) => void; children: ReactNode }) {
  return (
    <section style={{ ...card, padding: "10px 14px 12px" }}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 4 }}>
        <span style={{ flex: 1, font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--faint)" }}>{title.toUpperCase()}</span>
        <button type="button" onClick={() => goTo(step)} style={{ ...ghostBtn, height: 28 }}>
          Edit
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
