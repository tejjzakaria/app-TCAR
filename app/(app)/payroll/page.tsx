/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/PageSkeleton";
import { getT } from "@/lib/i18n/server";
import { loadPayroll } from "./data";
import { PayrollView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.payroll.heading };
}

export default function PayrollPage() {
  return (
    <Suspense fallback={<PageSkeleton page="payroll" tiles={4} />}>
      <PayrollLoader />
    </Suspense>
  );
}

async function PayrollLoader() {
  return <PayrollView {...await loadPayroll()} />;
}
