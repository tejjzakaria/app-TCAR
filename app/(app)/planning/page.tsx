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
import { loadPlanning } from "./data";
import { PlanningView } from "./view";

export const metadata: Metadata = { title: "Planning" };

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default function PlanningPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<PageSkeleton eyebrow="WORK" heading="Planning" tiles={3} />}>
      <AreaGate area="planning" eyebrow="WORK" heading="Planning" icon={ICONS.planning}>
        <PlanningLoader searchParams={searchParams} />
      </AreaGate>
    </Suspense>
  );
}

/** Reads `?week=YYYY-MM-DD` inside the Suspense boundary, then loads that roster week. */
async function PlanningLoader({ searchParams }: { searchParams: SearchParams }) {
  const { week } = await searchParams;
  const data = await loadPlanning(typeof week === "string" ? week : null);
  return <PlanningView key={data.week?.monday ?? "none"} {...data} />;
}
