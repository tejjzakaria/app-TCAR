"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type CSSProperties } from "react";
import { CheckChips } from "@/components/Choice";
import { Chip } from "@/components/ListKit";
import { describeVanCheckRule } from "@/components/VanCheckRuleEditor";
import { VanCheckRulesEditor } from "@/components/VanCheckRulesEditor";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import {
  mergeVanCheckRules,
  PHOTO_ITEMS,
  sameVanCheckRule,
  VAN_CHECK_ITEMS,
  vanCheckRulesJson,
  type VanCheckItem,
  type VanCheckOverrides,
  type VanCheckRules,
} from "@/lib/van-check-rule";
import { askVanCheck, setDriverVanRules } from "./van-check-actions";

export type VanRuleData = {
  /** The driver's own rules for some steps; null: all the company's. */
  own: VanCheckOverrides | null;
  company: VanCheckRules;
  /** The office asked for steps at the next check (still open). */
  requestedAt: string | null;
  /** Which steps were asked; null: all of them. */
  askedItems: VanCheckItem[] | null;
  canEdit: boolean;
};

const box: CSSProperties = { display: "flex", flexDirection: "column", gap: 8, fontSize: 13, padding: "10px 12px", borderRadius: 10, background: "var(--head)" };
const linkBtn: CSSProperties = { border: 0, padding: 0, background: "transparent", color: "var(--green)", font: `600 13px ${F.body}`, cursor: "pointer" };

/** On the driver page: when this driver does each step of the van check, and asking for steps at the next check. */
export function VanRuleBox({ driverId, driverName, data }: { driverId: string; driverName: string; data: VanRuleData }) {
  const t = useT("driver").appPanel.vanRule;
  const tv = useT("settings").vanCheck;
  const tc = useT("common");
  const f = useFormat();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [askItems, setAskItems] = useState<VanCheckItem[]>([...VAN_CHECK_ITEMS]);
  const [requestedAt, setRequestedAt] = useState(data.requestedAt);
  const [askedItems, setAskedItems] = useState(data.askedItems);
  const [pending, startTransition] = useTransition();
  const firstName = driverName.split(" ")[0] || driverName;
  const rules = mergeVanCheckRules(data.company, data.own);
  const ownCount = data.own ? Object.keys(data.own).length : 0;
  const photosSame = PHOTO_ITEMS.every((k) => sameVanCheckRule(rules[k], rules.front));

  const ask = (items: VanCheckItem[] | null) =>
    startTransition(async () => {
      const r = await askVanCheck(driverId, items).catch(() => ({ ok: false as const, error: t.failed }));
      if (!r.ok) {
        toast({ text: r.error, tone: "crit" });
        return;
      }
      setRequestedAt(r.at ?? null);
      setAskedItems(items && items.length < VAN_CHECK_ITEMS.length ? items : null);
      setAsking(false);
      toast({ text: items ? t.askDone(firstName) : t.unasked });
      router.refresh();
    });

  const line = (name: string, text: string, own: boolean) => (
    <div key={name} style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
      <span style={{ fontWeight: 600, minWidth: 130 }}>{name}</span>
      <span style={{ color: "var(--text2)" }}>{text}</span>
      {own && <Chip tone="info">{t.own}</Chip>}
    </div>
  );
  const isOwn = (k: VanCheckItem) => Boolean(data.own?.[k]);

  return (
    <div style={box}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 260px", minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
          {line(tv.items.qr, describeVanCheckRule(rules.qr, tv), isOwn("qr"))}
          {photosSame
            ? line(tv.allPhotos, describeVanCheckRule(rules.front, tv), PHOTO_ITEMS.some(isOwn))
            : PHOTO_ITEMS.map((k) => line(tv.items[k], describeVanCheckRule(rules[k], tv), isOwn(k)))}
          {line(tv.items.damage, describeVanCheckRule(rules.damage, tv), isOwn("damage"))}
          <div style={{ color: "var(--muted)", marginTop: 2 }}>{ownCount ? t.ownSome(ownCount) : t.companyAll}</div>
        </div>
        {data.canEdit && (
          <button type="button" style={linkBtn} onClick={() => setEditing(true)}>
            {t.change}
          </button>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, borderTop: "1px solid var(--row-line)", paddingTop: 8 }}>
        {requestedAt ? (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ flex: "1 1 220px", minWidth: 0 }}>
              <Chip tone="warn">{t.asked(f.ago(requestedAt))}</Chip>
              <span style={{ display: "block", marginTop: 4 }}>
                {t.askedWhat(askedItems ? askedItems.map((i) => tv.items[i]).join(", ") : t.askAll)}
              </span>
              <span style={{ display: "block", color: "var(--muted)", marginTop: 2 }}>{t.askedHint}</span>
            </span>
            {data.canEdit && (
              <button type="button" style={linkBtn} disabled={pending} onClick={() => ask(null)}>
                {t.unask}
              </button>
            )}
          </div>
        ) : asking ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={{ fontWeight: 600 }}>{t.askTitle}</span>
            <CheckChips
              label={t.askTitle}
              disabled={pending}
              value={askItems}
              onChange={(v) => setAskItems(VAN_CHECK_ITEMS.filter((i) => v.includes(i)))}
              options={VAN_CHECK_ITEMS.map((i) => ({ value: i, label: tv.items[i] }))}
            />
            <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
              <button type="button" style={linkBtn} disabled={pending || !askItems.length} onClick={() => ask(askItems)}>
                {t.askSend}
              </button>
              <button type="button" style={{ ...linkBtn, color: "var(--muted)" }} disabled={pending} onClick={() => setAsking(false)}>
                {tc.cancel}
              </button>
            </div>
          </div>
        ) : (
          data.canEdit && (
            <button type="button" style={{ ...linkBtn, alignSelf: "flex-start" }} disabled={pending} onClick={() => setAsking(true)}>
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
  const [own, setOwn] = useState<VanCheckOverrides>(data.own ?? {});
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const save = () => {
    const some = Object.keys(own).length > 0;
    if (some && !vanCheckRulesJson(own, false)) return setError(tv.invalid);
    setError(null);
    startTransition(async () => {
      const r = await setDriverVanRules(driverId, some ? own : null).catch(() => ({ ok: false as const, error: t.failed }));
      if (!r.ok) return setError(r.error);
      toast({ text: t.saved });
      onClose(true);
    });
  };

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
        width: "min(620px, calc(100vw - 32px))",
        maxHeight: "calc(100dvh - 32px)",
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
        <VanCheckRulesEditor
          idPrefix={`driver-${driverId}`}
          base={data.company}
          value={own}
          disabled={pending}
          onChange={(next) => {
            setError(null);
            setOwn(next);
          }}
        />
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
