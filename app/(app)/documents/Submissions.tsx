"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { DateField } from "@/components/DateField";
import { Chip, panelGlass } from "@/components/ListKit";
import { Field, TextInput, primaryBtn, secondaryBtn } from "@/components/new-driver/ui";
import { docLabel } from "@/lib/documents";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { reviewSubmission, submissionPhotos } from "./submission-actions";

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
      {open && <ReviewDialog s={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

function ReviewDialog({ s, onClose }: { s: Submission; onClose: () => void }) {
  const t = useT("documents");
  const ts = t.sent;
  const f = useFormat();
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [urls, setUrls] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [expiresOn, setExpiresOn] = useState("");
  const [issuedOn, setIssuedOn] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = docLabel(s.type, s.partner ? { name: s.partner } : null, t.badge);
  const needsExpiry = s.type !== "BSN registration" && s.type !== "VOG certificate" && s.type !== "Selfie";
  const reviewed = s.status !== "pending";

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

  async function decide(accept: boolean) {
    if (accept && needsExpiry && !expiresOn) {
      setError(ts.needExpiry);
      return;
    }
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
    const r = await reviewSubmission({ id: s.id, accept, expiresOn: expiresOn || null, issuedOn: issuedOn || null, note: note || null }).catch(
      () => ({ ok: false as const, reason: "failed" as const }),
    );
    setBusy(false);
    if (!r.ok) {
      setError(r.reason === "reviewed" ? ts.alreadyReviewed : ts.failed);
      return;
    }
    toast({ text: accept ? ts.accepted(label, s.driver) : ts.rejected(label, s.driver) });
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

        {!reviewed && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
            <Field label={ts.issuedOn}>
              <DateField value={issuedOn} onChange={setIssuedOn} ariaLabel={ts.issuedOn} disabled={busy} />
            </Field>
            <Field label={needsExpiry ? ts.expiresOn : ts.expiresOnOptional}>
              <DateField value={expiresOn} onChange={setExpiresOn} ariaLabel={ts.expiresOn} disabled={busy} />
            </Field>
            <Field label={ts.reason} hint={ts.reasonHint}>
              <TextInput value={note} onChange={setNote} disabled={busy} placeholder={ts.reasonPh} />
            </Field>
          </div>
        )}
        {reviewed && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13 }}>
            <Chip tone={s.status === "accepted" ? "ok" : "warn"}>{s.status === "accepted" ? ts.statusAccepted : ts.statusRejected}</Chip>
            {s.reviewedAt && <span style={{ color: "var(--muted)" }}>{ts.reviewedBy(s.reviewedBy ?? "—", f.ago(s.reviewedAt))}</span>}
            {s.reviewNote && <span>“{s.reviewNote}”</span>}
          </div>
        )}
        {s.onFile && (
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
