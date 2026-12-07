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
import { loadPlanning } from "./data";
import { DriverRequestsSlot } from "./request-data";
import { SickReportsSlot } from "./sick-data";
import { PlanningView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.planning.heading };
}

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default function PlanningPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<PageSkeleton page="planning" tiles={3} />}>
      <AreaGate area="planning" page="planning" icon={ICONS.planning}>
        <PlanningLoader searchParams={searchParams} />
      </AreaGate>
    </Suspense>
  );
}

/** Reads `?week=YYYY-MM-DD` and `?depot=` inside the Suspense boundary, then loads that roster week. */
async function PlanningLoader({ searchParams }: { searchParams: SearchParams }) {
  const { week, depot } = await searchParams;
  const data = await loadPlanning(typeof week === "string" ? week : null, typeof depot === "string" ? depot : null);
  return <PlanningView key={data.week.monday} {...data} notice={
        <>
          <DriverRequestsSlot />
          <SickReportsSlot />
        </>
      } />;
}
