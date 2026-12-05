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
import { loadPlacements } from "./data";
import { PlacementsView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.placements.heading };
}

export default function PlacementsPage() {
  return (
    <Suspense fallback={<PageSkeleton page="placements" tiles={4} />}>
      <AreaGate area="placements" page="placements" icon={ICONS.placements}>
        <PlacementsLoader />
      </AreaGate>
    </Suspense>
  );
}

async function PlacementsLoader() {
  return <PlacementsView {...await loadPlacements()} />;
}
