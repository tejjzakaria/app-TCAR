/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/PageSkeleton";
import { loadLeave } from "./data";
import { LeaveView } from "./view";

export const metadata: Metadata = { title: "Leave" };

export default function LeavePage() {
  return (
    <Suspense fallback={<PageSkeleton eyebrow="PEOPLE" heading="Leave" tiles={4} />}>
      <LeaveLoader />
    </Suspense>
  );
}

async function LeaveLoader() {
  return <LeaveView {...await loadLeave()} />;
}
