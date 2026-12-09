"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { DateField } from "@/components/DateField";
import { Chip } from "@/components/ListKit";
import { ChangeBoxes, ReadLine, ReadNotices, firstToggles, proposalFor, readingChecks, type ReadState } from "@/components/doc-reading";
import { Field, TextInput, primaryBtn, secondaryBtn } from "@/components/new-driver/ui";
import { chosenChanges } from "@/components/upload-docs/state";
import { Icon, ICONS } from "@/components/Icon";
import { capFirst } from "@/lib/dates";
import { IDENTITY_TYPES, type DocType } from "@/lib/documents";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/messages";
import { toast } from "@/lib/toast";
import { readSubmission, reviewSubmission, submissionPhotos, type ReadSubmissionResult } from "./submission-actions";

export type Submission = {
  id: string;
  driverId: string;
  driver: string;
  type: string;
  partner: string | null;
  photos: number;
  /** A short-lived link to the first photo, or null. */
  thumb: string | null;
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

type DocTexts = Messages<"documents">;

/** How a sent document is named on screen, in the reader's language: "FedEx badge", "Rijbewijs". */
export function docName(s: Pick<Submission, "type" | "partner">, t: DocTexts): string {
  return s.type === "Partner badge" && s.partner ? t.badge(s.partner) : (t.typeNames[s.type] ?? s.type);
}

const clamp2: CSSProperties = {
  display: "-webkit-box",
  WebkitLineClamp: 2,
  WebkitBoxOrient: "vertical",
  overflow: "hidden",
  overflowWrap: "anywhere",
};

/**
 * One document a driver sent, as a card: the first photo, who sent what and
 * when, its status, and Review (waiting) or View photos (reviewed).
 */
export function SubmissionCard({ s, onOpen }: { s: Submission; onOpen: () => void }) {
  const t = useT("documents");
  const ts = t.sent;
  const f = useFormat();
  const label = docName(s, t);
  const [broken, setBroken] = useState(false);
  const status =
    s.status === "pending"
      ? { tone: "info" as const, text: ts.statusWaiting }
      : s.status === "accepted"
        ? { tone: "ok" as const, text: ts.statusAccepted }
        : { tone: "warn" as const, text: ts.statusRejected };

  return (
    <li
      className="lift"
      style={{
        display: "flex",
        flexDirection: "column",
        minWidth: 0,
        borderRadius: 18,
        overflow: "hidden",
        background: "var(--field)",
        border: "1px solid var(--line)",
      }}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={s.status === "pending" ? `${ts.review}: ${ts.dialogTitle(label, s.driver)}` : `${ts.view}: ${ts.dialogTitle(label, s.driver)}`}
        style={{
          position: "relative",
          display: "block",
          width: "100%",
          aspectRatio: "16 / 10",
          padding: 0,
          border: 0,
          borderBottom: "1px solid var(--row-line)",
          background: "var(--head)",
          cursor: "pointer",
          overflow: "hidden",
        }}
      >
        {s.thumb && !broken ? (
          // eslint-disable-next-line @next/next/no-img-element -- a signed link to a private file
          <img
            src={s.thumb}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setBroken(true)}
            style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : (
          <span style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "var(--muted)" }}>
            <Icon d={ICONS.documents} size={28} />
          </span>
        )}
        <span
          style={{
            position: "absolute",
            right: 10,
            bottom: 10,
            padding: "3px 9px",
            borderRadius: 99,
            background: "rgba(0,0,0,.6)",
            color: "#fff",
            font: `600 12px ${F.body}`,
          }}
        >
          {ts.photos(s.photos)}
        </span>
      </button>

      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8, padding: "12px 14px 14px", fontSize: 13 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <Link
              href={`/drivers/${s.driverId}`}
              style={{ display: "block", fontWeight: 700, fontSize: 14, color: "var(--text)", textDecoration: "none", overflowWrap: "anywhere" }}
            >
              {s.driver}
            </Link>
            <div style={{ color: "var(--text2)", marginTop: 1 }}>{label}</div>
          </div>
          <Chip tone={status.tone}>{status.text}</Chip>
        </div>

        <div style={{ color: "var(--muted)" }}>
          {/* "5 hours ago" moves on between the server render and the browser. */}
          <time dateTime={s.submittedAt} title={f.date(s.submittedAt.slice(0, 10))} suppressHydrationWarning>
            {capFirst(ts.when(f.ago(s.submittedAt)))}
          </time>
          {s.onFile?.expiresOn ? ` · ${ts.onFileUntil(f.date(s.onFile.expiresOn))}` : ""}
        </div>

        {s.note && <div style={{ ...clamp2, fontStyle: "italic" }}>“{s.note}”</div>}

        {s.status !== "pending" && (
          <div style={{ color: "var(--muted)" }}>
            {s.reviewedAt ? <span suppressHydrationWarning>{capFirst(ts.reviewedBy(s.reviewedBy ?? "—", f.ago(s.reviewedAt)))}</span> : null}
            {s.reviewNote && <div style={{ ...clamp2, color: "var(--text2)", marginTop: 2 }}>“{s.reviewNote}”</div>}
          </div>
        )}

        <div style={{ marginTop: "auto", paddingTop: 4 }}>
          {s.status === "pending" ? (
            <button type="button" className="btn" style={{ ...primaryBtn, height: 36, fontSize: 13, width: "100%", justifyContent: "center" }} onClick={onOpen}>
              {ts.review}
            </button>
          ) : (
            <button type="button" className="btn2" style={{ ...secondaryBtn, height: 36, fontSize: 13, width: "100%", justifyContent: "center" }} onClick={onOpen}>
              {ts.view}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

/** A sent document is read with AI when it opens for review; a selfie has nothing to read. */
const readable = (s: Submission) => s.status === "pending" && s.type !== "Selfie";

/** Review a waiting document (AI reading, dates, profile changes), or look at a reviewed one. */
export function ReviewDialog({ s, readings, onClose }: { s: Submission; readings: Map<string, Promise<ReadSubmissionResult>>; onClose: () => void }) {
  const t = useT("documents");
  const ts = t.sent;
  const tu = useT("upload");
  const tc = useT("common");
  const f = useFormat();
  const texts = { t: tu.changes, yes: tc.yes, no: tc.no, f };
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
  const label = docName(s, t);
  const reviewed = s.status !== "pending";
  // The AI's read: the result, the checks on it, and the reason it suggested (dropped on accept).
  const [read, setRead] = useState<ReadState>(readable(s) ? { state: "reading" } : null);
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
      const c = readingChecks(r, { label, driver: s.driver, partner: s.partner }, ts, f.date);
      const reason = c.reasons.join(" ");
      setFound({ warnings: c.warnings, reason });
      if (!touched.current.note) setNote(reason);
      setToggled(firstToggles(r, proposalFor(r, { key: s.id, driverId: s.driverId, number: r.number, issuedOn: r.issuedOn, expiresOn: r.expiresOn, toggled: [] }, texts)));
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

  const proposal =
    read?.state === "done" ? proposalFor(read.r, { key: s.id, driverId: s.driverId, number: number.trim(), issuedOn, expiresOn, toggled }, texts) : null;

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

        <ReadLine read={read} ts={ts} busy={busy} onAgain={readAgain} />
        <ReadNotices warnings={[...found.warnings, ...(proposal?.warnings ?? [])]} read={read} />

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

        {!reviewed && (
          <ChangeBoxes
            proposal={proposal}
            disabled={busy}
            texts={tu.card}
            onToggle={(key) => setToggled((k) => (k.includes(key) ? k.filter((x) => x !== key) : [...k, key]))}
          />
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
