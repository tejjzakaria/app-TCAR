/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/PageSkeleton";
import { getT } from "@/lib/i18n/server";
import { parseMonth } from "@/lib/months";
import { loadPartnerWork } from "./data";
import { PartnerWorkView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.partnerWork.heading };
}

export default function PartnerWorkPage({ searchParams }: PageProps<"/partner-work">) {
  return (
    <Suspense fallback={<PageSkeleton page="partnerWork" tiles={4} />}>
      <PartnerWorkLoader searchParams={searchParams} />
    </Suspense>
  );
}

/** Reads `?month=YYYY-MM` inside the Suspense boundary, then loads that month. */
async function PartnerWorkLoader({ searchParams }: Pick<PageProps<"/partner-work">, "searchParams">) {
  const { month } = await searchParams;
  const data = await loadPartnerWork(parseMonth(month));
  return <PartnerWorkView key={data.month ?? "none"} {...data} />;
}
