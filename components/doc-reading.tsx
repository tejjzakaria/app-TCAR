"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { DocReading } from "@/app/(app)/documents/reading";
import { Checkbox } from "@/components/Choice";
import { Notice, secondaryBtn, spinner } from "@/components/new-driver/ui";
import { proposedChanges, type Card, type Change, type ChangeTexts } from "@/components/upload-docs/state";
import { todayIso } from "@/lib/dates";
import type { Messages } from "@/lib/i18n/messages";

/**
 * What a document read with AI shows, shared by Review (documents drivers
 * send) and Read with AI (documents on file): the checks, the profile updates
 * to tick and the reading line.
 */

export type ReadState = { state: "reading" } | { state: "failed"; error: string } | { state: "done"; r: DocReading } | null;

type Sent = Messages<"documents">["sent"];

/** The checks on what was read, and the reasons to send it back they suggest. */
export function readingChecks(
  r: DocReading,
  doc: { label: string; driver: string; partner: string | null },
  ts: Sent,
  date: (iso: string) => string,
): { warnings: string[]; reasons: string[] } {
  const warnings: string[] = [];
  const reasons: string[] = [];
  if (r.otherKind) {
    warnings.push(ts.otherKind(r.otherKind, doc.label));
    reasons.push(ts.reasonWrongKind(doc.label));
  }
  if (r.name === "different") {
    warnings.push(ts.nameDifferent(r.holder.name, doc.driver));
    reasons.push(ts.reasonName);
  } else if (r.name === "partly") {
    warnings.push(ts.namePartly(r.holder.name, doc.driver));
  }
  if (r.expiresOn && r.expiresOn < todayIso()) {
    warnings.push(ts.expired(date(r.expiresOn)));
    reasons.push(ts.reasonExpired);
  }
  if (r.otherPartner && doc.partner) warnings.push(ts.otherPartner(r.otherPartner, doc.partner));
  if (r.photoProblem) {
    warnings.push(ts.photoProblem(r.photoProblem));
    if (!reasons.length) reasons.push(ts.reasonPhoto);
  }
  return { warnings, reasons };
}

export type Proposal = { card: Card; changes: Change[]; warnings: string[] };

/** The profile updates the read proposes, as Upload document shows them, with the form's current values. */
export function proposalFor(
  r: DocReading,
  form: { key: string; driverId: string; number: string; issuedOn: string; expiresOn: string; toggled: string[] },
  texts: ChangeTexts,
): Proposal {
  const card: Card = {
    key: form.key,
    kind: r.kind,
    scans: [],
    number: form.number,
    issuedOn: form.issuedOn,
    expiresOn: form.expiresOn,
    partnerId: "",
    holder: r.holder,
    details: r.details,
    notes: r.notes,
    candidates: [],
    confidence: "none",
    driverId: form.driverId,
    status: "open",
    error: null,
    replace: true,
    toggled: form.toggled,
    savedTo: null,
    warnings: [],
  };
  return { card, ...proposedChanges(card, r.ctx, r.ctx.private !== null, texts) };
}

/** The ticks to flip at first: a document that may be someone else's proposes no profile updates. */
export function firstToggles(r: DocReading, p: Proposal): string[] {
  return r.name === "different" ? p.changes.filter((c) => c.defaultOn).map((c) => c.key) : [];
}

/** "Reading the document with AI…", or what came of it, with Read again. */
export function ReadLine({ read, ts, busy, onAgain }: { read: ReadState; ts: Sent; busy: boolean; onAgain: () => void }) {
  if (!read) return null;
  return (
    <div aria-live="polite" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      {read.state === "reading" && (
        <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--muted)" }}>
          <span className="spin" aria-hidden="true" style={spinner} />
          {ts.reading}
        </span>
      )}
      {read.state === "done" && <span style={{ flex: 1, fontSize: 13, color: "var(--muted)" }}>{ts.readDone}</span>}
      {read.state === "failed" && <span style={{ flex: 1, fontSize: 13, color: "var(--warn)" }}>{ts.readFailed(read.error)}</span>}
      {read.state !== "reading" && (
        <button type="button" className="btn2" style={{ ...secondaryBtn, height: 30, fontSize: 12.5 }} disabled={busy} onClick={onAgain}>
          {ts.readAgain}
        </button>
      )}
    </div>
  );
}

/** The checks' warnings, the profile's mismatches and the AI's notes. */
export function ReadNotices({ warnings, read }: { warnings: string[]; read: ReadState }) {
  if (!warnings.length && !(read?.state === "done" && read.r.notes)) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {warnings.map((w) => (
        <Notice key={w} tone="warn">
          {w}
        </Notice>
      ))}
      {read?.state === "done" && read.r.notes && <Notice tone="info">{read.r.notes}</Notice>}
    </div>
  );
}

/** "Also update on the profile": one tick box per update, old → new. */
export function ChangeBoxes({
  proposal,
  onToggle,
  disabled,
  texts,
}: {
  proposal: Proposal | null;
  onToggle: (key: string) => void;
  disabled: boolean;
  texts: Messages<"upload">["card"];
}) {
  if (!proposal || proposal.changes.length === 0) return null;
  const toggled = proposal.card.toggled;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text2)" }}>{texts.alsoUpdate}</span>
      {proposal.changes.map((c) => (
        <Checkbox
          key={c.key}
          checked={c.defaultOn !== toggled.includes(c.key)}
          disabled={disabled}
          onChange={() => onToggle(c.key)}
          label={c.label}
          hint={
            <>
              {c.from} <span aria-hidden="true">→</span>
              <span className="sr-only">{texts.becomes}</span> <b style={{ color: "var(--text)" }}>{c.to}</b>
            </>
          }
        />
      ))}
    </div>
  );
}
