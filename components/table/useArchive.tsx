"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { archiveRecords, restoreRecords } from "@/lib/archive/actions";
import type { ArchiveKind, Skipped } from "@/lib/archive/types";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";

/** A box with a lid, for Archive. */
export const ARCHIVE_ICON = "M21 8v13H3V8M1 3h22v5H1zM10 12h4";
/** An arrow turning back, for Restore. */
export const RESTORE_ICON = "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5";

/** Names shown per group before "and 4 more". */
const SHOWN = 8;
const ORDER: Skipped["why"][] = ["amazon", "placed", "assigned", "recent"];

type Step<T> = { step: "confirm"; rows: T[] } | { step: "skipped"; skipped: Skipped[]; reason: string | null } | null;

/**
 * Archiving and restoring drivers or vehicles. archive() asks for a reason,
 * archives what the database finds safe, then lists the rest with why (with
 * Amazon, worked in the last 30 days, still placed or assigned) and offers to
 * archive all but the Amazon ones anyway. Every archive can be undone from
 * the toast; restore() puts rows back.
 */
export function useArchive<T>(cfg: { kind: ArchiveKind; noun: { one: string; many: string; this: string }; id: (row: T) => string }) {
  const t = useT("table").archive;
  const f = useFormat();
  const router = useRouter();
  const [state, setState] = useState<Step<T>>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const restoreIds = async (ids: string[]) => {
    const r = await restoreRecords(cfg.kind, ids).catch(() => ({ ok: false as const, error: t.restoreFailed("—") }));
    if (!r.ok) return void toast({ tone: "crit", text: r.error });
    toast({ text: t.restored(r.restored, cfg.noun) });
    router.refresh();
  };

  const done = (archived: string[]) => {
    if (archived.length === 0) return;
    toast({
      text: t.archived(archived.length, cfg.noun),
      action: { label: t.restore, run: () => void restoreIds(archived) },
    });
    router.refresh();
  };

  const run = async (ids: string[], why: string | null, force: boolean) => {
    setBusy(true);
    try {
      const r = await archiveRecords(cfg.kind, ids, why, force).catch(() => ({ ok: false as const, error: t.failed("—") }));
      if (!r.ok) {
        toast({ tone: "crit", text: r.error });
        setState(null);
        return;
      }
      done(r.archived);
      if (r.skipped.length) setState({ step: "skipped", skipped: r.skipped, reason: why });
      else {
        if (r.archived.length === 0) toast({ tone: "info", text: t.nothingArchived });
        setState(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const archive = (rows: T[]) => {
    if (rows.length === 0) return;
    setReason("");
    setState({ step: "confirm", rows });
  };
  const restore = (rows: T[]) => (rows.length ? restoreIds(rows.map(cfg.id)) : undefined);

  // Rows that can be forced: left out for a reason other than Amazon only.
  const skipped = state?.step === "skipped" ? state.skipped : [];
  const amazon = new Set(skipped.filter((s) => s.why === "amazon").map((s) => s.id));
  const forceable = [...new Set(skipped.filter((s) => !amazon.has(s.id)).map((s) => s.id))];
  const detail = (s: Skipped) =>
    s.why === "recent" && s.detail && /^\d{4}-\d{2}-\d{2}$/.test(s.detail)
      ? t.lastDay(f.date(s.detail))
      : s.why === "amazon"
        ? null
        : s.detail;

  const dialogs: ReactNode = (
    <>
      <ConfirmDialog
        open={state?.step === "confirm"}
        title={state?.step === "confirm" ? t.title(state.rows.length, cfg.noun) : ""}
        confirmLabel={t.archive}
        icon={ARCHIVE_ICON}
        confirmDisabled={busy}
        onCancel={() => !busy && setState(null)}
        onConfirm={() => {
          if (state?.step !== "confirm" || busy) return;
          void run(state.rows.map(cfg.id), reason.trim() || null, false);
        }}
      >
        <p style={{ margin: "0 0 8px" }}>{t.intro(cfg.noun)}</p>
        <p style={{ margin: "0 0 12px" }}>{t.safety}</p>
        <label style={{ display: "grid", gap: 6, color: "var(--text2)", fontWeight: 600, fontSize: 13 }}>
          {t.reason}
          <input
            value={reason}
            maxLength={300}
            placeholder={t.reasonPlaceholder}
            onChange={(e) => setReason(e.target.value)}
            style={{
              height: 40,
              padding: "0 12px",
              borderRadius: 12,
              border: "1px solid var(--line)",
              background: "var(--field)",
              color: "var(--text)",
              font: `400 14px ${F.body}`,
            }}
          />
        </label>
      </ConfirmDialog>
      <ConfirmDialog
        open={state?.step === "skipped"}
        title={t.skippedTitle(new Set(skipped.map((s) => s.id)).size, cfg.noun)}
        confirmLabel={forceable.length ? t.force(forceable.length) : t.keep}
        cancelLabel={forceable.length ? t.keep : undefined}
        icon={ARCHIVE_ICON}
        danger={forceable.length > 0}
        confirmDisabled={busy}
        onCancel={() => !busy && setState(null)}
        onConfirm={() => {
          if (state?.step !== "skipped" || busy) return;
          if (!forceable.length) return setState(null);
          void run(forceable, state.reason, true);
        }}
      >
        <p style={{ margin: "0 0 10px" }}>{t.skippedIntro}</p>
        <div style={{ maxHeight: 280, overflowY: "auto", display: "grid", gap: 12 }}>
          {ORDER.map((why) => {
            const group = skipped.filter((s) => s.why === why);
            if (!group.length) return null;
            return (
              <div key={why}>
                <div style={{ fontWeight: 700, color: "var(--text)", fontSize: 13, marginBottom: 4 }}>
                  {t.groups[why]} ({group.length})
                </div>
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {group.slice(0, SHOWN).map((s) => (
                    <li key={s.id}>
                      <span style={{ color: "var(--text2)" }}>{s.name}</span>
                      {detail(s) && <span> · {detail(s)}</span>}
                    </li>
                  ))}
                  {group.length > SHOWN && <li style={{ listStyle: "none" }}>{t.more(group.length - SHOWN)}</li>}
                </ul>
              </div>
            );
          })}
        </div>
        {forceable.length > 0 && <p style={{ margin: "12px 0 0", color: "var(--text2)" }}>{t.forceNote}</p>}
      </ConfirmDialog>
    </>
  );

  return { archive, restore, dialogs, busy };
}
