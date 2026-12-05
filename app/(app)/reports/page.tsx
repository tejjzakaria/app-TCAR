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
import { loadReports } from "./data";
import { ReportsView } from "./view";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <Suspense fallback={<PageSkeleton eyebrow="INSIGHTS" heading="Reports" tiles={4} />}>
      <AreaGate area="reports" eyebrow="INSIGHTS" heading="Reports" icon={ICONS.reports}>
        <ReportsLoader />
      </AreaGate>
    </Suspense>
  );
}

async function ReportsLoader() {
  return <ReportsView {...await loadReports()} />;
}
