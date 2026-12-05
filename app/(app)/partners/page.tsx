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
import { loadPartners } from "./data";
import { PartnersView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.partners.heading };
}

export default function PartnersPage() {
  return (
    <Suspense fallback={<PageSkeleton page="partners" tiles={4} />}>
      <AreaGate area="partners" page="partners" icon={ICONS.partners}>
        <PartnersLoader />
      </AreaGate>
    </Suspense>
  );
}

async function PartnersLoader() {
  return <PartnersView {...await loadPartners()} />;
}
