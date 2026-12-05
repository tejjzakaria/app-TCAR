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
import { loadHours } from "./data";
import { HoursView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.hours.heading };
}

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default function HoursPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<PageSkeleton page="hours" tiles={4} />}>
      <AreaGate area="hours" page="hours" icon={ICONS.hours}>
        <HoursLoader searchParams={searchParams} />
      </AreaGate>
    </Suspense>
  );
}

/** Reads `?week=YYYY-MM-DD` inside the Suspense boundary, then loads that timesheet week. */
async function HoursLoader({ searchParams }: { searchParams: SearchParams }) {
  const { week } = await searchParams;
  const data = await loadHours(typeof week === "string" ? week : null);
  return <HoursView key={data.week?.monday ?? "none"} {...data} />;
}
