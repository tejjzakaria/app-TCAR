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
import { loadPlacements } from "./data";
import { PlacementsView } from "./view";

export const metadata: Metadata = { title: "Placements" };

export default function PlacementsPage() {
  return (
    <Suspense fallback={<PageSkeleton eyebrow="WORK" heading="Placements" tiles={4} />}>
      <AreaGate area="placements" eyebrow="WORK" heading="Placements" icon={ICONS.placements}>
        <PlacementsLoader />
      </AreaGate>
    </Suspense>
  );
}

async function PlacementsLoader() {
  return <PlacementsView {...await loadPlacements()} />;
}
