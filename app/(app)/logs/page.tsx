/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/PageSkeleton";
import { loadLogs, parseFilters } from "./data";
import { LogsView } from "./view";

export const metadata: Metadata = { title: "Logs" };

export default function LogsPage({ searchParams }: PageProps<"/logs">) {
  return (
    <Suspense fallback={<PageSkeleton eyebrow="INSIGHTS" heading="Logs" tiles={4} />}>
      <LogsLoader searchParams={searchParams} />
    </Suspense>
  );
}

async function LogsLoader({ searchParams }: Pick<PageProps<"/logs">, "searchParams">) {
  const filters = parseFilters(await searchParams);
  return <LogsView {...await loadLogs(filters)} />;
}
