/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { addDays, todayIso } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";
import { Sidebar } from "./Sidebar";

/** Sidebar with the signed-in user and live badge counts. Render inside <Suspense>. */
export async function SidebarLoader() {
  const { supabase, user } = await requireUser();
  const soon = addDays(todayIso(), 30);

  const [drivers, apps, docs] = await Promise.all([
    supabase.from("drivers").select("id", { count: "exact", head: true }),
    supabase.from("applications").select("id", { count: "exact", head: true }).eq("state", "new"),
    supabase.from("driver_documents").select("id", { count: "exact", head: true }).or(`uploaded.eq.false,expires_on.lte.${soon}`),
  ]);

  return (
    <Sidebar
      user={{ name: user.name, initials: user.initials, fullAccess: user.fullAccess, access: user.access }}
      counts={{ "/drivers": drivers.count ?? 0, "/applications": apps.count ?? 0, "/documents": docs.count ?? 0 }}
    />
  );
}
