/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { getT } from "@/lib/i18n/server";
import { loadTeam, requireVoorman } from "@/lib/supabase/driver-team";
import { DriverSkeleton } from "../../_ui/skeleton";
import { pageTitle, smallKicker } from "../../_ui/styles";
import { PeopleList } from "./people-list";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("team")).people.pageTitle };
}

/** The drivers of a team leader's depots: photo, phone, licences and today's plan. */
export default function TeamPeoplePage() {
  return (
    <Suspense fallback={<DriverSkeleton cards={[56, 52, 300]} />}>
      <People />
    </Suspense>
  );
}

async function People() {
  const [{ role }, team, t] = await Promise.all([requireVoorman(), loadTeam(), getT("team")]);
  return (
    <main className="drv-main">
      <header>
        <div style={smallKicker}>{t.people.count(team.drivers.length).toUpperCase()}</div>
        <h1 style={pageTitle}>{t.people.pageTitle}</h1>
      </header>
      <PeopleList drivers={team.drivers} depots={role.depots} />
    </main>
  );
}
