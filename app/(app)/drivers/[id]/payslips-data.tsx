/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { Suspense } from "react";
import { may } from "@/lib/access";
import { requireUser } from "@/lib/supabase/server";
import { Payslips } from "./Payslips";

/** The driver's payslips, for people with Payroll access. They show in the driver app under Hours. */
async function PayslipsLoader({ driverId }: { driverId: string }) {
  const { supabase, user } = await requireUser();
  if (!may(user, "payroll", 1)) return null;
  const { data, error } = await supabase
    .from("payslips")
    .select("id, month, net_amount, paid_on")
    .eq("driver_id", driverId)
    .order("month", { ascending: false })
    .limit(24);
  if (error) return null;
  return (
    <Payslips
      driverId={driverId}
      canAdd={may(user, "payroll", 2)}
      canDelete={may(user, "payroll", 3)}
      list={((data ?? []) as { id: string; month: string; net_amount: number | string | null; paid_on: string | null }[]).map((p) => ({
        id: p.id,
        month: p.month.slice(0, 7),
        net: p.net_amount === null ? null : Number(p.net_amount),
        paidOn: p.paid_on,
      }))}
    />
  );
}

export function PayslipsSlot({ driverId }: { driverId: string }) {
  return (
    <Suspense fallback={null}>
      <PayslipsLoader driverId={driverId} />
    </Suspense>
  );
}
