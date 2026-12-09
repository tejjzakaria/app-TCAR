"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Checkbox } from "@/components/Choice";
import { DateField } from "@/components/DateField";
import { Chip, panelGlass } from "@/components/ListKit";
import { Field, Notice, TextInput, primaryBtn, secondaryBtn, spinner } from "@/components/new-driver/ui";
import { chosenChanges, isOn, proposedChanges, type Card } from "@/components/upload-docs/state";
import { todayIso } from "@/lib/dates";
import { docLabel, IDENTITY_TYPES, type DocType } from "@/lib/documents";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/messages";
import { toast } from "@/lib/toast";
import { readSubmission, reviewSubmission, submissionPhotos, type ReadSubmissionResult, type SubmissionReading } from "./submission-actions";

export type Submission = {
  id: string;
  driverId: string;
  driver: string;
  type: string;
  partner: string | null;
  photos: number;
  note: string | null;
  submittedAt: string;
  /** The document on file now, when there is one (waiting ones only). */
  onFile: { expiresOn: string | null; issuedOn: string | null } | null;
  status: "pending" | "accepted" | "rejected";
  reviewedAt: string | null;
  reviewedBy: string | null;
  /** Why it was sent back (the driver saw this). */
  reviewNote: string | null;
};

/**
 * "Sent by drivers": documents photographed in the driver app. The ones
 * waiting for review, and a second tab with the ones reviewed lately.
 */
export function Submissions({ pending, reviewed }: { pending: Submission[]; reviewed: Submission[] }) {
  const t = useT("documents");
  const ts = t.sent;
  const f = useFormat();
  const [open, setOpen] = useState<Submission | null>(null);
  // What the AI read, per submission, so opening one again does not read it again.
  const [readings] = useState(() => new Map<string, Promise<ReadSubmissionResult>>());
  const [tab, setTab] = useState<"waiting" | "reviewed">(pending.length ? "waiting" : "reviewed");
  const list = tab === "waiting" ? pending : reviewed;

  return (
    <section aria-labelledby="doc-sent" style={{ ...panelGlass, padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2 id="doc-sent" style={{ margin: 0, font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--info)" }}>
          {ts.title(pending.length).toUpperCase()}
        </h2>
        <div role="tablist" aria-label={ts.title(pending.length)} style={{ display: "flex", gap: 4, padding: 3, borderRadius: 12, background: "var(--chip)" }}>
          {(
            [
              ["waiting", ts.tabWaiting(pending.length)],
              ["reviewed", ts.tabReviewed(reviewed.length)],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              style={{
                height: 30,
                padding: "0 12px",
                border: 0,
                borderRadius: 9,
                cursor: "pointer",
                font: `600 12.5px ${F.body}`,
                color: "var(--text)",
                background: tab === id ? "var(--sel)" : "transparent",
                boxShadow: tab === id ? "0 1px 3px rgba(0,0,0,.1)" : "none",
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <span style={{ fontSize: 12, color: "var(--muted)", marginTop: -6 }}>{tab === "waiting" ? ts.hint : ts.reviewedHint}</span>
      {list.length === 0 && (
        <div style={{ fontSize: 13, color: "var(--muted)", padding: "8px 10px", borderRadius: 10, background: "var(--head)" }}>
          {tab === "waiting" ? ts.noneWaiting : ts.noneReviewed}
        </div>
      )}
      <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
        {list.map((s) => (
          <li key={s.id} style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "10px 12px", borderRadius: 12, background: "var(--head)", fontSize: 13 }}>
            <div style={{ flex: "1 1 240px", minWidth: 0 }}>
              <div style={{ fontWeight: 700 }}>
                <Link href={`/drivers/${s.driverId}`} style={{ color: "var(--text)", textDecoration: "none" }}>
                  {s.driver}
                </Link>
                <span style={{ fontWeight: 500, color: "var(--muted)" }}> · {docLabel(s.type, s.partner ? { name: s.partner } : null, t.badge)}</span>
              </div>
              <div style={{ color: "var(--muted)", marginTop: 2 }}>
                {[ts.when(f.ago(s.submittedAt)), ts.photos(s.photos), s.onFile?.expiresOn ? ts.onFileUntil(f.date(s.onFile.expiresOn)) : null]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
              {s.note && <div style={{ marginTop: 2, fontStyle: "italic", overflowWrap: "anywhere" }}>“{s.note}”</div>}
              {s.status !== "pending" && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                  <Chip tone={s.status === "accepted" ? "ok" : "warn"}>{s.status === "accepted" ? ts.statusAccepted : ts.statusRejected}</Chip>
                  {s.reviewedAt && <span style={{ color: "var(--muted)" }}>{ts.reviewedBy(s.reviewedBy ?? "—", f.ago(s.reviewedAt))}</span>}
                  {s.reviewNote && <span style={{ overflowWrap: "anywhere" }}>“{s.reviewNote}”</span>}
                </div>
              )}
            </div>
            {s.status === "pending" ? (
              <button type="button" className="btn" style={{ ...primaryBtn, height: 34, fontSize: 13 }} onClick={() => setOpen(s)}>
                {ts.review}
              </button>
            ) : (
              <button type="button" className="btn2" style={{ ...secondaryBtn, height: 34, fontSize: 13 }} onClick={() => setOpen(s)}>
                {ts.view}
              </button>
            )}
          </li>
        ))}
      </ul>
      {open && <ReviewDialog s={open} readings={readings} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** A sent document is read with AI when it opens for review; a selfie has nothing to read. */
const readable = (s: Submission) => s.status === "pending" && s.type !== "Selfie";

/** The checks on what was read, and the reason to send it back that they suggest. */
function checks(r: SubmissionReading, s: Submission, label: string, ts: Messages<"documents">["sent"], date: (iso: string) => string) {
  const warnings: string[] = [];
  const reasons: string[] = [];
  if (r.otherKind) {
    warnings.push(ts.otherKind(r.otherKind, label));
    reasons.push(ts.reasonWrongKind(label));
  }
  if (r.name === "different") {
    warnings.push(ts.nameDifferent(r.holder.name, s.driver));
    reasons.push(ts.reasonName);
  } else if (r.name === "partly") {
    warnings.push(ts.namePartly(r.holder.name, s.driver));
  }
  if (r.expiresOn && r.expiresOn < todayIso()) {
    warnings.push(ts.expired(date(r.expiresOn)));
    reasons.push(ts.reasonExpired);
  }
  if (r.otherPartner && s.partner) warnings.push(ts.otherPartner(r.otherPartner, s.partner));
  if (r.photoProblem) {
    warnings.push(ts.photoProblem(r.photoProblem));
    if (!reasons.length) reasons.push(ts.reasonPhoto);
  }
  return { warnings, reason: reasons.join(" ") };
}

function ReviewDialog({ s, readings, onClose }: { s: Submission; readings: Map<string, Promise<ReadSubmissionResult>>; onClose: () => void }) {
  const t = useT("documents");
  const ts = t.sent;
  const tu = useT("upload");
  const tc = useT("common");
  const f = useFormat();
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [urls, setUrls] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [expiresOn, setExpiresOn] = useState("");
  const [issuedOn, setIssuedOn] = useState("");
  const [number, setNumber] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = docLabel(s.type, s.partner ? { name: s.partner } : null, t.badge);
  const reviewed = s.status !== "pending";
  // The AI's read: the result, the checks on it, and the reason it suggested (dropped on accept).
  const [read, setRead] = useState<{ state: "reading" } | { state: "failed"; error: string } | { state: "done"; r: SubmissionReading } | null>(
    readable(s) ? { state: "reading" } : null,
  );
  const [found, setFound] = useState<{ warnings: string[]; reason: string }>({ warnings: [], reason: "" });
  const [toggled, setToggled] = useState<string[]>([]);
  const touched = useRef({ issuedOn: false, expiresOn: false, number: false, note: false });

  useEffect(() => {
    ref.current?.showModal();
    let live = true;
    submissionPhotos(s.id)
      .then((r) => live && (r.ok ? setUrls(r.urls) : setFailed(true)))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [s.id]);

  /** Starts the read, or picks up the one already running or done, and fills the form when it is back. */
  function listen() {
    let live = true;
    if (!readable(s)) return () => {};
    let p = readings.get(s.id);
    if (!p) {
      p = readSubmission(s.id).catch((): ReadSubmissionResult => ({ ok: false, error: ts.failed }));
      readings.set(s.id, p);
    }
    p.then((res) => {
      if (!res.ok) readings.delete(s.id);
      if (!live) return;
      if (!res.ok) {
        setRead({ state: "failed", error: res.error });
        return;
      }
      const r = res.reading;
      // Fill only what the reviewer has not typed yet.
      if (!touched.current.issuedOn && r.issuedOn) setIssuedOn(r.issuedOn);
      if (!touched.current.expiresOn && r.expiresOn) setExpiresOn(r.expiresOn);
      if (!touched.current.number && r.number) setNumber(r.number);
      const c = checks(r, s, label, ts, f.date);
      setFound(c);
      if (!touched.current.note) setNote(c.reason);
      // A document that may be someone else's proposes no profile updates by default.
      setToggled(r.name === "different" ? suggestedChanges(r, r.number, r.expiresOn).changes.filter((x) => x.defaultOn).map((x) => x.key) : []);
      setRead({ state: "done", r });
    });
    return () => {
      live = false;
    };
  }

  // Read when it opens (or reuse the read from an earlier open).
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per document
  useEffect(() => listen(), [s.id]);

  function readAgain() {
    readings.delete(s.id);
    setRead({ state: "reading" });
    listen();
  }

  /** The profile updates the read proposes, as Upload document shows them. */
  function suggestedChanges(r: SubmissionReading, num: string, until: string) {
    const card: Card = {
      key: s.id,
      kind: r.kind,
      scans: [],
      number: num,
      issuedOn,
      expiresOn: until,
      partnerId: "",
      holder: r.holder,
      details: r.details,
      notes: r.notes,
      candidates: [],
      confidence: "none",
      driverId: s.driverId,
      status: "open",
      error: null,
      replace: true,
      toggled,
      savedTo: null,
      warnings: [],
    };
    return { card, ...proposedChanges(card, r.ctx, r.ctx.private !== null, { t: tu.changes, yes: tc.yes, no: tc.no, f }) };
  }
  const proposal = read?.state === "done" ? suggestedChanges(read.r, number.trim(), expiresOn) : null;

  async function decide(accept: boolean) {
    if (accept && expiresOn && issuedOn && expiresOn < issuedOn) {
      setError(ts.beforeIssue);
      return;
    }
    if (!accept && !note.trim()) {
      setError(ts.needReason);
      return;
    }
    setBusy(true);
    setError(null);
    const r = await reviewSubmission({
      id: s.id,
      accept,
      expiresOn: expiresOn || null,
      issuedOn: issuedOn || null,
      // A reason the checks suggested is not kept on an accepted document.
      note: accept && note === found.reason ? null : note || null,
      number: number.trim() || null,
      changes: proposal ? chosenChanges(proposal.card, proposal.changes) : {},
    }).catch(() => ({ ok: false as const, reason: "failed" as const }));
    setBusy(false);
    if (!r.ok) {
      setError(r.reason === "reviewed" ? ts.alreadyReviewed : ts.failed);
      return;
    }
    readings.delete(s.id);
    toast({ text: accept ? ts.accepted(label, s.driver) : ts.rejected(label, s.driver) });
    for (const w of r.warnings) toast({ text: ts.savedWarning(w), tone: "crit", ms: 10_000 });
    onClose();
    router.refresh();
  }

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      style={{
        width: "min(900px, calc(100vw - 32px))",
        margin: "auto",
        padding: 0,
        border: "1px solid var(--glass-line)",
        borderRadius: 24,
        background: "var(--menu)",
        color: "var(--text)",
        boxShadow: "0 40px 90px -30px rgba(6,40,20,.55)",
        font: `400 14px ${F.body}`,
      }}
    >
      <div style={{ padding: "20px 24px", borderBottom: "1px solid var(--row-line)" }}>
        <h2 id={titleId} style={{ margin: 0, font: `700 18px ${F.display}`, letterSpacing: "-.015em" }}>
          {ts.dialogTitle(label, s.driver)}
        </h2>
        {s.note && <div style={{ marginTop: 4, fontSize: 13, color: "var(--muted)" }}>“{s.note}”</div>}
      </div>

      <div style={{ padding: "18px 24px", display: "flex", flexDirection: "column", gap: 16, maxHeight: "70vh", overflow: "auto" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
          {failed || (urls && urls.length === 0 && s.photos > 0) ? (
            <p style={{ margin: 0, color: "var(--crit)" }}>{ts.photosFailed}</p>
          ) : !urls ? (
            Array.from({ length: s.photos }, (_, i) => (
              <div key={i} style={{ aspectRatio: "4 / 3", borderRadius: 14, background: "var(--head)" }} />
            ))
          ) : (
            urls.map((u, i) => (
              <a key={u} href={u} target="_blank" rel="noopener noreferrer" style={{ display: "block", borderRadius: 14, overflow: "hidden", background: "var(--head)" }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a signed link to a private file */}
                <img src={u} alt={ts.photoAlt(i + 1, label)} style={{ display: "block", width: "100%", aspectRatio: "4 / 3", objectFit: "contain" }} />
              </a>
            ))
          )}
        </div>

        {read && (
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
              <button type="button" className="btn2" style={{ ...secondaryBtn, height: 30, fontSize: 12.5 }} disabled={busy} onClick={readAgain}>
                {ts.readAgain}
              </button>
            )}
          </div>
        )}
        {found.warnings.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {found.warnings.map((w) => (
              <Notice key={w} tone="warn">
                {w}
              </Notice>
            ))}
          </div>
        )}
        {proposal?.warnings.map((w) => (
          <Notice key={w} tone="warn">
            {w}
          </Notice>
        ))}
        {read?.state === "done" && read.r.notes && <Notice tone="info">{read.r.notes}</Notice>}

        {!reviewed && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
            <Field label={ts.issuedOn}>
              <DateField
                value={issuedOn}
                onChange={(v) => {
                  touched.current.issuedOn = true;
                  setIssuedOn(v);
                }}
                ariaLabel={ts.issuedOn}
                disabled={busy}
              />
            </Field>
            <Field label={ts.expiresOnOptional}>
              <DateField
                value={expiresOn}
                onChange={(v) => {
                  touched.current.expiresOn = true;
                  setExpiresOn(v);
                }}
                ariaLabel={ts.expiresOn}
                disabled={busy}
              />
            </Field>
            {s.type !== "Selfie" && (
              <Field label={ts.number} hint={IDENTITY_TYPES.includes(s.type as DocType) ? ts.numberHintId : ts.numberHint}>
                <TextInput
                  value={number}
                  onChange={(v) => {
                    touched.current.number = true;
                    setNumber(v);
                  }}
                  disabled={busy}
                />
              </Field>
            )}
            <Field label={ts.reason} hint={note && note === found.reason ? ts.reasonSuggested : ts.reasonHint}>
              <TextInput
                value={note}
                onChange={(v) => {
                  touched.current.note = true;
                  setNote(v);
                }}
                disabled={busy}
                placeholder={ts.reasonPh}
              />
            </Field>
          </div>
        )}

        {!reviewed && proposal && proposal.changes.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text2)" }}>{tu.card.alsoUpdate}</span>
            {proposal.changes.map((c) => (
              <Checkbox
                key={c.key}
                checked={isOn(proposal.card, c)}
                disabled={busy}
                onChange={() => setToggled((k) => (k.includes(c.key) ? k.filter((x) => x !== c.key) : [...k, c.key]))}
                label={c.label}
                hint={
                  <>
                    {c.from} <span aria-hidden="true">→</span>
                    <span className="sr-only">{tu.card.becomes}</span> <b style={{ color: "var(--text)" }}>{c.to}</b>
                  </>
                }
              />
            ))}
          </div>
        )}
        {reviewed && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13 }}>
            <Chip tone={s.status === "accepted" ? "ok" : "warn"}>{s.status === "accepted" ? ts.statusAccepted : ts.statusRejected}</Chip>
            {s.reviewedAt && <span style={{ color: "var(--muted)" }}>{ts.reviewedBy(s.reviewedBy ?? "—", f.ago(s.reviewedAt))}</span>}
            {s.reviewNote && <span>“{s.reviewNote}”</span>}
          </div>
        )}
        {s.onFile && !number.trim() && (
          <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
            {ts.replaces}
          </p>
        )}
        {error && (
          <p role="alert" style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "var(--crit)" }}>
            {error}
          </p>
        )}
      </div>

      <div style={{ padding: "14px 24px 20px", display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap", borderTop: "1px solid var(--row-line)" }}>
        {reviewed ? (
          <button type="button" style={secondaryBtn} onClick={onClose}>
            {ts.close}
          </button>
        ) : (
          <>
            <button type="button" style={secondaryBtn} disabled={busy} onClick={onClose}>
              {ts.cancel}
            </button>
            <button type="button" style={{ ...secondaryBtn, color: "var(--crit)" }} disabled={busy} onClick={() => decide(false)}>
              {ts.reject}
            </button>
            <button type="button" style={primaryBtn} disabled={busy} onClick={() => decide(true)}>
              {ts.accept}
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
