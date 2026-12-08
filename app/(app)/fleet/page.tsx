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

export default function FleetPage({ searchParams }: PageProps<"/fleet">) {
  return (
    <Suspense fallback={<PageSkeleton page="fleet" tiles={4} />}>
      <AreaGate area="fleet" page="fleet" icon={ICONS.fleet}>
        <FleetLoader searchParams={searchParams} />
      </AreaGate>
    </Suspense>
  );
}

/** ?tab=checks&focus=action opens the van checks that need follow-up (the bell links there); ?tab=incidents the incidents. */
async function FleetLoader({ searchParams }: { searchParams: PageProps<"/fleet">["searchParams"] }) {
  const [data, params] = await Promise.all([loadFleet(), searchParams]);
  const checks = params.tab === "checks";
  const incidents = params.tab === "incidents";
  const focus = checks && params.focus === "action" ? "action" : undefined;
  return (
    <FleetView
      key={checks ? `checks-${focus ?? "all"}` : incidents ? "incidents" : "fleet"}
      {...data}
      initialTab={checks ? "checks" : incidents ? "incidents" : undefined}
      initialFocus={focus}
    />
  );
}
