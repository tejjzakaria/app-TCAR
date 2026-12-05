/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/PageSkeleton";
import { loadDashboard } from "./data";
import { DashboardView } from "./view";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton eyebrow="TODAY" heading="Dashboard" tiles={4} />}>
      <DashboardLoader />
    </Suspense>
  );
}

async function DashboardLoader() {
  return <DashboardView {...await loadDashboard()} />;
}
