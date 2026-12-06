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
import { loadDocuments } from "./data";
import { SubmissionsSlot } from "./submissions-data";
import { DocumentsView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.documents.heading };
}

export default function DocumentsPage() {
  return (
    <Suspense fallback={<PageSkeleton page="documents" tiles={4} />}>
      <AreaGate area="documents" page="documents" icon={ICONS.documents}>
        <DocumentsLoader />
      </AreaGate>
    </Suspense>
  );
}

async function DocumentsLoader() {
  return <DocumentsView {...await loadDocuments()} notice={<SubmissionsSlot />} />;
}
