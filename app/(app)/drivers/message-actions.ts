"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { revalidatePath } from "next/cache";
import { may, planningLimit } from "@/lib/access";
import { requireUser } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/i;
const DEPOT = /^[a-z0-9_-]{1,40}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type MessageAudience =
  | { kind: "driver"; driverId: string; label: string }
  | { kind: "all" }
  | { kind: "depot"; depotId: string; label: string }
  | { kind: "day"; day: string; depotId: string | null; label: string };

/** Whether this person may message drivers: Drivers "edit", or Planning "edit" over every depot. */
export async function mayMessageDrivers(): Promise<boolean> {
  const { user } = await requireUser();
  return may(user, "drivers", 2) || (may(user, "planning", 2) && planningLimit(user) === null);
}

/**
 * Sends a message to one driver or a group, shown in their app and pushed to
 * phones with notifications on. Only drivers with the app who work with us
 * get it. Returns how many drivers got it; the database checks who may send.
 */
export async function sendDriverMessage(body: string, to: MessageAudience): Promise<{ ok: true; sent: number } | { ok: false; error: "empty" | "denied" | "failed" }> {
  const { supabase, user } = await requireUser();
  if (!(may(user, "drivers", 2) || (may(user, "planning", 2) && planningLimit(user) === null))) return { ok: false, error: "denied" };
  const text = typeof body === "string" ? body.trim() : "";
  if (!text || text.length > 1000) return { ok: false, error: "empty" };
  if (!to || typeof to !== "object") return { ok: false, error: "failed" };
  const label = "label" in to && typeof to.label === "string" ? to.label.slice(0, 200) : null;

  let args: { body: string; audience: string; target?: string; depot?: string; on_day?: string; label?: string | null };
  switch (to.kind) {
    case "driver":
      if (!UUID.test(to.driverId)) return { ok: false, error: "failed" };
      args = { body: text, audience: "driver", target: to.driverId, label };
      break;
    case "all":
      args = { body: text, audience: "all", label: null };
      break;
    case "depot":
      if (!DEPOT.test(to.depotId)) return { ok: false, error: "failed" };
      args = { body: text, audience: "depot", depot: to.depotId, label };
      break;
    case "day":
      if (!DAY.test(to.day) || (to.depotId !== null && !DEPOT.test(to.depotId))) return { ok: false, error: "failed" };
      args = { body: text, audience: "day", on_day: to.day, ...(to.depotId ? { depot: to.depotId } : {}), label };
      break;
    default:
      return { ok: false, error: "failed" };
  }

  const { data, error } = await supabase.rpc("send_driver_message", args);
  if (error) return { ok: false, error: error.code === "42501" ? "denied" : "failed" };
  if (to.kind === "driver") revalidatePath(`/drivers/${to.driverId}`);
  return { ok: true, sent: Number(data ?? 0) };
}
