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
import { loadFleet } from "./data";
import { FleetView } from "./view";

export const metadata: Metadata = { title: "Fleet" };

export default function FleetPage() {
  return (
    <Suspense fallback={<PageSkeleton eyebrow="WORK" heading="Fleet" tiles={4} />}>
      <AreaGate area="fleet" eyebrow="WORK" heading="Fleet" icon={ICONS.fleet}>
        <FleetLoader />
      </AreaGate>
    </Suspense>
  );
}

async function FleetLoader() {
  return <FleetView {...await loadFleet()} />;
}
