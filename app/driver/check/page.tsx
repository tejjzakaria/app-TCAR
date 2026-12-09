/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getT } from "@/lib/i18n/server";
import { loadDriverToday, requireDriver } from "@/lib/supabase/driver";
import { DriverSkeleton } from "../_ui/skeleton";
import { card, muted } from "../_ui/styles";
import { CheckFlow } from "./flow";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).check.pageTitle };
}

/**
 * The van check and the clock: scan the QR sticker in the van, take six
 * photos, clock in, and later clock out. `?shift=<id>` picks one of today's
 * shifts (a driver may have several); without it, the one the app suggests.
 */
export default function DriverCheckPage({ searchParams }: PageProps<"/driver/check">) {
  return (
    <Suspense fallback={<DriverSkeleton cards={[44, 300, 120]} bare />}>
      <Check searchParams={searchParams} />
    </Suspense>
  );
}

async function Check({ searchParams }: Pick<PageProps<"/driver/check">, "searchParams">) {
  const [{ me }, today, sp, t] = await Promise.all([requireDriver(), loadDriverToday(), searchParams, getT("driverApp")]);
  const asked = typeof sp.shift === "string" ? sp.shift : null;
  const shift = asked ? (today.shifts.find((s) => s.id === asked) ?? null) : today.shift;

  if (!shift) {
    return (
      <main className="drv-main bare">
        <section className="glass" style={card}>
          <p style={muted}>{t.check.noShift}</p>
          <Link href="/driver" className="drv-btn2 press">
            {t.check.backToToday}
          </Link>
        </section>
      </main>
    );
  }
  // After clocking out: the next of today's shifts not done yet, to start from here.
  const next = today.shifts.find((s) => s.id !== shift.id && !s.clock?.out) ?? null;
  return <CheckFlow key={shift.id} shift={shift} firstName={me.firstName} next={next && { id: next.id, label: next.route ?? next.district, startsAt: next.startsAt }} />;
}
