"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DateField } from "@/components/DateField";
import { panelGlass } from "@/components/ListKit";
import { Field, TextInput, primaryBtn, secondaryBtn } from "@/components/new-driver/ui";
import { parseNum, todayIso } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/lib/toast";
import { deletePayslip, payslipLink, savePayslip, updatePayslip } from "./payslip-actions";

const MAX_BYTES = 10 * 1024 * 1024;
const EXT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

type Slip = { id: string; month: string; net: number | null; paidOn: string | null };

/** Payslips on the driver's page: the driver sees them in the app under Hours. */
export function Payslips({ driverId, list, canAdd, canDelete }: { driverId: string; list: Slip[]; canAdd: boolean; canDelete: boolean }) {
  const t = useT("driver").payslips;
  const f = useFormat();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const lastMonth = todayIso().slice(0, 7);
  const [month, setMonth] = useState(lastMonth);
  const [net, setNet] = useState("");
  const [paidOn, setPaidOn] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [removing, setRemoving] = useState<Slip | null>(null);
  /** The payslip being edited; null while adding a new one. */
  const [editing, setEditing] = useState<Slip | null>(null);

  function startAdd() {
    setEditing(null);
    setMonth(lastMonth);
    setNet("");
    setPaidOn("");
    setFile(null);
    setError(null);
    setAdding(true);
  }

  function startEdit(p: Slip) {
    setEditing(p);
    setMonth(p.month);
    setNet(p.net === null ? "" : f.num(p.net, 2, 2));
    setPaidOn(p.paidOn ?? "");
    setFile(null);
    setError(null);
    setAdding(true);
  }

  async function save() {
    const amount = net.trim() ? parseNum(net) : null;
    if (!/^\d{4}-\d{2}$/.test(month)) return setError(t.needMonth);
    if (net.trim() && (amount === null || amount < 0)) return setError(t.badAmount);
    if (editing && !file) {
      setBusy(true);
      setError(null);
      const r = await updatePayslip({ id: editing.id, driverId, net: amount, paidOn: paidOn || null }).catch(() => ({ ok: false }));
      setBusy(false);
      if (!r.ok) return setError(t.failed);
      toast({ text: t.saved(f.month(month)) });
      setAdding(false);
      setEditing(null);
      router.refresh();
      return;
    }
    if (!file) return setError(t.needFile);
    if (!EXT[file.type]) return setError(t.badType);
    if (file.size > MAX_BYTES) return setError(t.tooBig);
    setBusy(true);
    setError(null);
    const path = `${driverId}/${month}-${Date.now()}.${EXT[file.type]}`;
    const storage = createClient().storage.from("payslips");
    const up = await storage.upload(path, file, { contentType: file.type });
    if (up.error) {
      setBusy(false);
      return setError(t.failed);
    }
    const r = await savePayslip({ driverId, month, net: amount, paidOn: paidOn || null, path }).catch(() => ({ ok: false }));
    setBusy(false);
    if (!r.ok) {
      await storage.remove([path]);
      return setError(t.failed);
    }
    toast({ text: t.saved(f.month(month)) });
    setAdding(false);
    setEditing(null);
    setFile(null);
    setNet("");
    setPaidOn("");
    router.refresh();
  }

  return (
    <section aria-labelledby="payslips" style={{ ...panelGlass, padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <h2 id="payslips" style={{ margin: 0, font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--faint)" }}>
          {t.title.toUpperCase()}
          {list.length ? ` · ${list.length}` : ""}
        </h2>
        {canAdd && !adding && (
          <button type="button" style={{ ...secondaryBtn, height: 32, fontSize: 13 }} onClick={startAdd}>
            {t.add}
          </button>
        )}
      </div>

      {adding && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: 12, borderRadius: 12, background: "var(--head)" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
            <Field label={t.month}>
              <TextInput value={month} onChange={setMonth} type="month" disabled={busy || editing !== null} />
            </Field>
            <Field label={t.net}>
              <TextInput value={net} onChange={setNet} placeholder="2.384,10" disabled={busy} />
            </Field>
            <Field label={t.paidOn}>
              <DateField value={paidOn} onChange={setPaidOn} ariaLabel={t.paidOn} disabled={busy} />
            </Field>
            <Field label={t.file} as="div">
              <button type="button" style={{ ...secondaryBtn, width: "100%", justifyContent: "center" }} disabled={busy} onClick={() => input.current?.click()}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file ? file.name : editing ? t.keepFile : t.choose}</span>
              </button>
              <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </Field>
          </div>
          {error && (
            <p role="alert" style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "var(--crit)" }}>
              {error}
            </p>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button
              type="button"
              style={secondaryBtn}
              disabled={busy}
              onClick={() => {
                setAdding(false);
                setEditing(null);
              }}
            >
              {t.cancel}
            </button>
            <button type="button" style={primaryBtn} disabled={busy} onClick={save}>
              {busy ? t.saving : t.save}
            </button>
          </div>
        </div>
      )}

      {list.length === 0 && !adding ? (
        <div style={{ fontSize: 13, color: "var(--muted)", padding: "8px 10px", borderRadius: 10, background: "var(--head)" }}>{t.none}</div>
      ) : (
        list.map((p) => (
          <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13, padding: "8px 10px", borderRadius: 10, background: "var(--head)" }}>
            <div style={{ flex: "1 1 200px", minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{f.month(p.month)}</div>
              <div style={{ color: "var(--muted)", marginTop: 2 }}>
                {[p.net !== null ? t.netValue(f.eur(p.net, 2)) : null, p.paidOn ? t.paidValue(f.date(p.paidOn)) : null].filter(Boolean).join(" · ") || "—"}
              </div>
            </div>
            <button
              type="button"
              style={{ ...secondaryBtn, height: 32, fontSize: 13 }}
              onClick={async () => {
                const r = await payslipLink(p.id).catch(() => ({ ok: false as const }));
                if (r.ok) window.open(r.url, "_blank", "noopener");
                else toast({ text: t.openFailed, tone: "crit" });
              }}
            >
              {t.open}
            </button>
            {canAdd && (
              <button type="button" style={{ ...secondaryBtn, height: 32, fontSize: 13 }} onClick={() => startEdit(p)}>
                {t.edit}
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                style={{ ...secondaryBtn, height: 32, fontSize: 13, color: "var(--crit)" }}
                onClick={() => setRemoving(p)}
              >
                {t.remove}
              </button>
            )}
          </div>
        ))
      )}

      <ConfirmDialog
        open={removing !== null}
        title={removing ? t.confirmDelete(f.month(removing.month)) : ""}
        confirmLabel={t.remove}
        danger
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          const p = removing;
          setRemoving(null);
          if (!p) return;
          const r = await deletePayslip(p.id, driverId).catch(() => ({ ok: false }));
          if (!r.ok) toast({ text: t.failed, tone: "crit" });
          router.refresh();
        }}
      >
        {t.deleteBody}
      </ConfirmDialog>
    </section>
  );
}
