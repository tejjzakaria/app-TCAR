/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/PageSkeleton";
import { getT } from "@/lib/i18n/server";
import { parseMonth } from "@/lib/months";
import { loadBank } from "./data";
import { BankView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.bank.heading };
}

export default function BankPage({ searchParams }: PageProps<"/bank">) {
  return (
    <Suspense fallback={<PageSkeleton page="bank" tiles={4} />}>
      <BankLoader searchParams={searchParams} />
    </Suspense>
  );
}

/** Reads `?month=YYYY-MM` inside the Suspense boundary, then loads that month. */
async function BankLoader({ searchParams }: Pick<PageProps<"/bank">, "searchParams">) {
  const { month } = await searchParams;
  const data = await loadBank(parseMonth(month));
  return <BankView key={data.month ?? "none"} {...data} />;
}
