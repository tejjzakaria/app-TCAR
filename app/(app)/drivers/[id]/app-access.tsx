"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, useTransition, type CSSProperties } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { todayIso } from "@/lib/dates";
import { useFormat, useT } from "@/lib/i18n/client";
import { e164, prettyPhone } from "@/lib/phone";
import { toast } from "@/lib/toast";
import { driverAppAccess } from "../actions";

/** The driver's app access: null when never invited. */
export type AppAccessState = { invitedAt: string; phone: string; lastSignInAt: string | null } | null;

const PHONE_ICON = "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2";

/**
 * "Driver app" on the driver's profile: shows whether they have the app, and
 * lets someone with Drivers "edit" send the invite (again) or remove access.
 */
export function AppAccess({
  driverId,
  driverName,
  phone,
  employment,
  app,
  canInvite,
  style,
}: {
  driverId: string;
  driverName: string;
  phone: string | null;
  employment: string;
  app: AppAccessState;
  canInvite: boolean;
  style: CSSProperties;
}) {
  const t = useT("driver").app;
  const f = useFormat();
  const [open, setOpen] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [pending, start] = useTransition();

  const number = e164(phone);
  const active = employment === "Onboarding" || employment === "Active";
  const blocked = !canInvite ? t.noRights : !active ? t.inactive : !number ? t.noPhone : null;

  const run = (action: "invite" | "revoke") =>
    start(async () => {
      const res = await driverAppAccess(driverId, action);
      if (!res.ok) {
        toast({ text: res.error, tone: "crit" });
        return;
      }
      setOpen(false);
      setConfirmRevoke(false);
      if (action === "revoke") return void toast({ text: t.removed });
      if (res.texted) return void toast({ text: t.sent(prettyPhone(res.phone ?? number ?? "")) });
      const url = res.url;
      toast({
        text: url ? `${t.ready} ${url}` : t.ready,
        tone: "info",
        ms: 15_000,
        action: url
          ? {
              label: t.copy,
              run: () => void navigator.clipboard.writeText(url).then(() => toast({ text: t.copied })),
            }
          : undefined,
      });
    });

  const status = !app
    ? number
      ? t.notInvited(prettyPhone(number))
      : null
    : app.lastSignInAt
      ? t.lastSignIn(f.ago(app.lastSignInAt))
      : t.invited(f.date(todayIso(new Date(app.invitedAt))));

  return (
    <>
      <button type="button" className="btn2" style={{ ...style, gap: 8, cursor: "pointer" }} onClick={() => setOpen(true)}>
        {app?.lastSignInAt && (
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--ok)", flex: "none" }} />
        )}
        {t.button}
        {app?.lastSignInAt && <span className="sr-only-tc">{` · ${t.using}`}</span>}
      </button>

      <ConfirmDialog
        open={open && !confirmRevoke}
        title={t.title}
        icon={PHONE_ICON}
        confirmLabel={app ? t.resend : t.invite}
        confirmDisabled={Boolean(blocked) || pending}
        onConfirm={() => run("invite")}
        onCancel={() => setOpen(false)}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {status && <p style={{ margin: 0 }}>{status}</p>}
          {app && <p style={{ margin: 0 }}>{t.onNumber(prettyPhone(app.phone))}</p>}
          {app && number && number !== app.phone && (
            <p style={{ margin: 0, color: "var(--warn)", fontWeight: 600 }}>{t.phoneChanged(prettyPhone(number))}</p>
          )}
          {blocked && <p style={{ margin: 0, color: "var(--warn)", fontWeight: 600 }}>{blocked}</p>}
          {app && canInvite && (
            <button
              type="button"
              onClick={() => setConfirmRevoke(true)}
              disabled={pending}
              style={{
                alignSelf: "flex-start",
                padding: 0,
                minHeight: 32,
                border: 0,
                background: "transparent",
                color: "var(--crit)",
                font: "inherit",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {t.revoke}
            </button>
          )}
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={open && confirmRevoke}
        title={t.revokeTitle}
        danger
        icon={PHONE_ICON}
        confirmLabel={t.revoke}
        confirmDisabled={pending}
        onConfirm={() => run("revoke")}
        onCancel={() => setConfirmRevoke(false)}
      >
        {t.revokeBody(driverName)}
      </ConfirmDialog>
    </>
  );
}
