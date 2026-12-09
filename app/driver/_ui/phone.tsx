"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react";
import { useT } from "@/lib/i18n/client";
import { e164, prettyPhone } from "@/lib/phone";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { ErrorLine, Sheet, SheetHead } from "../team/sheet-parts";
import { D, Ic } from "./icons";
import { field, muted } from "./styles";

/** The day "Later" was tapped, per driver: the ask stays away for the rest of that day. */
const LATER = "tc-driver-phone-later";

/** Today in the Netherlands as YYYY-MM-DD, so "later" ends at Dutch midnight. */
function dutchDay(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date());
}

type Problem = "empty" | "invalid" | "notReady" | "failed";

/**
 * The phone number field and its Save button. Takes Dutch numbers with or
 * without +31 ("06 1234 5678") and international ones ("+32 470 12 34 56"),
 * and saves them in international form, as lib/phone.ts reads them.
 */
function PhoneForm({ initial, autoFocus, onSaved, extra }: { initial: string; autoFocus?: boolean; onSaved: (phone: string) => void; extra?: ReactNode }) {
  const t = useT("driverApp").phone;
  const id = useId();
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const save = async () => {
    if (!value.trim()) return setProblem("empty");
    const n = e164(value);
    if (!n) return setProblem("invalid");
    setBusy(true);
    setProblem(null);
    const { error } = await createDriverBrowserClient().rpc("driver_set_phone", { phone: n });
    setBusy(false);
    if (error) {
      // Before migration 20261209130000 the function is missing.
      setProblem(error.code === "PGRST202" || error.code === "42883" ? "notReady" : error.code === "22023" ? "invalid" : "failed");
      return;
    }
    onSaved(n);
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      style={{ display: "flex", flexDirection: "column", gap: 12 }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <label htmlFor={`${id}-phone`} style={{ margin: "0 4px", fontSize: 13, fontWeight: 600, color: "var(--text2)" }}>
          {t.label}
        </label>
        <input
          id={`${id}-phone`}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          enterKeyHint="done"
          maxLength={30}
          placeholder={t.placeholder}
          // The HTML attribute, not React's autoFocus: showModal() then puts focus here instead of on the close button.
          ref={(el) => {
            if (el && autoFocus) el.setAttribute("autofocus", "");
          }}
          value={value}
          disabled={busy}
          aria-invalid={problem === "empty" || problem === "invalid" || undefined}
          aria-describedby={`${id}-hint${problem ? ` ${id}-error` : ""}`}
          onChange={(e) => {
            setValue(e.target.value);
            if (problem) setProblem(null);
          }}
          style={{ ...field, fontSize: 17, letterSpacing: ".02em" }}
        />
        <span id={`${id}-hint`} style={{ margin: "0 4px", fontSize: 12, color: "var(--muted)" }}>
          {t.hint}
        </span>
      </div>
      {problem && (
        <div id={`${id}-error`}>
          <ErrorLine text={t.errors[problem]} />
        </div>
      )}
      <button type="submit" className="drv-cta press" disabled={busy}>
        {busy ? t.saving : t.save}
      </button>
      {extra}
    </form>
  );
}

/**
 * "Add your phone number": a sheet on the Today screen for a driver with no
 * usable phone number on file. "Later" (or Escape) hides it until tomorrow,
 * kept on this phone. The Today page leaves it out while the driver is in the
 * middle of the van check, so it never stands between them and clocking in.
 */
export function PhoneAsk({ driverId, current }: { driverId: string; current: string | null }) {
  const t = useT("driverApp").phone;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const key = `${LATER}:${driverId}`;

  useEffect(() => {
    let later: string | null = null;
    try {
      later = localStorage.getItem(key);
    } catch {
      // Private mode without storage: ask, "Later" then lasts until the next visit.
    }
    if (later === dutchDay()) return;
    // Shown after the first render (and a breath after the page), so server and phone render the same page first.
    const show = setTimeout(() => setOpen(true), 600);
    return () => clearTimeout(show);
  }, [key]);

  if (!open) return null;

  const later = () => {
    try {
      localStorage.setItem(key, dutchDay());
    } catch {
      // Nothing kept: it asks again on the next visit.
    }
    setOpen(false);
  };

  return (
    <Sheet labelledBy="drv-phone-ask" busy={false} onClose={later}>
      {(close) => (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <SheetHead id="drv-phone-ask" title={current ? t.fixTitle : t.askTitle} busy={false} backLabel="" closeLabel={t.later} onClose={close} />
          <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
            <span aria-hidden="true" style={iconTile}>
              <Ic d={D.phone} size={20} />
            </span>
            <p style={{ ...muted, fontSize: 15 }}>{current ? t.fixBody(current) : t.askBody}</p>
          </div>
          <PhoneForm
            initial={current ?? ""}
            autoFocus
            onSaved={() => {
              setOpen(false);
              router.refresh();
            }}
            extra={
              <button type="button" className="drv-btn2 press" onClick={close}>
                {t.later}
              </button>
            }
          />
        </div>
      )}
    </Sheet>
  );
}

/** Me → My details: the phone number with a button to add or change it. */
export function PhoneEdit({ current }: { current: string | null }) {
  const t = useT("driverApp").phone;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const shown = e164(current);
  return (
    <>
      <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span>{shown ? prettyPhone(shown) : (current ?? "–")}</span>
          <button
            type="button"
            className="press"
            aria-haspopup="dialog"
            onClick={() => {
              setSaved(false);
              setOpen(true);
            }}
            style={editBtn}
          >
            {current ? t.change : t.add}
          </button>
        </span>
        {saved && (
          <span role="status" style={{ fontSize: 12, fontWeight: 600, color: "var(--ok)" }}>
            {t.saved}
          </span>
        )}
      </span>
      {open && (
        <Sheet labelledBy="drv-phone-edit" busy={false} onClose={() => setOpen(false)}>
          {(close) => (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <SheetHead id="drv-phone-edit" title={current ? t.changeTitle : t.askTitle} busy={false} backLabel="" closeLabel={t.close} onClose={close} />
              <PhoneForm
                initial={shown ? prettyPhone(shown) : (current ?? "")}
                autoFocus
                onSaved={() => {
                  setSaved(true);
                  close();
                  router.refresh();
                }}
              />
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}

const iconTile: CSSProperties = {
  width: 42,
  height: 42,
  borderRadius: 13,
  flex: "none",
  display: "grid",
  placeItems: "center",
  background: "var(--tint)",
  color: "var(--green)",
};


const editBtn: CSSProperties = {
  minHeight: 32,
  padding: "4px 12px",
  borderRadius: 10,
  border: "1px solid var(--line)",
  background: "var(--field)",
  color: "var(--text)",
  fontSize: 13,
  fontWeight: 700,
};
