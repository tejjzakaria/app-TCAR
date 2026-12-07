"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ICONS } from "@/components/Icon";
import { Select } from "@/components/Select";
import { eur, num as fmtNum, parseNum } from "@/lib/dates";
import { COUNTS, DEDUCTIONS, EXTRAS, RATES, sumsOf } from "@/lib/driver-pay";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { deletePayRows, fillMonth, savePayRow } from "./actions";
import { NUMBER_FIELDS, type PayInput, type PayNumbers, type PayRow } from "./types";

type Field = (typeof NUMBER_FIELDS)[number];
type Kind = "count" | "hours" | "money" | "rate" | "optionalMoney";

const INTS = new Set<Field>([...COUNTS, "not_delivered"]);
const kindOf = (k: Field): Kind =>
  INTS.has(k)
    ? "count"
    : k === "hours"
      ? "hours"
      : (RATES as readonly string[]).includes(k)
        ? "rate"
        : k === "revenue"
          ? "optionalMoney"
          : "money";

/** How a stored number shows in its box. */
function show(k: Field, v: number | null): string {
  if (v === null) return "";
  switch (kindOf(k)) {
    case "count":
      return String(v);
    case "hours":
      return fmtNum(v, 2);
    case "rate":
      return fmtNum(v, 3, 2);
    default:
      return fmtNum(v, 2, 2);
  }
}

/** The typed text as a number; null for an empty rate or revenue; NaN when it is not valid. */
function read(k: Field, s: string): number | null {
  const kind = kindOf(k);
  if (s.trim() === "") return kind === "rate" || kind === "optionalMoney" ? null : 0;
  const v = parseNum(s);
  if (v === null) return NaN;
  const places = (d: number) => Math.abs(v * 10 ** d - Math.round(v * 10 ** d)) < 1e-6;
  switch (kind) {
    case "count":
      return Number.isInteger(v) && v >= 0 && v <= 1_000_000 ? v : NaN;
    case "hours":
      return v >= 0 && v <= 1000 && places(2) ? v : NaN;
    case "rate":
      return v >= 0 && v <= 10_000 && places(3) ? v : NaN;
    case "optionalMoney":
      return Math.abs(v) <= 10_000_000 && places(2) ? v : NaN;
    default:
      return (EXTRAS as readonly string[]).includes(k)
        ? Math.abs(v) <= 100_000 && places(2)
          ? v
          : NaN
        : v >= 0 && v <= 100_000 && places(2)
          ? v
          : NaN;
  }
}

const money = (v: number) => eur(v, 2);

/** Every count, rate and amount of one driver's month for one client, with the sums worked out as you type. */
export function PayDialog({
  row,
  month,
  partners,
  canEdit,
  canDelete,
  onClose,
}: {
  row: PayRow;
  month: string;
  partners: { id: string; name: string }[];
  canEdit: boolean;
  canDelete: boolean;
  onClose: () => void;
}) {
  const t = useT("invoicing").pay;
  const d = t.dialog;
  const f = useFormat();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const editable = canEdit && row.status !== "Invoiced";
  const draft = row.status === "Draft";

  const [texts, setTexts] = useState<Record<Field, string>>(
    () => Object.fromEntries(NUMBER_FIELDS.map((k) => [k, show(k, row[k])])) as Record<Field, string>,
  );
  const [partnerId, setPartnerId] = useState(row.partnerId ?? "");
  const [client, setClient] = useState(row.client ?? "");
  const [route, setRoute] = useState(row.route ?? "");
  const [notes, setNotes] = useState(row.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"refill" | "remove" | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  const values = Object.fromEntries(NUMBER_FIELDS.map((k) => [k, read(k, texts[k])])) as Record<Field, number | null>;
  const invalid = NUMBER_FIELDS.filter((k) => Number.isNaN(values[k]));
  const numbers = Object.fromEntries(NUMBER_FIELDS.map((k) => [k, Number.isNaN(values[k]) ? 0 : values[k]])) as PayNumbers;
  const sums = sumsOf(numbers);

  const save = async () => {
    if (invalid.length) return;
    setBusy(true);
    const input: PayInput = {
      ...(values as PayNumbers),
      partnerId: partnerId || null,
      client: client.trim() || null,
      route: route.trim() || null,
      notes: notes.trim() || null,
    };
    const res = await savePayRow(row.id, input);
    setBusy(false);
    if (!res.ok) return void toast({ text: res.error, tone: "crit" });
    toast({ text: d.saved, tone: "ok" });
    onClose();
  };

  const refill = async () => {
    setConfirm(null);
    setBusy(true);
    const res = await fillMonth(month, row.driverId);
    setBusy(false);
    if (!res.ok) return void toast({ text: res.error, tone: "crit" });
    toast({ text: d.refilled, tone: "ok" });
    onClose();
  };

  const remove = async () => {
    setConfirm(null);
    setBusy(true);
    const res = await deletePayRows([row.id]);
    setBusy(false);
    if (!res.ok) return void toast({ text: res.error, tone: "crit" });
    toast({ text: d.removed, tone: "ok" });
    onClose();
  };

  const box = (k: Field, wide = false) => {
    const bad = Number.isNaN(values[k]);
    const kind = kindOf(k);
    return (
      <label key={k} style={{ display: "grid", gap: 4, gridColumn: wide ? "span 2" : undefined }}>
        <span style={lbl}>{d.fields[k]}</span>
        <span style={{ position: "relative" }}>
          {kind !== "count" && kind !== "hours" && (
            <span aria-hidden="true" style={euro}>
              €
            </span>
          )}
          <input
            className="fld"
            inputMode={kind === "count" ? "numeric" : "decimal"}
            aria-invalid={bad || undefined}
            readOnly={!editable}
            value={texts[k]}
            placeholder={kind === "rate" ? "—" : kind === "count" ? "0" : "0,00"}
            onChange={(e) => setTexts((x) => ({ ...x, [k]: e.target.value }))}
            onBlur={() => {
              const v = read(k, texts[k]);
              if (v !== null && !Number.isNaN(v)) setTexts((x) => ({ ...x, [k]: show(k, v) }));
            }}
            style={{
              height: 40,
              textAlign: "right",
              fontVariantNumeric: "tabular-nums",
              paddingLeft: kind === "count" || kind === "hours" ? 14 : 26,
              borderColor: bad ? "var(--err)" : undefined,
              boxShadow: bad ? "0 0 0 3px var(--crit-bg)" : undefined,
              color: bad ? "var(--crit)" : undefined,
              background: editable ? undefined : "transparent",
            }}
          />
        </span>
      </label>
    );
  };

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!confirm) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !confirm) onClose();
      }}
      style={{
        width: "min(880px, calc(100vw - 32px))",
        maxHeight: "calc(100dvh - 32px)",
        margin: "auto",
        padding: 0,
        border: "1px solid var(--glass-line)",
        borderRadius: 24,
        background: "var(--menu)",
        color: "var(--text)",
        boxShadow: "0 40px 90px -30px rgba(6,40,20,.55)",
        font: `400 14px ${F.body}`,
        overflow: "hidden",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", maxHeight: "calc(100dvh - 34px)" }}>
        <header style={{ padding: "22px 24px 14px", borderBottom: "1px solid var(--row-line)" }}>
          <h2 id={titleId} style={{ margin: 0, font: `700 19px ${F.display}`, letterSpacing: "-.015em" }}>
            {d.title(row.driver, f.month(month))}
          </h2>
          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>
            {[row.company, row.agency, row.costEntity, row.plate ? d.van(row.plate) : null].filter(Boolean).join(" · ")}
          </div>
          {!editable && row.status === "Invoiced" && <div style={{ ...hint, marginTop: 10 }}>{d.readOnly}</div>}
        </header>

        <div style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", padding: "8px 24px 18px", display: "grid", gap: 18 }}>
          <Section title={d.client}>
            <label style={{ display: "grid", gap: 4 }}>
              <span style={lbl}>{d.partner}</span>
              <Select
                value={partnerId}
                onChange={setPartnerId}
                disabled={!editable}
                height={40}
                options={[{ value: "", label: d.noPartner }, ...partners.map((p) => ({ value: p.id, label: p.name }))]}
              />
            </label>
            <label style={{ display: "grid", gap: 4 }}>
              <span style={lbl}>{d.clientText}</span>
              <input
                className="fld"
                style={{ height: 40 }}
                readOnly={!editable}
                value={client}
                maxLength={120}
                onChange={(e) => setClient(e.target.value)}
              />
            </label>
            <label style={{ display: "grid", gap: 4, gridColumn: "span 2" }}>
              <span style={lbl}>{d.route}</span>
              <input
                className="fld"
                style={{ height: 40 }}
                readOnly={!editable}
                value={route}
                maxLength={200}
                onChange={(e) => setRoute(e.target.value)}
              />
            </label>
          </Section>

          <Section title={d.counts}>{[...COUNTS, "not_delivered" as const, "hours" as const].map((k) => box(k))}</Section>

          <Section title={d.rates} hint={d.ratesHint}>
            {RATES.map((k) => box(k))}
          </Section>

          <Section title={d.extras}>{EXTRAS.map((k) => box(k))}</Section>

          <Section title={d.deductions}>{DEDUCTIONS.map((k) => box(k))}</Section>

          <Section title={d.teamCargo}>
            {box("revenue")}
            {box("lease_cost")}
            {box("insurance_cost")}
          </Section>

          <label style={{ display: "grid", gap: 4 }}>
            <span style={lbl}>{d.notes}</span>
            <textarea
              className="fld"
              readOnly={!editable}
              value={notes}
              maxLength={2000}
              rows={2}
              onChange={(e) => setNotes(e.target.value)}
              style={{ height: "auto", padding: "10px 14px", resize: "vertical" }}
            />
          </label>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
            gap: 12,
            padding: "14px 24px",
            borderTop: "1px solid var(--row-line)",
            background: "var(--head)",
          }}
        >
          <Sum label={t.pay} value={money(sums.pay)} />
          <Sum label={d.deductionsTotal} value={sums.deductions ? `−${money(sums.deductions)}` : money(0)} />
          <Sum label={t.toPay} value={money(sums.toPay)} strong crit={sums.toPay < 0} note={sums.toPay < 0 ? d.owes : undefined} />
          <Sum label={t.margin} value={money(sums.margin)} crit={sums.margin < 0} />
        </div>

        <footer style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 24px 20px", flexWrap: "wrap" }}>
          {editable && draft && canDelete && (
            <button
              type="button"
              className="btn2"
              disabled={busy}
              onClick={() => setConfirm("remove")}
              style={{ ...btn, color: "var(--crit)" }}
            >
              {d.remove}
            </button>
          )}
          {editable && draft && (
            <button type="button" className="btn2" disabled={busy} onClick={() => setConfirm("refill")} style={btn}>
              {d.refill}
            </button>
          )}
          <span style={{ flex: 1 }} />
          {invalid.length > 0 && <span style={{ color: "var(--crit)", fontSize: 13, fontWeight: 600 }}>{d.invalid}</span>}
          <button type="button" className="btn2" onClick={onClose} disabled={busy} style={btn}>
            {d.close}
          </button>
          {editable && (
            <button
              type="button"
              className="btnl"
              onClick={() => void save()}
              disabled={busy || invalid.length > 0}
              style={{ ...btn, border: 0, background: "var(--btn)", color: "#FFFFFF", opacity: invalid.length ? 0.5 : 1 }}
            >
              {d.save}
            </button>
          )}
        </footer>
      </div>

      <ConfirmDialog
        open={confirm === "refill"}
        title={d.refillTitle}
        confirmLabel={d.refill}
        icon={ICONS.invoicing}
        onConfirm={() => void refill()}
        onCancel={() => setConfirm(null)}
      >
        {d.refillText}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === "remove"}
        title={d.removeTitle}
        confirmLabel={d.remove}
        danger
        onConfirm={() => void remove()}
        onCancel={() => setConfirm(null)}
      >
        {d.removeText}
      </ConfirmDialog>
    </dialog>
  );
}

function Section({ title, hint: note, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <legend style={{ font: `700 14px ${F.display}`, padding: 0, marginBottom: 4 }}>{title}</legend>
      {note && <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 6 }}>{note}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 10, marginTop: 6 }}>{children}</div>
    </fieldset>
  );
}

function Sum({ label, value, strong, crit, note }: { label: string; value: string; strong?: boolean; crit?: boolean; note?: string }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 12, color: "var(--muted)" }}>{label}</div>
      <div
        style={{
          font: `${strong ? 700 : 600} ${strong ? 18 : 16}px ${F.display}`,
          fontVariantNumeric: "tabular-nums",
          color: crit ? "var(--crit)" : "var(--text)",
          whiteSpace: "nowrap",
        }}
      >
        {value}
      </div>
      {note && <div style={{ fontSize: 11.5, color: "var(--crit)", fontWeight: 600 }}>{note}</div>}
    </div>
  );
}

const lbl: CSSProperties = { fontSize: 12.5, color: "var(--text2)", fontWeight: 500 };
const euro: CSSProperties = { position: "absolute", left: 12, top: 11, fontSize: 13, color: "var(--muted)", pointerEvents: "none" };
const hint: CSSProperties = { padding: "8px 12px", borderRadius: 12, background: "var(--chip)", color: "var(--text2)", fontSize: 13 };
const btn: CSSProperties = {
  height: 40,
  padding: "0 16px",
  borderRadius: 12,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  font: `600 14px ${F.body}`,
  cursor: "pointer",
};
