/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { Suspense } from "react";
import { requireAccess } from "@/lib/supabase/server";
import { DriverRequests, type LeaveAsk, type SwapAsk } from "./DriverRequests";
import { TeamDecisions, type TeamDecision } from "./TeamDecisions";

type LeaveRow = {
  id: string;
  driver_id: string;
  kind: string;
  starts_on: string;
  ends_on: string;
  note: string | null;
  created_at: string;
  driver: { full_name: string } | null;
};

type SwapRow = {
  id: string;
  shift_id: string;
  from_driver: string;
  to_driver: string;
  shift: { day: string; starts_at: string | null; ends_at: string | null; route: string | null; depot: string | null };
  note: string | null;
  answered_at: string | null;
  from: { full_name: string } | null;
  to: { full_name: string } | null;
};

type ShiftRow = { id: string; driver_id: string; day: string; route: string | null; depot: { city: string; partner: { name: string } | null } | null };

/**
 * What drivers asked in the app and wait on the office for: pending leave
 * (Planning or Leave rights) and swaps a colleague accepted (the depots this
 * person plans). Leave shows the planned shifts approving would cancel.
 */
export async function loadDriverRequests(opts: { leaveOnly?: boolean } = {}): Promise<{ leave: LeaveAsk[]; swaps: SwapAsk[]; canLeave: boolean; canSwap: boolean }> {
  const [plan1, plan2, leave1, leave2] = await Promise.all([
    requireAccess("planning", 1),
    requireAccess("planning", 2),
    requireAccess("leave", 1),
    requireAccess("leave", 2),
  ]);
  const { supabase } = plan1;
  const none = { leave: [], swaps: [], canLeave: false, canSwap: false };
  if (!plan1.allowed && !leave1.allowed) return none;

  const [leaveRes, swapRes] = await Promise.all([
    supabase
      .from("leave_requests")
      .select("id, driver_id, kind, starts_on, ends_on, note, created_at, driver:drivers!leave_requests_driver_id_fkey(full_name)")
      .eq("status", "pending")
      .order("starts_on")
      .limit(100),
    plan1.allowed && !opts.leaveOnly
      ? supabase
          .from("shift_swaps")
          .select(
            "id, shift_id, from_driver, to_driver, shift, note, answered_at, from:drivers!shift_swaps_from_driver_fkey(full_name), to:drivers!shift_swaps_to_driver_fkey(full_name)",
          )
          .eq("status", "accepted")
          .order("answered_at")
          .limit(100)
      : Promise.resolve({ data: [], error: null }),
  ]);
  // Before the migration the tables are not there: show nothing rather than break Planning.
  const leaveRows = leaveRes.error ? [] : ((leaveRes.data ?? []) as unknown as LeaveRow[]);
  const swapRows = swapRes.error ? [] : ((swapRes.data ?? []) as unknown as SwapRow[]);
  if (!leaveRows.length && !swapRows.length) return { ...none, canLeave: plan2.allowed || leave2.allowed, canSwap: plan2.allowed };

  // The planned shifts each leave request would take off the plan.
  const shifts: ShiftRow[] = [];
  const balances = new Map<string, number>();
  if (leaveRows.length) {
    const ids = [...new Set(leaveRows.map((r) => r.driver_id))];
    const from = leaveRows.reduce((a, r) => (r.starts_on < a ? r.starts_on : a), leaveRows[0].starts_on);
    const to = leaveRows.reduce((a, r) => (r.ends_on > a ? r.ends_on : a), leaveRows[0].ends_on);
    const years = [...new Set(leaveRows.map((r) => +r.starts_on.slice(0, 4)))];
    const [ps, bs] = await Promise.all([
      supabase
        .from("plan_shifts")
        .select("id, driver_id, day, route, depot:depots(city, partner:partners(name))")
        .in("driver_id", ids)
        .eq("status", "planned")
        .gte("day", from)
        .lte("day", to)
        .order("day"),
      supabase.from("leave_summary").select("driver_id, year, kind, balance_hours").in("driver_id", ids).in("year", years),
    ]);
    shifts.push(...((ps.data ?? []) as unknown as ShiftRow[]));
    for (const b of (bs.data ?? []) as { driver_id: string; year: number; kind: string; balance_hours: number | string }[]) {
      balances.set(`${b.driver_id}|${b.year}|${b.kind}`, Number(b.balance_hours));
    }
  }

  return {
    canLeave: plan2.allowed || leave2.allowed,
    canSwap: plan2.allowed,
    leave: leaveRows.map((r) => ({
      id: r.id,
      driverId: r.driver_id,
      driver: r.driver?.full_name ?? "—",
      kind: r.kind,
      startsOn: r.starts_on,
      endsOn: r.ends_on,
      note: r.note,
      createdAt: r.created_at,
      balance: balances.get(`${r.driver_id}|${r.starts_on.slice(0, 4)}|${r.kind}`) ?? null,
      shifts: shifts
        .filter((s) => s.driver_id === r.driver_id && s.day >= r.starts_on && s.day <= r.ends_on)
        .map((s) => ({ day: s.day, route: s.route, where: s.depot ? `${s.depot.partner?.name ?? ""} ${s.depot.city}`.trim() : "" })),
    })),
    swaps: swapRows.map((r) => ({
      id: r.id,
      fromId: r.from_driver,
      toId: r.to_driver,
      from: r.from?.full_name ?? "—",
      to: r.to?.full_name ?? "—",
      day: r.shift.day,
      time: r.shift.starts_at && r.shift.ends_at ? `${r.shift.starts_at}–${r.shift.ends_at}` : null,
      route: r.shift.route,
      depot: r.shift.depot,
      note: r.note,
      answeredAt: r.answered_at,
    })),
  };
}

/**
 * Leave and swaps a team leader (voorman) decided in the driver app in the
 * last 14 days, which the office can reopen. Empty before migration
 * 20261209080000 (no decided_by_voorman column).
 */
export async function loadTeamDecisions(opts: { leaveOnly?: boolean } = {}): Promise<{ items: TeamDecision[]; canLeave: boolean; canSwap: boolean }> {
  const [plan1, plan2, leave1, leave2] = await Promise.all([
    requireAccess("planning", 1),
    requireAccess("planning", 2),
    requireAccess("leave", 1),
    requireAccess("leave", 2),
  ]);
  const { supabase } = plan1;
  if (!plan1.allowed && !leave1.allowed) return { items: [], canLeave: false, canSwap: false };
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const [leaveRes, swapRes] = await Promise.all([
    supabase
      .from("leave_requests")
      .select("id, driver_id, kind, starts_on, ends_on, status, decided_at, decided_by, decision_note, driver:drivers!leave_requests_driver_id_fkey(full_name)")
      .not("decided_by_voorman", "is", null)
      .in("status", ["approved", "rejected"])
      .gte("decided_at", since)
      .order("decided_at", { ascending: false })
      .limit(50),
    plan1.allowed && !opts.leaveOnly
      ? supabase
          .from("shift_swaps")
          .select(
            "id, from_driver, to_driver, shift, status, decided_at, decided_by, decision_note, from:drivers!shift_swaps_from_driver_fkey(full_name), to:drivers!shift_swaps_to_driver_fkey(full_name)",
          )
          .not("decided_by_voorman", "is", null)
          .in("status", ["approved", "rejected"])
          .gte("decided_at", since)
          .order("decided_at", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [], error: null }),
  ]);
  type L = { id: string; driver_id: string; kind: string; starts_on: string; ends_on: string; status: "approved" | "rejected"; decided_at: string; decided_by: string | null; decision_note: string | null; driver: { full_name: string } | null };
  type W = {
    id: string;
    from_driver: string;
    to_driver: string;
    shift: { day: string; starts_at: string | null; ends_at: string | null; route: string | null; depot: string | null };
    status: "approved" | "rejected";
    decided_at: string;
    decided_by: string | null;
    decision_note: string | null;
    from: { full_name: string } | null;
    to: { full_name: string } | null;
  };
  const leaveRows = leaveRes.error ? [] : ((leaveRes.data ?? []) as unknown as L[]);
  const swapRows = swapRes.error ? [] : ((swapRes.data ?? []) as unknown as W[]);
  const items: TeamDecision[] = [
    ...leaveRows.map((r) => ({
      type: "leave" as const,
      id: r.id,
      driverId: r.driver_id,
      driver: r.driver?.full_name ?? "—",
      kind: r.kind,
      startsOn: r.starts_on,
      endsOn: r.ends_on,
      approved: r.status === "approved",
      decidedAt: r.decided_at,
      decidedBy: r.decided_by,
      note: r.decision_note,
    })),
    ...swapRows.map((r) => ({
      type: "swap" as const,
      id: r.id,
      fromId: r.from_driver,
      toId: r.to_driver,
      from: r.from?.full_name ?? "—",
      to: r.to?.full_name ?? "—",
      day: r.shift.day,
      time: r.shift.starts_at && r.shift.ends_at ? `${r.shift.starts_at}–${r.shift.ends_at}` : null,
      route: r.shift.route,
      depot: r.shift.depot,
      approved: r.status === "approved",
      decidedAt: r.decided_at,
      decidedBy: r.decided_by,
      note: r.decision_note,
    })),
  ].sort((a, b) => b.decidedAt.localeCompare(a.decidedAt));
  return { items, canLeave: plan2.allowed || leave2.allowed, canSwap: plan2.allowed };
}

async function DriverRequestsLoader({ leaveOnly }: { leaveOnly?: boolean }) {
  const [data, team] = await Promise.all([loadDriverRequests({ leaveOnly }), loadTeamDecisions({ leaveOnly })]);
  return (
    <>
      {(data.leave.length > 0 || data.swaps.length > 0) && <DriverRequests {...data} />}
      {team.items.length > 0 && <TeamDecisions {...team} />}
    </>
  );
}

/** Leave and swap requests on Planning (`leaveOnly`: pending leave, under Leave), loading on their own. */
export function DriverRequestsSlot({ leaveOnly }: { leaveOnly?: boolean }) {
  return (
    <Suspense fallback={null}>
      <DriverRequestsLoader leaveOnly={leaveOnly} />
    </Suspense>
  );
}
