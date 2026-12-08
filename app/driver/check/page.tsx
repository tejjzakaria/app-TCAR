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
 * photos, clock in, and later clock out.
 */
export default function DriverCheckPage() {
  return (
    <Suspense fallback={<DriverSkeleton cards={[44, 300, 120]} bare />}>
      <Check />
    </Suspense>
  );
}

async function Check() {
  const [{ me }, { shift }, t] = await Promise.all([requireDriver(), loadDriverToday(), getT("driverApp")]);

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
  return <CheckFlow key={shift.id} shift={shift} firstName={me.firstName} />;
}
