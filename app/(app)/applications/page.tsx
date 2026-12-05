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
import { loadApplications } from "./data";
import { ApplicationsView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.applications.heading };
}

export default function ApplicationsPage() {
  return (
    <Suspense fallback={<PageSkeleton page="applications" tiles={4} />}>
      <AreaGate area="applications" page="applications" icon={ICONS.applications}>
        <ApplicationsLoader />
      </AreaGate>
    </Suspense>
  );
}

async function ApplicationsLoader() {
  return <ApplicationsView {...await loadApplications()} />;
}
