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
import { loadSubmissions, parseFilters } from "./data";
import { DocumentsView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.documents.heading };
}

export default function DocumentsPage({ searchParams }: PageProps<"/documents">) {
  return (
    <Suspense fallback={<PageSkeleton page="documents" tiles={0} />}>
      <AreaGate area="documents" page="documents" icon={ICONS.documents}>
        <DocumentsLoader searchParams={searchParams} />
      </AreaGate>
    </Suspense>
  );
}

async function DocumentsLoader({ searchParams }: Pick<PageProps<"/documents">, "searchParams">) {
  return <DocumentsView {...await loadSubmissions(parseFilters(await searchParams))} />;
}
