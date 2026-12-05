/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/PageSkeleton";
import { getT } from "@/lib/i18n/server";
import { loadDeductions } from "./data";
import { DeductionsView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.deductions.heading };
}

export default function DeductionsPage() {
  return (
    <Suspense fallback={<PageSkeleton page="deductions" tiles={4} />}>
      <DeductionsLoader />
    </Suspense>
  );
}

async function DeductionsLoader() {
  return <DeductionsView {...await loadDeductions()} />;
}
