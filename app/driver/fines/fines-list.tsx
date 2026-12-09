"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import type { DriverFine } from "@/lib/supabase/driver-fines";
import { D, Ic } from "../_ui/icons";
import { badge, card, field, muted } from "../_ui/styles";
import { FinePreview } from "./fine-preview";

const TONE: Record<DriverFine["status"], { bg: string; fg: string }> = {
  Open: { bg: "var(--warn-bg)", fg: "var(--warn)" },
  Deducting: { bg: "var(--info-bg, var(--field))", fg: "var(--info, var(--text))" },
  Settled: { bg: "var(--ok-bg)", fg: "var(--ok)" },
  Waived: { bg: "var(--field)", fg: "var(--muted)" },
  Disputed: { bg: "var(--crit-bg)", fg: "var(--crit)" },
};

/** Every fine as a card: what, when, where, how much is deducted, the letter, and disputing it. */
export function FinesList({ fines }: { fines: DriverFine[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {fines.map((x) => (
        <FineCard key={x.id} fine={x} />
      ))}
    </div>
  );
}

function FineCard({ fine }: { fine: DriverFine }) {
  const t = useT("driverApp").fines;
  const f = useFormat();
  const router = useRouter();
  const [writing, setWriting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [viewing, setViewing] = useState(false);

  const kind = t.kinds[fine.kind] ?? fine.kind;
  const when = fine.occurredOn ? `${f.weekdayDay(fine.occurredOn)}${fine.occurredAt ? ` · ${fine.occurredAt}` : ""}` : null;
  const closed = fine.status === "Settled" || fine.status === "Waived";
  const canDispute = fine.status === "Open" || fine.status === "Deducting";
  const facts: [string, string][] = [
    ...(when ? ([[t.when, when]] as [string, string][]) : []),
    ...(fine.plate ? ([[t.plate, fine.plate]] as [string, string][]) : []),
    ...(fine.location ? ([[t.where, fine.location]] as [string, string][]) : []),
    ...(fine.reference ? ([[t.reference, fine.reference]] as [string, string][]) : []),
    ...(fine.dueOn && !closed ? ([[t.payBy, f.date(fine.dueOn)]] as [string, string][]) : []),
  ];

  async function send() {
    if (reason.trim().length < 5) {
      setError(t.errors.short);
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await createDriverBrowserClient().rpc("driver_fine_dispute", { charge: fine.id, reason: reason.trim() });
    setBusy(false);
    if (err) {
      setError(err.code === "55000" || err.code === "P0002" ? t.errors.late : err.code === "22023" ? t.errors.short : t.errors.generic);
      return;
    }
    setWriting(false);
    setSent(true);
    router.refresh();
  }

  return (
    <section className="glass" aria-label={`${kind} ${f.eur(fine.total, 2)}`} style={{ ...card, gap: 12, opacity: closed ? 0.8 : 1 }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
        <span
          aria-hidden="true"
          style={{
            width: 42,
            height: 42,
            borderRadius: 13,
            flex: "none",
            display: "grid",
            placeItems: "center",
            background: "var(--field)",
            color: "var(--green)",
          }}
        >
          <Ic d={D.fine} size={20} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, color: "var(--muted)", fontWeight: 600 }}>{kind}</div>
          <div style={{ font: `700 22px ${F.display}`, letterSpacing: "-.02em" }}>{f.eur(fine.total, 2)}</div>
        </div>
        <span style={{ ...badge, background: TONE[fine.status].bg, color: TONE[fine.status].fg }}>{t.status[fine.status]}</span>
      </div>

      {fine.adminFee > 0 && (
        <dl
          aria-label={t.costs}
          style={{
            margin: 0,
            padding: "10px 12px",
            borderRadius: 14,
            background: "var(--field)",
            display: "grid",
            gridTemplateColumns: "1fr auto",
            gap: "4px 14px",
            fontSize: 14,
          }}
        >
          <dt style={{ color: "var(--muted)" }}>{t.fineAmount}</dt>
          <dd style={{ margin: 0, textAlign: "right" }}>{f.eur(fine.amount, 2)}</dd>
          <dt style={{ color: "var(--muted)" }}>{t.adminFee}</dt>
          <dd style={{ margin: 0, textAlign: "right" }}>{f.eur(fine.adminFee, 2)}</dd>
          <dt style={{ fontWeight: 700, borderTop: "1px solid var(--glass-line)", paddingTop: 4 }}>{t.total}</dt>
          <dd style={{ margin: 0, fontWeight: 700, textAlign: "right", borderTop: "1px solid var(--glass-line)", paddingTop: 4 }}>
            {f.eur(fine.total, 2)}
          </dd>
        </dl>
      )}

      {fine.description && <p style={{ margin: 0, fontSize: 15, fontWeight: 600, overflowWrap: "anywhere" }}>{fine.description}</p>}

      {facts.length > 0 && (
        <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 14px", fontSize: 14 }}>
          {facts.map(([k, v]) => (
            <div key={k} style={{ display: "contents" }}>
              <dt style={{ color: "var(--muted)" }}>{k}</dt>
              <dd style={{ margin: 0, fontWeight: 600, textAlign: "right", overflowWrap: "anywhere" }}>{v}</dd>
            </div>
          ))}
        </dl>
      )}

      {fine.paid > 0 && !closed && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ height: 8, borderRadius: 99, background: "var(--field)", overflow: "hidden" }}>
            <div style={{ width: `${Math.min(100, (fine.paid / fine.total) * 100)}%`, height: "100%", background: "var(--green)" }} />
          </div>
          <div style={{ fontSize: 13, color: "var(--muted)" }}>{t.deducted(f.eur(fine.paid, 2), f.eur(fine.total, 2))}</div>
        </div>
      )}

      {fine.status === "Disputed" && fine.disputedAt && (
        <div
          style={{ padding: "10px 12px", borderRadius: 14, background: "var(--field)", display: "flex", flexDirection: "column", gap: 4 }}
        >
          <div style={{ fontSize: 13, fontWeight: 700 }}>{t.youDisputed(f.date(fine.disputedAt.slice(0, 10)))}</div>
          {fine.disputeReason && <div style={{ fontSize: 14, overflowWrap: "anywhere" }}>“{fine.disputeReason}”</div>}
          <div style={{ fontSize: 13, color: "var(--muted)" }}>{t.waiting}</div>
        </div>
      )}
      {sent && fine.status === "Disputed" && (
        <p role="status" style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "var(--ok)" }}>
          {t.sent}
        </p>
      )}

      {writing ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 15, fontWeight: 700 }}>
            {t.disputeTitle}
            <span style={{ ...muted, fontSize: 13, fontWeight: 400 }}>{t.disputeHint}</span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={1000}
              rows={4}
              autoFocus
              placeholder={t.disputePh}
              style={{ ...field, height: "auto", padding: 12, resize: "vertical", fontFamily: "inherit", fontWeight: 400 }}
            />
          </label>
          <p style={{ ...muted, fontSize: 13 }}>{t.disputeNote}</p>
          {error && (
            <p role="alert" style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "var(--crit)" }}>
              {error}
            </p>
          )}
          <button type="button" className="drv-cta press" style={{ height: 52 }} disabled={busy} onClick={send}>
            {busy && <span className="drv-spin" aria-hidden="true" />}
            {busy ? t.sending : t.send}
          </button>
          <button
            type="button"
            className="drv-btn2 press"
            style={{ height: 46 }}
            disabled={busy}
            onClick={() => {
              setWriting(false);
              setError(null);
            }}
          >
            {t.cancel}
          </button>
        </div>
      ) : (
        (fine.filePath || canDispute) && (
          <div style={{ display: "grid", gridTemplateColumns: fine.filePath && canDispute ? "1fr 1fr" : "1fr", gap: 10 }}>
            {fine.filePath && (
              <button
                type="button"
                aria-label={t.viewFileAria(`${kind} ${f.eur(fine.total, 2)}`)}
                className="drv-btn2 press"
                style={{ height: 46 }}
                onClick={() => setViewing(true)}
              >
                <Ic d={D.eye} size={18} />
                {t.viewFile}
              </button>
            )}
            {canDispute && (
              <button type="button" className="drv-btn2 press" style={{ height: 46 }} onClick={() => setWriting(true)}>
                <Ic d={D.warn} size={18} />
                {t.dispute}
              </button>
            )}
          </div>
        )
      )}
      {viewing && <FinePreview id={fine.id} title={`${kind} · ${f.eur(fine.total, 2)}`} onClose={() => setViewing(false)} />}
    </section>
  );
}
