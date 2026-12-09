"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type CSSProperties } from "react";
import { Chip } from "@/components/ListKit";
import { describeVanCheckRule, VanCheckRuleEditor } from "@/components/VanCheckRuleEditor";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { vanCheckRuleJson, type VanCheckRule } from "@/lib/van-check-rule";
import { askVanPhotos, setDriverVanRule } from "./van-check-actions";

export type VanRuleData = {
  /** The driver's own rule; null: the company's. */
  own: VanCheckRule | null;
  company: VanCheckRule;
  /** The office asked for photos at the next check (still open). */
  requestedAt: string | null;
  canEdit: boolean;
};

const box: CSSProperties = { display: "flex", flexDirection: "column", gap: 8, fontSize: 13, padding: "10px 12px", borderRadius: 10, background: "var(--head)" };
const linkBtn: CSSProperties = { border: 0, padding: 0, background: "transparent", color: "var(--green)", font: `600 13px ${F.body}`, cursor: "pointer" };

/** On the driver page: when this driver takes the six van photos, and asking for them at the next check. */
export function VanRuleBox({ driverId, driverName, data }: { driverId: string; driverName: string; data: VanRuleData }) {
  const t = useT("driver").appPanel.vanRule;
  const tv = useT("settings").vanCheck;
  const f = useFormat();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [requestedAt, setRequestedAt] = useState(data.requestedAt);
  const [pending, startTransition] = useTransition();
  const firstName = driverName.split(" ")[0] || driverName;
  const rule = data.own ?? data.company;

  const ask = (on: boolean) =>
    startTransition(async () => {
      const r = await askVanPhotos(driverId, on).catch(() => ({ ok: false as const, error: t.failed }));
      if (!r.ok) {
        toast({ text: r.error, tone: "crit" });
        return;
      }
      setRequestedAt(r.at ?? null);
      toast({ text: on ? t.askDone(firstName) : t.unasked });
      router.refresh();
    });

  return (
    <div style={box}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 220px", minWidth: 0 }}>
          <div style={{ fontWeight: 600 }}>{describeVanCheckRule(rule, tv)}</div>
          <div style={{ color: "var(--muted)", marginTop: 2 }}>{data.own ? t.own : t.company}</div>
        </div>
        {data.own && <Chip tone="info">{t.own}</Chip>}
        {data.canEdit && (
          <button type="button" style={linkBtn} onClick={() => setEditing(true)}>
            {t.change}
          </button>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", borderTop: "1px solid var(--row-line)", paddingTop: 8 }}>
        {requestedAt ? (
          <>
            <span style={{ flex: "1 1 220px", minWidth: 0 }}>
              <Chip tone="warn">{t.asked(f.ago(requestedAt))}</Chip>
              <span style={{ display: "block", color: "var(--muted)", marginTop: 4 }}>{t.askedHint}</span>
            </span>
            {data.canEdit && (
              <button type="button" style={linkBtn} disabled={pending} onClick={() => ask(false)}>
                {t.unask}
              </button>
            )}
          </>
        ) : (
          data.canEdit && (
            <button type="button" style={linkBtn} disabled={pending} onClick={() => ask(true)}>
              {t.ask}
            </button>
          )
        )}
      </div>
      {editing && (
        <VanRuleDialog
          driverId={driverId}
          driverName={driverName}
          data={data}
          onClose={(saved) => {
            setEditing(false);
            if (saved) router.refresh();
          }}
        />
      )}
    </div>
  );
}

function VanRuleDialog({
  driverId,
  driverName,
  data,
  onClose,
}: {
  driverId: string;
  driverName: string;
  data: VanRuleData;
  onClose: (saved: boolean) => void;
}) {
  const t = useT("driver").appPanel.vanRule;
  const tv = useT("settings").vanCheck;
  const tc = useT("common");
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [own, setOwn] = useState(data.own !== null);
  const [rule, setRule] = useState<VanCheckRule>(data.own ?? data.company);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const save = () => {
    if (own && !vanCheckRuleJson(rule)) return setError(tv.invalid);
    setError(null);
    startTransition(async () => {
      const r = await setDriverVanRule(driverId, own ? rule : null).catch(() => ({ ok: false as const, error: t.failed }));
      if (!r.ok) return setError(r.error);
      toast({ text: t.saved });
      onClose(true);
    });
  };

  const radio = (on: boolean, text: string, sub?: string) => (
    <label style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 14, cursor: "pointer" }}>
      <input
        type="radio"
        name={`${titleId}-own`}
        checked={own === on}
        disabled={pending}
        onChange={() => {
          setOwn(on);
          setError(null);
        }}
        style={{ width: 16, height: 16, marginTop: 2, accentColor: "var(--btn)" }}
      />
      <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span style={{ fontWeight: 600 }}>{text}</span>
        {sub && <span style={{ fontSize: 12, color: "var(--muted)" }}>{sub}</span>}
      </span>
    </label>
  );

  const button = { height: 40, padding: "0 16px", borderRadius: 12, font: `600 14px ${F.body}`, cursor: "pointer" } as const;

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) onClose(false);
      }}
      style={{
        width: "min(560px, calc(100vw - 32px))",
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
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: 14 }}
      >
        <div>
          <h2 id={titleId} style={{ margin: 0, font: `700 19px ${F.display}`, letterSpacing: "-.015em" }}>
            {t.dialogTitle(driverName)}
          </h2>
          <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--muted)" }}>{t.dialogText}</p>
        </div>
        <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          <legend className="sr-only-tc">{t.title}</legend>
          {radio(false, t.useCompany, describeVanCheckRule(data.company, tv))}
          {radio(true, t.useOwn)}
        </fieldset>
        {own && (
          <div style={{ padding: 14, borderRadius: 14, background: "var(--head)" }}>
            <VanCheckRuleEditor idPrefix={`driver-${driverId}`} value={rule} disabled={pending} onChange={(next) => (setError(null), setRule(next))} />
          </div>
        )}
        <Link href="/settings?tab=van-check" style={{ fontSize: 13 }}>
          {t.settingsLink}
        </Link>
        {error && (
          <p role="alert" style={{ margin: 0, fontSize: 13, color: "var(--crit)" }}>
            {error}
          </p>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
          <button
            type="button"
            onClick={() => onClose(false)}
            disabled={pending}
            style={{ ...button, border: "1px solid var(--line)", background: "var(--field)", color: "var(--text)" }}
          >
            {tc.cancel}
          </button>
          <button type="submit" disabled={pending} style={{ ...button, border: 0, background: "var(--btn)", color: "#fff", opacity: pending ? 0.6 : 1 }}>
            {pending ? tc.saving : tc.save}
          </button>
        </div>
      </form>
    </dialog>
  );
}
