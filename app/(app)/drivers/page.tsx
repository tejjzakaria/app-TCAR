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
import { loadDrivers } from "./data";
import { DriversView } from "./view";

export const metadata: Metadata = { title: "Drivers" };

export default function DriversPage() {
  return (
    <Suspense fallback={<PageSkeleton eyebrow="PEOPLE" heading="Drivers" tiles={5} />}>
      <AreaGate area="drivers" eyebrow="PEOPLE" heading="Drivers" icon={ICONS.drivers}>
        <DriversLoader />
      </AreaGate>
    </Suspense>
  );
}

async function DriversLoader() {
  return <DriversView {...await loadDrivers()} />;
}
