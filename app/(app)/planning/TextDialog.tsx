"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ICONS } from "@/components/Icon";
import { useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { textDrivers, type TextCount, type TextKind, type TextResult } from "./actions";
import { run } from "./plan";

/**
 * Asks before texting drivers: first counts who would get an SMS (nothing is
 * sent), then sends on confirm and reports how many went out.
 */
export function TextDialog({
  monday,
  kind,
  driverIds,
  title,
  onClose,
}: {
  monday: string;
  kind: TextKind;
  /** Only these drivers; null for everyone the kind is for. */
  driverIds: string[] | null;
  title: string;
  onClose: () => void;
}) {
  const t = useT("planning");
  const tc = useT("common");
  const [counted, setCounted] = useState<TextCount | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      const res = await run(() => textDrivers(monday, kind, driverIds, true), t.unreachable);
      if (!live) return;
      if (res.ok) setCounted(res.result as TextCount);
      else setError(res.error);
    })();
    return () => {
      live = false;
    };
    // Counted once, when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = async () => {
    setBusy(true);
    const res = await run(() => textDrivers(monday, kind, driverIds, false), t.unreachable);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    const r = res.result as TextResult;
    toast({ text: t.sms.sent(r.sent, r.failed), tone: r.failed ? "crit" : "ok" });
    onClose();
  };

  const n = counted?.count ?? 0;
  const body = driverIds?.length === 1 ? t.sms.oneBody : kind === "ask" ? t.sms.askBody(n) : t.sms.scheduleBody(n);
  const ready = counted !== null && counted.configured && n > 0;

  return (
    <ConfirmDialog
      open
      title={title}
      icon={ICONS.bell}
      confirmLabel={busy ? t.shift.saving : t.sms.send(n)}
      cancelLabel={tc.cancel}
      confirmDisabled={!ready || busy}
      onConfirm={() => void send()}
      onCancel={onClose}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {counted === null && !error && <p style={{ margin: 0 }}>{t.sms.counting}</p>}
        {counted && (n > 0 ? <p style={{ margin: 0 }}>{body}</p> : <p style={{ margin: 0 }}>{t.sms.nobody}</p>)}
        {counted && counted.noPhone > 0 && <p style={{ margin: 0, color: "var(--warn)" }}>{t.sms.noPhone(counted.noPhone)}</p>}
        {counted && !counted.configured && (
          <p role="alert" style={{ margin: 0, fontWeight: 600, color: "var(--crit)" }}>
            {t.sms.notSetUp}
          </p>
        )}
        {counted?.configured && n > 0 && <p style={{ margin: 0, fontSize: 12, color: "var(--muted)" }}>{t.sms.cost}</p>}
        {error && (
          <p role="alert" style={{ margin: 0, fontWeight: 600, color: "var(--crit)" }}>
            {error}
          </p>
        )}
      </div>
    </ConfirmDialog>
  );
}
