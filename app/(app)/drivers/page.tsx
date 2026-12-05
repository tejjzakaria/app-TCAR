/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { AreaGate } from "@/components/AreaGate";
import { ICONS } from "@/components/Icon";
import { PageSkeleton } from "@/components/PageSkeleton";
import { getT } from "@/lib/i18n/server";
import { loadDrivers } from "./data";
import { DriversView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.drivers.heading };
}

export default function DriversPage() {
  return (
    <Suspense fallback={<PageSkeleton page="drivers" tiles={5} />}>
      <AreaGate area="drivers" page="drivers" icon={ICONS.drivers}>
        <DriversLoader />
      </AreaGate>
    </Suspense>
  );
}

async function DriversLoader() {
  return <DriversView {...await loadDrivers()} />;
}
