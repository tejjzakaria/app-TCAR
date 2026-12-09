/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/PageSkeleton";
import { getT } from "@/lib/i18n/server";
import { loadSettings } from "./data";
import { SettingsView, type SectionId } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.settings.heading };
}

/** ?tab=notifications, ?tab=company, ?tab=van-check or ?tab=fines opens that section (the profile and bell menus link here). */
const TABS: Record<string, SectionId> = {
  team: "team",
  company: "company",
  "van-check": "vancheck",
  fines: "fines",
  notifications: "notif",
};

export default function SettingsPage({ searchParams }: PageProps<"/settings">) {
  return (
    <Suspense fallback={<PageSkeleton page="settings" tiles={3} />}>
      <SettingsLoader searchParams={searchParams} />
    </Suspense>
  );
}

async function SettingsLoader({ searchParams }: { searchParams: PageProps<"/settings">["searchParams"] }) {
  const [data, params] = await Promise.all([loadSettings(), searchParams]);
  const tab = typeof params.tab === "string" ? TABS[params.tab] : undefined;
  return <SettingsView key={tab ?? "team"} {...data} initialSection={tab} />;
}
