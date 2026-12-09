/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { redirect } from "next/navigation";
import { requireDriver } from "./driver";
import type { DriverSick } from "@/lib/driver-sick";
import { parseLeave, parseSwap, type DriverLeave, type DriverSwap, type RawSwap } from "@/lib/driver-requests";

/** Loaders of the Hours, Documents and Call in sick screens (driver app, step 3). */

export type WeekStatus = "pending" | "approved" | "paid";

export type DriverHours = {
  today: string;
  weekStart: string;
  contractHours: number | null;
  /** This week, only days with hours. */
  days: { day: string; hours: number; approved: boolean }[];
  /** This week and the eight before it, newest first; only weeks with hours. */
  weeks: { weekStart: string; hours: number; status: WeekStatus }[];
  payslips: { id: string; month: string; net: number | null; paidOn: string | null; path: string }[];
};

type RawHours = {
  today: string;
  week_start: string;
  contract_hours: number | string | null;
  days: { day: string; hours: number | string; approved: boolean }[];
  weeks: { week_start: string; hours: number | string; status: WeekStatus }[];
  payslips: { id: string; month: string; net: number | string | null; paid_on: string | null; path: string }[];
};

const n = (v: number | string | null) => (v === null ? null : Number(v));

export async function loadDriverHours(): Promise<DriverHours> {
  const { supabase } = await requireDriver();
  const { data, error } = await supabase.rpc("driver_hours");
  if (error) throw new Error(error.message);
  const r = data as RawHours | null;
  if (!r) redirect("/driver/sign-in?gone=1");
  return {
    today: r.today,
    weekStart: r.week_start,
    contractHours: n(r.contract_hours),
    days: (r.days ?? []).map((d) => ({ day: d.day, hours: Number(d.hours), approved: d.approved })),
    weeks: (r.weeks ?? []).map((w) => ({ weekStart: w.week_start, hours: Number(w.hours), status: w.status })),
    payslips: (r.payslips ?? []).map((p) => ({ id: p.id, month: p.month, net: n(p.net), paidOn: p.paid_on, path: p.path })),
  };
}

export type DriverDoc = {
  id: string;
  type: string;
  partnerId: string | null;
  partner: string | null;
  expiresOn: string | null;
  issuedOn: string | null;
  uploaded: boolean;
  requested: boolean;
  /** Expired, expires within 30 days, missing or asked for, and nothing sent for it. */
  needs: boolean;
};

export type DriverSent = {
  id: string;
  type: string;
  partnerId: string | null;
  partner: string | null;
  status: "pending" | "accepted" | "rejected";
  submittedAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
};

export type DriverDocuments = {
  today: string;
  docs: DriverDoc[];
  sent: DriverSent[];
  partners: { id: string; name: string }[];
};

type RawDocuments = {
  today: string;
  docs: {
    id: string;
    type: string;
    partner_id: string | null;
    partner: string | null;
    expires_on: string | null;
    issued_on: string | null;
    uploaded: boolean;
    requested: boolean;
    needs: boolean;
  }[];
  sent: {
    id: string;
    type: string;
    partner_id: string | null;
    partner: string | null;
    status: DriverSent["status"];
    submitted_at: string;
    reviewed_at: string | null;
    review_note: string | null;
  }[];
  partners: { id: string; name: string }[];
};

export async function loadDriverDocuments(): Promise<DriverDocuments> {
  const { supabase } = await requireDriver();
  const { data, error } = await supabase.rpc("driver_documents");
  if (error) throw new Error(error.message);
  const r = data as RawDocuments | null;
  if (!r) redirect("/driver/sign-in?gone=1");
  return {
    today: r.today,
    docs: (r.docs ?? []).map((d) => ({
      id: d.id,
      type: d.type,
      partnerId: d.partner_id,
      partner: d.partner,
      expiresOn: d.expires_on,
      issuedOn: d.issued_on,
      uploaded: d.uploaded,
      requested: d.requested,
      needs: d.needs,
    })),
    sent: (r.sent ?? []).map((s) => ({
      id: s.id,
      type: s.type,
      partnerId: s.partner_id,
      partner: s.partner,
      status: s.status,
      submittedAt: s.submitted_at,
      reviewedAt: s.reviewed_at,
      reviewNote: s.review_note,
    })),
    partners: (r.partners ?? []).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** The sick report that covers today or later, or null. */
export async function loadDriverSick(): Promise<DriverSick | null> {
  const { supabase } = await requireDriver();
  const { data, error } = await supabase.rpc("driver_sick_open");
  if (error) throw new Error(error.message);
  return data ? parseSick(data as RawSick) : null;
}

export type RawSick = {
  id: string;
  starts_on: string;
  back: DriverSick["back"];
  back_on: string | null;
  note: string | null;
  callback: boolean;
  created_at: string;
  handled: boolean;
  can_undo: boolean;
  recovered?: boolean;
  recovered_by_office?: boolean;
  can_recover?: boolean;
  released: { day: string; route: string | null; depot: string }[] | null;
};

export function parseSick(r: RawSick): DriverSick {
  return {
    id: r.id,
    startsOn: r.starts_on,
    back: r.back,
    backOn: r.back_on,
    note: r.note,
    callback: r.callback,
    createdAt: r.created_at,
    handled: r.handled,
    recovered: r.recovered === true,
    recoveredByOffice: r.recovered_by_office === true,
    canRecover: r.can_recover === true,
    canUndo: r.can_undo,
    released: r.released ?? [],
  };
}

/** Leave requests and hours left (the Leave screen). */
export async function loadDriverLeave(): Promise<DriverLeave> {
  const { supabase } = await requireDriver();
  const { data, error } = await supabase.rpc("driver_leave");
  if (error) throw new Error(error.message);
  return parseLeave(data as Parameters<typeof parseLeave>[0]);
}

/** Swaps this driver asked for or was asked (open ones, and decided ones of the last two weeks). */
export async function loadDriverSwaps(): Promise<DriverSwap[]> {
  const { supabase } = await requireDriver();
  const { data, error } = await supabase.rpc("driver_swaps");
  if (error) throw new Error(error.message);
  return ((data ?? []) as RawSwap[]).map(parseSwap);
}

/** The colleagues who could take one of this driver's shifts; null when the shift cannot be swapped. */
export async function loadSwapColleagues(shiftId: string): Promise<{ id: string; name: string }[] | null> {
  const { supabase } = await requireDriver();
  const { data, error } = await supabase.rpc("driver_swap_colleagues", { shift: shiftId });
  if (error) return null;
  return (data ?? []) as { id: string; name: string }[];
}
