/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/PageSkeleton";
import { getT } from "@/lib/i18n/server";
import { DriverRequestsSlot } from "../planning/request-data";
import { SickHistorySlot } from "../planning/sick-data";
import { loadLeave } from "./data";
import { LeaveView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.leave.heading };
}

export default function LeavePage() {
  return (
    <Suspense fallback={<PageSkeleton page="leave" tiles={4} />}>
      <LeaveLoader />
    </Suspense>
  );
}

async function LeaveLoader() {
  return <LeaveView {...await loadLeave()} extra={
        <>
          <DriverRequestsSlot leaveOnly />
          <SickHistorySlot days={60} />
        </>
      } />;
}
