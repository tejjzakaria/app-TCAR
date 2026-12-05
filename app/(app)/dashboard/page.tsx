/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/PageSkeleton";
import { getT } from "@/lib/i18n/server";
import { loadDashboard } from "./data";
import { DashboardView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.dashboard.heading };
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton page="dashboard" tiles={4} />}>
      <DashboardLoader />
    </Suspense>
  );
}

async function DashboardLoader() {
  return <DashboardView {...await loadDashboard()} />;
}
