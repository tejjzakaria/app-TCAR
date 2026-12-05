/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/PageSkeleton";
import { loadDeductions } from "./data";
import { DeductionsView } from "./view";

export const metadata: Metadata = { title: "Deductions" };

export default function DeductionsPage() {
  return (
    <Suspense fallback={<PageSkeleton eyebrow="ADMIN" heading="Deductions" tiles={4} />}>
      <DeductionsLoader />
    </Suspense>
  );
}

async function DeductionsLoader() {
  return <DeductionsView {...await loadDeductions()} />;
}
