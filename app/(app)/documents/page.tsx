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
import { loadDocuments } from "./data";
import { DocumentsView } from "./view";

export const metadata: Metadata = { title: "Documents" };

export default function DocumentsPage() {
  return (
    <Suspense fallback={<PageSkeleton eyebrow="ADMIN" heading="Documents" tiles={4} />}>
      <AreaGate area="documents" eyebrow="ADMIN" heading="Documents" icon={ICONS.documents}>
        <DocumentsLoader />
      </AreaGate>
    </Suspense>
  );
}

async function DocumentsLoader() {
  return <DocumentsView {...await loadDocuments()} />;
}
