/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { Suspense } from "react";
import { may, planningLimit } from "@/lib/access";
import { requireUser } from "@/lib/supabase/server";
import { SickHistorySlot } from "../../planning/sick-data";
import { DEFAULT_VAN_CHECK_RULES, readAskedItems, readVanCheckOverrides, readVanCheckRules } from "@/lib/van-check-rule";
import { DriverAppPanel, type AppPanelData } from "./DriverAppPanel";

type Status = { invited_at: string; last_sign_in_at: string | null; last_seen_at: string | null; phones: number; reminders: boolean };

/**
 * The driver app on the driver page: when they last opened it, their phones
 * and reminders, what was sent to them, their messages and van checks. Only
 * for drivers with an app login. Each part shows for the people who may read it.
 */
async function DriverAppLoader({ driverId, driverName }: { driverId: string; driverName: string }) {
  const { supabase, user } = await requireUser();
  if (!may(user, "drivers", 1)) return null;
  const { data: status } = await supabase.rpc("driver_app_status", { driver: driverId }).maybeSingle<Status>();
  if (!status) return null;

  const canFleet = may(user, "fleet", 1) || may(user, "planning", 1);
  const [pushRes, msgRes, vanRes, ownRuleRes, companyRuleRes] = await Promise.all([
    supabase.rpc("driver_push_status", { driver: driverId }),
    supabase.from("driver_messages").select("id, body, audience, sent_by, sent_at, read_at").eq("driver_id", driverId).order("sent_at", { ascending: false }).limit(20),
    canFleet
      ? supabase
          .from("van_checks")
          .select("id, day, plate, matched, damage, damage_note, completed_at, handled_at")
          .eq("driver_id", driverId)
          .order("day", { ascending: false })
          .limit(10)
      : Promise.resolve({ data: null, error: null }),
    // Apart: before migration 20261209160000 these columns are not there, and the rest still loads.
    supabase.from("drivers").select("van_check_rules, van_check_asked, van_check_requested_at").eq("id", driverId).maybeSingle(),
    supabase.from("company_settings").select("van_check_rules").eq("id", 1).maybeSingle(),
  ]);
  const ownRule = ownRuleRes.data as { van_check_rules: unknown; van_check_asked: unknown; van_check_requested_at: string | null } | null;

  const data: AppPanelData = {
    driverId,
    driverName,
    lastOpened: status.last_seen_at ?? status.last_sign_in_at,
    phones: status.phones,
    reminders: status.reminders,
    canMessage: may(user, "drivers", 2) || (may(user, "planning", 2) && planningLimit(user) === null),
    pushes: ((pushRes.data as { kind: string; at: string; status: string; error: string | null }[] | null) ?? []).map((p) => ({
      kind: p.kind,
      at: p.at,
      status: p.status,
      error: p.error,
    })),
    messages: msgRes.error
      ? null
      : (
          (msgRes.data ?? []) as { id: string; body: string; audience: string | null; sent_by: string; sent_at: string; read_at: string | null }[]
        ).map((m) => ({ id: m.id, body: m.body, audience: m.audience, sentBy: m.sent_by, sentAt: m.sent_at, readAt: m.read_at })),
    vanRule:
      ownRuleRes.error || !ownRule
        ? null
        : {
            own: readVanCheckOverrides(ownRule.van_check_rules),
            company: readVanCheckRules((companyRuleRes.data as { van_check_rules: unknown } | null)?.van_check_rules) ?? DEFAULT_VAN_CHECK_RULES,
            requestedAt: ownRule.van_check_requested_at,
            askedItems: readAskedItems(ownRule.van_check_asked),
            canEdit: may(user, "drivers", 2),
          },
    vanChecks:
      vanRes.error || !vanRes.data
        ? null
        : (
            vanRes.data as {
              id: string;
              day: string;
              plate: string;
              matched: boolean;
              damage: boolean | null;
              damage_note: string | null;
              completed_at: string | null;
              handled_at: string | null;
            }[]
          ).map((c) => ({
            id: c.id,
            day: c.day,
            plate: c.plate,
            matched: c.matched,
            damage: c.damage,
            damageNote: c.damage_note,
            completed: c.completed_at !== null,
            // Finished without the damage question: the QR scan was enough (migration 20261209120000).
            qrOnly: c.completed_at !== null && c.damage === null,
            handled: c.handled_at !== null,
          })),
  };
  return <DriverAppPanel {...data} />;
}

/** The driver app panel and the driver's sick reports, on the driver page. */
export function DriverAppSlot({ driverId, driverName }: { driverId: string; driverName: string }) {
  return (
    <>
      <Suspense fallback={null}>
        <DriverAppLoader driverId={driverId} driverName={driverName} />
      </Suspense>
      <SickHistorySlot driverId={driverId} days={365} />
    </>
  );
}
