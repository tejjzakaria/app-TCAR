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
import { loadFleet } from "./data";
import { FleetView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.fleet.heading };
}

export default function FleetPage() {
  return (
    <Suspense fallback={<PageSkeleton page="fleet" tiles={4} />}>
      <AreaGate area="fleet" page="fleet" icon={ICONS.fleet}>
        <FleetLoader />
      </AreaGate>
    </Suspense>
  );
}

async function FleetLoader() {
  return <FleetView {...await loadFleet()} />;
}
