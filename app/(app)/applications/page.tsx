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
import { loadApplications } from "./data";
import { ApplicationsView } from "./view";

export const metadata: Metadata = { title: "Applications" };

export default function ApplicationsPage() {
  return (
    <Suspense fallback={<PageSkeleton eyebrow="PEOPLE" heading="Applications" tiles={4} />}>
      <AreaGate area="applications" eyebrow="PEOPLE" heading="Applications" icon={ICONS.applications}>
        <ApplicationsLoader />
      </AreaGate>
    </Suspense>
  );
}

async function ApplicationsLoader() {
  return <ApplicationsView {...await loadApplications()} />;
}
