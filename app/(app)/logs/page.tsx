/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/PageSkeleton";
import { getT } from "@/lib/i18n/server";
import { loadLogs, parseFilters } from "./data";
import { LogsView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.logs.heading };
}

export default function LogsPage({ searchParams }: PageProps<"/logs">) {
  return (
    <Suspense fallback={<PageSkeleton page="logs" tiles={4} />}>
      <LogsLoader searchParams={searchParams} />
    </Suspense>
  );
}

async function LogsLoader({ searchParams }: Pick<PageProps<"/logs">, "searchParams">) {
  const filters = parseFilters(await searchParams);
  return <LogsView {...await loadLogs(filters)} />;
}
