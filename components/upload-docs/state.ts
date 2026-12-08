/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { parseNum } from "@/lib/dates";
import { storedDocType } from "@/lib/documents";
import type { Formatters } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import { fold } from "@/lib/search";
import { ID_KINDS, normPlate, type DocChanges, type DriverDocContext, type FoundDocument, type FoundFine } from "@/lib/upload-documents";

/** One document card in the Upload document dialog. */
export type Card = FoundDocument & {
  status: "open" | "saving" | "saved" | "skipped" | "newDriver";
  error: string | null;
  /** The driver already has this type: true replaces it, false skips; null until chosen. */
  replace: boolean | null;
  /** Updates whose tick was changed from its default. */
  toggled: string[];
  /** Name of the driver it was saved to. */
  savedTo: string | null;
  warnings: string[];
};

export type Change = {
  key: keyof DocChanges;
  label: string;
  from: string;
  to: string;
  value: DocChanges[keyof DocChanges];
  /** Ticked unless it overwrites something that looks like another person's. */
  defaultOn: boolean;
};

const end4 = (v: string) => v.replace(/[\s.]/g, "").toUpperCase().slice(-4);
const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ") || "—";

/** The document of the same type the driver already has, if any. */
export function existingDoc(card: Card, ctx: DriverDocContext | undefined) {
  if (!ctx || !card.kind) return null;
  const type = storedDocType(card.kind);
  return (
    ctx.docs.find((x) => x.type === type && (card.kind === "Partner badge" ? x.partnerId === card.partnerId : x.partnerId === null)) ?? null
  );
}

/** The texts proposedChanges needs: `useT("upload").changes`, `useT("common")` and `useFormat()`. */
export type ChangeTexts = { t: Messages<"upload">["changes"]; yes: string; no: string; f: Formatters };

/** What saving this document would also change on the driver, and what looks off. */
export function proposedChanges(
  card: Card,
  ctx: DriverDocContext,
  canPrivate: boolean,
  { t, yes, no, f }: ChangeTexts,
): { changes: Change[]; warnings: string[] } {
  const d = (v: string | null | undefined) => (v ? f.date(v) : "");
  const changes: Change[] = [];
  const warnings: string[] = [];
  const dt = card.details;

  if (card.kind === "Driving licence") {
    if (dt.licences && dt.licences.join(", ") !== ctx.licences.join(", ")) {
      changes.push({
        key: "licences",
        label: t.licences,
        from: ctx.licences.join(", ") || "—",
        to: dt.licences.join(", "),
        value: dt.licences,
        defaultOn: true,
      });
    }
    if (dt.automaticOnly !== null && dt.automaticOnly !== ctx.automaticOnly) {
      changes.push({
        key: "automaticOnly",
        label: t.automaticOnly,
        from: ctx.automaticOnly ? yes : no,
        to: dt.automaticOnly ? yes : no,
        value: dt.automaticOnly,
        defaultOn: true,
      });
    }
  }

  const p = ctx.private;
  if (canPrivate && p) {
    if (card.kind && (ID_KINDS as readonly string[]).includes(card.kind) && card.number) {
      const l4 = end4(card.number);
      if (p.idLast4 !== l4 || p.idType !== card.kind || (p.idExpiresOn ?? "") !== card.expiresOn) {
        changes.push({
          key: "idDocument",
          label: t.idDocument,
          from: p.idLast4 ? join(`${p.idType ?? "ID"} •••• ${p.idLast4}`, p.idExpiresOn && t.until(d(p.idExpiresOn))) : "—",
          to: join(`${card.kind} •••• ${l4}`, card.expiresOn && t.until(d(card.expiresOn))),
          value: true,
          defaultOn: true,
        });
      }
    }
    if (card.kind === "Residence permit") {
      const text = dt.workPermission ?? p.workPermit ?? "";
      const until = card.expiresOn;
      if ((dt.workPermission && dt.workPermission !== p.workPermit) || (until && until !== p.workPermitUntil)) {
        changes.push({
          key: "workPermit",
          label: t.workPermit,
          from: join(p.workPermit, p.workPermitUntil && t.until(d(p.workPermitUntil))),
          to: join(text, until && t.until(d(until))),
          value: { text, until },
          defaultOn: true,
        });
      }
    }
    if (dt.nationality && fold(dt.nationality) !== fold(p.nationality ?? "")) {
      changes.push({
        key: "nationality",
        label: t.nationality,
        from: p.nationality || "—",
        to: dt.nationality,
        value: dt.nationality,
        defaultOn: !p.nationality,
      });
    }
    const dob = card.holder.dateOfBirth;
    if (dob && !p.dateOfBirth) {
      changes.push({ key: "dateOfBirth", label: t.dateOfBirth, from: "—", to: d(dob), value: dob, defaultOn: true });
    } else if (dob && p.dateOfBirth !== dob) {
      warnings.push(t.dobMismatch(d(dob), d(p.dateOfBirth)));
    }
    if (dt.bsn && end4(dt.bsn) !== p.bsnLast4) {
      changes.push({
        key: "bsn",
        label: "BSN",
        from: p.bsnLast4 ? `•••• ${p.bsnLast4}` : "—",
        to: `•••• ${end4(dt.bsn)}`,
        value: dt.bsn,
        defaultOn: !p.bsnLast4,
      });
      if (p.bsnLast4) warnings.push(t.bsnDiffers);
    }
  }
  return { changes, warnings };
}

/** Ticked or not, after the person's changes. */
export const isOn = (card: Card, c: Change) => c.defaultOn !== card.toggled.includes(c.key);

/** The updates to send with the document. */
export function chosenChanges(card: Card, changes: Change[]): DocChanges {
  const out: Record<string, unknown> = {};
  for (const c of changes) if (isOn(card, c)) out[c.key] = c.value;
  return out as DocChanges;
}

/** Everything is chosen that saving this card needs. */
export function readyToSave(card: Card, ctx: DriverDocContext | undefined): boolean {
  if (card.status !== "open" || !card.kind || !card.driverId || !ctx || ctx.id !== card.driverId) return false;
  if (card.kind === "Partner badge" && !card.partnerId) return false;
  if (card.issuedOn && card.expiresOn && card.expiresOn < card.issuedOn) return false;
  return !existingDoc(card, ctx) || card.replace !== null;
}

// ── Traffic fines ───────────────────────────────────────────────────────────

/** One fine card in the Upload document dialog. */
export type FineItem = FoundFine & {
  status: "open" | "saving" | "saved" | "skipped";
  error: string | null;
  savedTo: string | null;
  warnings: string[];
  /** The plate, day and time the van and candidates were last looked up for. */
  lookedUp: string;
  looking: boolean;
  /** The office picked the driver: a new lookup does not change it. */
  byHand: boolean;
};

/** What a lookup depends on. */
export const fineLookupKey = (f: Pick<FoundFine, "plate" | "occurredOn" | "occurredAt">) =>
  [normPlate(f.plate), f.occurredOn, f.occurredAt].join("|");

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Why the fine cannot be recorded yet; null when it can. */
export function fineMissing(f: FineItem, canSave: boolean): keyof Messages<"upload">["fineMissing"] | null {
  if (!canSave) return "notAllowed";
  if (!f.driverId) return "driver";
  if (!f.occurredOn) return "date";
  if (f.occurredAt && !TIME.test(f.occurredAt)) return "time";
  const amount = parseNum(f.amount);
  if (amount === null || amount <= 0) return "amount";
  if (f.looking) return "looking";
  return null;
}

export const fineReady = (f: FineItem, canSave: boolean) => f.status === "open" && fineMissing(f, canSave) === null;
