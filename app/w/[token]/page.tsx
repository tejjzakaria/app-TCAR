/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { getFormat, getT } from "@/lib/i18n/server";
import { isoWeek, weekRangeLabel } from "@/app/(app)/planning/week";
import { loadLink } from "./data";
import { LinkView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: (await getT("availability")).pageTitle,
    // A personal link: keep it out of search engines and other sites' logs.
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

/** The driver's weekly page: no sign-in, the secret in the URL is the key. */
export default function LinkPage({ params }: PageProps<"/w/[token]">) {
  return (
    <Suspense fallback={null}>
      <LinkLoader params={params} />
    </Suspense>
  );
}

async function LinkLoader({ params }: Pick<PageProps<"/w/[token]">, "params">) {
  const { token } = await params;
  const [data, f, t] = await Promise.all([loadLink(token), getFormat(), getT("availability")]);
  const week = data ? t.week(isoWeek(data.weekStart), weekRangeLabel(data.weekStart, f)) : "";
  return <LinkView token={token} data={data} weekLabel={week} />;
}
