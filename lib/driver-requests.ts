/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * Leave requests and shift swaps as the driver app shows them, with the
 * parsers of what driver_leave() and driver_swaps() return. Shared by the
 * server loaders and the client screens.
 */

export const LEAVE_KINDS = ["Holiday", "ATV", "Unpaid"] as const;
export type LeaveKind = (typeof LEAVE_KINDS)[number];
export type LeaveStatus = "pending" | "approved" | "rejected" | "withdrawn";

export type DriverLeaveRequest = {
  id: string;
  kind: LeaveKind;
  startsOn: string;
  endsOn: string;
  note: string | null;
  status: LeaveStatus;
  decisionNote: string | null;
  /** How many planned shifts approving it cancelled. */
  released: number;
};

export type DriverLeave = {
  requests: DriverLeaveRequest[];
  /** This year's hours left, from payroll. */
  balances: { kind: "Holiday" | "ATV"; hours: number }[];
};

export type RawLeaveRequest = {
  id: string;
  kind: LeaveKind;
  starts_on: string;
  ends_on: string;
  note: string | null;
  status: LeaveStatus;
  decision_note: string | null;
  released: number;
};

export const parseLeaveRequest = (r: RawLeaveRequest): DriverLeaveRequest => ({
  id: r.id,
  kind: r.kind,
  startsOn: r.starts_on,
  endsOn: r.ends_on,
  note: r.note,
  status: r.status,
  decisionNote: r.decision_note,
  released: Number(r.released ?? 0),
});

export function parseLeave(raw: { requests: RawLeaveRequest[] | null; balances: { kind: "Holiday" | "ATV"; hours: number | string }[] | null } | null): DriverLeave {
  return {
    requests: (raw?.requests ?? []).map(parseLeaveRequest),
    balances: (raw?.balances ?? []).map((b) => ({ kind: b.kind, hours: Number(b.hours) })),
  };
}

export type SwapStatus = "asked" | "accepted" | "declined" | "withdrawn" | "approved" | "rejected" | "expired";

export type DriverSwap = {
  id: string;
  status: SwapStatus;
  /** True when this driver asked; false when a colleague asks them. */
  mine: boolean;
  shift: { id: string; day: string; startsAt: string | null; endsAt: string | null; route: string | null; depot: string | null };
  fromName: string;
  toName: string;
  note: string | null;
  decisionNote: string | null;
};

export type RawSwap = {
  id: string;
  status: SwapStatus;
  mine: boolean;
  shift: { id: string; day: string; starts_at: string | null; ends_at: string | null; route: string | null; depot: string | null };
  from_name: string;
  to_name: string;
  note: string | null;
  decision_note: string | null;
};

export const parseSwap = (r: RawSwap): DriverSwap => ({
  id: r.id,
  status: r.status,
  mine: r.mine,
  shift: {
    id: r.shift.id,
    day: r.shift.day,
    startsAt: r.shift.starts_at,
    endsAt: r.shift.ends_at,
    route: r.shift.route,
    depot: r.shift.depot,
  },
  fromName: r.from_name,
  toName: r.to_name,
  note: r.note,
  decisionNote: r.decision_note,
});

/** Swaps that still need someone: asked or accepted. */
export const swapOpen = (s: DriverSwap) => s.status === "asked" || s.status === "accepted";

/** Requests a colleague sent this driver that wait for their answer. */
export const swapsToAnswer = (swaps: DriverSwap[]) => swaps.filter((s) => !s.mine && s.status === "asked");

/** Number of days from `from` to `to`, both included. */
export function dayCount(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1;
}
