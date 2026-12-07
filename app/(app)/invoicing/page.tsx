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
import { loadDriverCheck } from "./_check/data";
import { loadStatements } from "./data";
import { InvoicingView } from "./view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).app.invoicing.heading };
}

export default function InvoicingPage({ searchParams }: PageProps<"/invoicing">) {
  return (
    <Suspense fallback={<PageSkeleton page="invoicing" tiles={3} />}>
      <AreaGate area="invoicing" page="invoicing" icon={ICONS.invoicing}>
        <InvoicingLoader searchParams={searchParams} />
      </AreaGate>
    </Suspense>
  );
}

async function InvoicingLoader({ searchParams }: Pick<PageProps<"/invoicing">, "searchParams">) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
  const statementId = one(sp.statement);
  const driverId = one(sp.driver);
  const [statements, check] = await Promise.all([
    loadStatements(statementId),
    statementId && driverId ? loadDriverCheck(statementId, driverId) : null,
  ]);
  return <InvoicingView statements={statements} check={check} />;
}
