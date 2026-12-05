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
import { loadPartners } from "./data";
import { PartnersView } from "./view";

export const metadata: Metadata = { title: "Partners" };

export default function PartnersPage() {
  return (
    <Suspense fallback={<PageSkeleton eyebrow="WORK" heading="Partners" tiles={4} />}>
      <AreaGate area="partners" eyebrow="WORK" heading="Partners" icon={ICONS.partners}>
        <PartnersLoader />
      </AreaGate>
    </Suspense>
  );
}

async function PartnersLoader() {
  return <PartnersView {...await loadPartners()} />;
}
