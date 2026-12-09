"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useState, type CSSProperties, type ReactNode } from "react";
import { Icon, ICONS } from "@/components/Icon";
import { Chip, Mono, panelGlass, type Tone } from "@/components/ListKit";
import { useRowKit, type RowKit } from "@/components/table/useRowKit";
import { eur } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { fineFileLink } from "./fine-actions";
import type { Charge } from "./view";

const CHARGE_TONE: Record<string, Tone> = { Open: "warn", Deducting: "info", Settled: "ok", Waived: "neutral", Disputed: "crit" };

/**
 * The profile's Fines tab: what is open, paid and disputed, every fine, and
 * one fine in full with who had the van that day (from the van history).
 */
export function FinesTab({ charges: all, onAdd }: { charges: Charge[]; onAdd: (() => void) | null }) {
  const t = useT("driver");
  const tf = t.fines;
  const f = useFormat();
  const kit = useRowKit<Charge>({
    table: "driver_charges",
    id: (c) => c.id,
    name: (c) => `${c.kind} ${eur(c.total, 2)}`,
    values: (c) => c.raw,
  });
  const charges = kit.visible(all);
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = charges.find((c) => c.id === picked) ?? charges.find((c) => c.open > 0) ?? charges[0] ?? null;

  const open = charges.reduce((s, c) => s + c.open, 0);
  const paid = charges.reduce((s, c) => s + (c.status === "Settled" ? c.total : c.status === "Waived" ? 0 : c.paid), 0);
  const disputed = charges.filter((c) => c.status === "Disputed").reduce((s, c) => s + c.total, 0);

  const cols = "minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.1fr) 28px";
  return (
    <div style={{ display: "grid", gap: 16 }}>
      {kit.dialogs}
      <div className="wrap" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 16 }}>
        <Total label={tf.open} value={open} tone="warn" icon={ICONS.deductions} />
        <Total label={tf.paid} value={paid} tone="ok" icon={ICONS.check} />
        <Total label={tf.disputed} value={disputed} tone="info" icon={ICONS.flag} />
      </div>

      <section style={{ ...panelGlass, padding: 18, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, font: `500 11px ${F.mono}`, letterSpacing: ".14em", color: "var(--faint)" }}>
            {t.charges.title.toUpperCase()}
            {charges.length ? ` · ${charges.length}` : ""}
          </h2>
          <span style={{ display: "inline-flex", gap: 14 }}>
            <Link href="/deductions" style={{ color: "var(--green)", font: `600 12px ${F.body}`, textDecoration: "none" }}>
              {tf.allDeductions}
            </Link>
            {onAdd && (
              <button type="button" onClick={onAdd} style={linkBtn}>
                <Icon d={ICONS.plus} size={13} />
                {t.manage.add}
              </button>
            )}
          </span>
        </div>
        {charges.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--muted)", padding: "8px 10px", borderRadius: 10, background: "var(--head)" }}>
            {t.charges.none}
          </div>
        ) : (
          <div role="table" style={{ borderRadius: 12, background: "var(--head)", overflow: "hidden", fontSize: 13 }}>
            <div role="row" style={{ ...row(cols), padding: "8px 12px", fontSize: 11, color: "var(--faint)" }}>
              <span role="columnheader">{tf.date}</span>
              <span role="columnheader">{tf.plate}</span>
              <span role="columnheader">{tf.amount}</span>
              <span role="columnheader">{tf.status}</span>
              <span />
            </div>
            {charges.map((c) => {
              const on = chosen?.id === c.id;
              return (
                <div
                  key={c.id}
                  role="row"
                  aria-selected={on}
                  tabIndex={0}
                  {...kit.rowProps(c)}
                  onClick={(e) => {
                    if (!(e.target as HTMLElement).closest("button, a, input")) setPicked(c.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && e.target === e.currentTarget) setPicked(c.id);
                  }}
                  style={{
                    ...row(cols),
                    padding: "8px 12px",
                    borderTop: "1px solid var(--row-line)",
                    cursor: "pointer",
                    background: on ? "var(--tint)" : undefined,
                    boxShadow: on ? "inset 3px 0 0 var(--green)" : undefined,
                    opacity: c.open === 0 && !on ? 0.75 : 1,
                  }}
                >
                  <span role="cell">{c.occurredOn ? f.date(c.occurredOn) : "—"}</span>
                  <span role="cell">{c.plate ? <Mono>{c.plate}</Mono> : "—"}</span>
                  <span role="cell" style={{ fontWeight: 600 }}>
                    {eur(c.total, 2)}
                    {c.adminFee > 0 && (
                      <span style={{ display: "block", fontSize: 11, fontWeight: 400, color: "var(--muted)" }}>
                        {tf.withFee(eur(c.amount, 2), eur(c.adminFee, 2))}
                      </span>
                    )}
                  </span>
                  <span role="cell">{kit.cell(c, "status", <Chip tone={CHARGE_TONE[c.status] ?? "neutral"}>{c.status}</Chip>)}</span>
                  <span style={{ justifySelf: "end" }}>{kit.menu(c)}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {chosen && <FineDetail c={chosen} cell={kit.cell} />}
    </div>
  );
}

/** One fine in full: when to pay, its reference, and whether the driver had the van that day. */
function FineDetail({ c, cell }: { c: Charge; cell: RowKit<Charge>["cell"] }) {
  const t = useT("driver");
  const tf = t.fines;
  const f = useFormat();
  const van = c.van;
  const vanLine = van && (van.state === "other" ? t.charges.van.other(van.who) : t.charges.van[van.state]);
  const [opening, setOpening] = useState(false);
  const openFile = async () => {
    // Open the tab now: a window opened after an await is blocked as a pop-up.
    const tab = window.open("", "_blank");
    setOpening(true);
    const res = await fineFileLink(c.id).catch(() => ({ ok: false as const }));
    setOpening(false);
    if (res.ok && tab) tab.location.href = res.url;
    else {
      tab?.close();
      toast({ text: tf.fileFailed, tone: "crit" });
    }
  };
  return (
    <section style={{ ...panelGlass, padding: 18, display: "grid", gap: 12 }}>
      <h2 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, font: `700 16px ${F.display}` }}>
        <Icon d={ICONS.documents} size={16} />
        {tf.detail}
      </h2>
      <div
        className="wrap"
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.1fr) minmax(0, 1.3fr) auto",
          gap: 18,
          padding: 16,
          borderRadius: 14,
          background: "var(--head)",
          alignItems: "start",
        }}
      >
        <div style={{ display: "grid", gap: 12, minWidth: 0 }}>
          <div style={{ font: `700 17px ${F.display}` }}>
            {c.kind} · {eur(c.total, 2)}
          </div>
          {c.adminFee > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "3px 16px", fontSize: 13, maxWidth: 300 }}>
              <span style={{ color: "var(--muted)" }}>{tf.fineAmount}</span>
              <span style={{ textAlign: "right" }}>{eur(c.amount, 2)}</span>
              <span style={{ color: "var(--muted)" }}>{tf.adminFee}</span>
              <span style={{ textAlign: "right" }}>{eur(c.adminFee, 2)}</span>
              <span style={{ fontWeight: 600, borderTop: "1px solid var(--row-line)", paddingTop: 3 }}>{tf.total}</span>
              <span style={{ fontWeight: 600, textAlign: "right", borderTop: "1px solid var(--row-line)", paddingTop: 3 }}>
                {eur(c.total, 2)}
              </span>
            </div>
          )}
          <Fact icon={ICONS.calendar} label={tf.dueOn}>
            {cell(c, "due_on", c.dueOn ? f.date(c.dueOn) : <span style={{ color: "var(--muted)", fontWeight: 400 }}>{tf.noDue}</span>)}
          </Fact>
          <Fact icon={ICONS.qr} label={tf.reference}>
            {cell(c, "reference", c.reference ? <Mono>{c.reference}</Mono> : "—")}
          </Fact>
          {c.hasFile && (
            <button type="button" onClick={() => void openFile()} disabled={opening} style={{ ...linkBtn, justifySelf: "start" }}>
              <Icon d={ICONS.documents} size={14} />
              {tf.openFile}
            </button>
          )}
        </div>
        <div style={{ display: "grid", gap: 10, minWidth: 0, fontSize: 13 }}>
          {vanLine && (
            <Check ok={van!.state === "this"} icon={ICONS.fleet}>
              {vanLine}
              {c.plate && c.occurredOn ? ` (${c.plate}, ${f.date(c.occurredOn)}${c.occurredAt ? ` ${c.occurredAt}` : ""})` : ""}
            </Check>
          )}
          {van && <Check ok={van.state === "this"}>{van.state === "this" ? tf.confirmed : tf.toCheck}</Check>}
          {c.dispute && (
            <div style={{ padding: "8px 10px", borderRadius: 10, background: "var(--crit-bg)", color: "var(--text)" }}>
              <div style={{ fontWeight: 600, color: "var(--crit)" }}>{tf.disputedOn(f.date(c.dispute.at.slice(0, 10)))}</div>
              {c.dispute.reason && <div style={{ overflowWrap: "anywhere", marginTop: 2 }}>“{c.dispute.reason}”</div>}
              {c.status === "Disputed" && <div style={{ color: "var(--muted)", marginTop: 4, fontSize: 12 }}>{tf.disputeHow}</div>}
            </div>
          )}
          {(c.location || c.description) && (
            <div style={{ color: "var(--muted)", overflowWrap: "anywhere" }}>{[c.description, c.location].filter(Boolean).join(" · ")}</div>
          )}
          {c.paid > 0 && <div style={{ color: "var(--muted)" }}>{tf.deducted(eur(c.paid, 2), eur(c.total, 2))}</div>}
        </div>
        <div>{cell(c, "status", <Chip tone={CHARGE_TONE[c.status] ?? "neutral"}>{c.status}</Chip>)}</div>
      </div>
    </section>
  );
}

function Total({ label, value, tone, icon }: { label: string; value: number; tone: "warn" | "ok" | "info"; icon: string }) {
  const color = tone === "warn" ? "var(--warn)" : tone === "ok" ? "var(--green)" : "var(--info, var(--text2))";
  return (
    <div
      style={{
        ...panelGlass,
        padding: "16px 18px",
        display: "flex",
        alignItems: "center",
        gap: 14,
        borderColor: color,
        boxShadow: `inset 0 0 0 1px ${color}`,
      }}
    >
      <span style={{ color, display: "grid", placeItems: "center" }}>
        <Icon d={icon} size={26} />
      </span>
      <div>
        <div style={{ fontSize: 13, color: "var(--text2)", fontWeight: 600 }}>{label}</div>
        <div style={{ font: `700 22px ${F.display}`, color: tone === "warn" ? "var(--warn)" : "var(--text)" }}>{eur(value, 2)}</div>
      </div>
    </div>
  );
}

function Fact({ icon, label, children }: { icon: string; label: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
      <span style={{ color: "var(--muted)", marginTop: 2 }}>
        <Icon d={icon} size={16} />
      </span>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 12, color: "var(--muted)" }}>{label}</div>
        <div style={{ font: `600 15px ${F.body}` }}>{children}</div>
      </div>
    </div>
  );
}

function Check({ ok, icon, children }: { ok: boolean; icon?: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
      <span style={{ color: ok ? "var(--green)" : "var(--warn)", flex: "none", marginTop: 1 }}>
        <Icon d={icon ?? (ok ? ICONS.check : ICONS.flag)} size={16} />
      </span>
      <span style={{ overflowWrap: "anywhere" }}>{children}</span>
    </div>
  );
}

const row = (cols: string): CSSProperties => ({ display: "grid", gridTemplateColumns: cols, gap: 10, alignItems: "center" });
const linkBtn: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  padding: 0,
  border: 0,
  background: "transparent",
  color: "var(--green)",
  font: `600 12px ${F.body}`,
  cursor: "pointer",
};
