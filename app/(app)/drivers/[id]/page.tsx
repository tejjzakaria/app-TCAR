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
import { loadDriverProfile } from "./data";
import { ProfileView } from "./view";

export const metadata: Metadata = { title: "Driver profile" };

export default function DriverProfilePage({ params }: PageProps<"/drivers/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton eyebrow="PEOPLE" heading="Driver profile" tiles={4} />}>
      <AreaGate area="drivers" eyebrow="PEOPLE" heading="Driver profile" icon={ICONS.drivers}>
        <ProfileLoader params={params} />
      </AreaGate>
    </Suspense>
  );
}

async function ProfileLoader({ params }: Pick<PageProps<"/drivers/[id]">, "params">) {
  const { id } = await params;
  return <ProfileView {...await loadDriverProfile(id)} />;
}
