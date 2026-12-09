/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { cache } from "react";
import { getDriver, requireDriver } from "./driver";

/** Loaders of the driver app's Fines page and profile photo (migration 20261209040000). */

export type DriverFine = {
  id: string;
  kind: string;
  occurredOn: string | null;
  /** "HH:MM", or null. */
  occurredAt: string | null;
  /** The amount on the fine (or of the charge). */
  amount: number;
  /** The company's administration fee on it, VAT excluded (0 when none). */
  adminFee: number;
  /** What the driver pays: amount + adminFee. */
  total: number;
  /** Deducted from pay so far. */
  paid: number;
  status: "Open" | "Deducting" | "Settled" | "Waived" | "Disputed";
  description: string | null;
  location: string | null;
  plate: string | null;
  reference: string | null;
  dueOn: string | null;
  /** The fine's PDF or photo, when the office kept it. */
  filePath: string | null;
  disputedAt: string | null;
  disputeReason: string | null;
};

type RawFine = {
  id: string;
  kind: string;
  occurred_on: string | null;
  occurred_at: string | null;
  amount: number | string;
  /** Before migration 20261209140000 there is none. */
  admin_fee?: number | string;
  paid: number | string;
  status: DriverFine["status"];
  description: string | null;
  location: string | null;
  plate: string | null;
  reference: string | null;
  due_on: string | null;
  file_path: string | null;
  disputed_at: string | null;
  dispute_reason: string | null;
};

/** The signed-in driver's fines and other charges, newest first. Null before the migration. */
export async function loadDriverFines(): Promise<DriverFine[] | null> {
  const { supabase } = await requireDriver();
  const { data, error } = await supabase.rpc("driver_fines");
  if (error) {
    if (/driver_fines/.test(error.message)) return null;
    throw new Error(error.message);
  }
  return ((data ?? []) as RawFine[]).map((r) => ({
    id: r.id,
    kind: r.kind,
    occurredOn: r.occurred_on,
    occurredAt: r.occurred_at,
    amount: Number(r.amount),
    adminFee: Number(r.admin_fee ?? 0),
    total: Math.round((Number(r.amount) + Number(r.admin_fee ?? 0)) * 100) / 100,
    paid: Number(r.paid),
    status: r.status,
    description: r.description,
    location: r.location,
    plate: r.plate,
    reference: r.reference,
    dueOn: r.due_on,
    filePath: r.file_path,
    disputedAt: r.disputed_at,
    disputeReason: r.dispute_reason,
  }));
}

/** Still to pay off: nothing once settled or waived. */
export const fineOpen = (f: DriverFine) =>
  f.status === "Settled" || f.status === "Waived" ? 0 : Math.max(0, Math.round((f.total - f.paid) * 100) / 100);

/**
 * The file of the signed-in driver's accepted selfie (their profile photo), or
 * null. Never throws: without a photo (or before the migration) the app shows
 * initials. Cached per request: the profile button and the Me page share it.
 */
export const loadDriverPhoto = cache(async (): Promise<string | null> => {
  const d = await getDriver();
  if (d.state !== "ok") return null;
  const { data, error } = await d.supabase.rpc("driver_photo");
  return error || typeof data !== "string" ? null : data;
});

/** The URL of the profile photo: the file name keeps it in the browser cache until a new selfie is accepted. */
export const photoUrl = (path: string) => `/driver/photo?v=${encodeURIComponent(path.slice(path.lastIndexOf("/") + 1))}`;
