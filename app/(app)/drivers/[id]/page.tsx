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
import { loadDriverProfile } from "./data";
import { DriverAppSlot } from "./driver-app-data";
import { PayslipsSlot } from "./payslips-data";
import { ProfileView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.driver.heading };
}

export default function DriverProfilePage({ params }: PageProps<"/drivers/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton page="driver" tiles={4} />}>
      <AreaGate area="drivers" page="driver" icon={ICONS.drivers}>
        <ProfileLoader params={params} />
      </AreaGate>
    </Suspense>
  );
}

async function ProfileLoader({ params }: Pick<PageProps<"/drivers/[id]">, "params">) {
  const { id } = await params;
  const data = await loadDriverProfile(id);
  return (
    <ProfileView
      {...data}
      extra={
        <>
          <DriverAppSlot driverId={id} driverName={data.profile.name} />
          <PayslipsSlot driverId={id} />
        </>
      }
    />
  );
}
