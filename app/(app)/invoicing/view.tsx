"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { Topbar } from "@/components/Topbar";
import { useT } from "@/lib/i18n/client";
import { DriverCheck } from "./_check/DriverCheck";
import type { DriverCheckData } from "./_check/types";
import { StatementsTab, type StatementsData } from "./statements";

/**
 * Invoicing is the partner statements: upload one, set who drove each route,
 * and open a driver to check their work and pay.
 */
export function InvoicingView({ statements, check }: { statements: StatementsData; check: DriverCheckData | null }) {
  const pages = useT("pages");
  return (
    <>
      <Topbar eyebrow={pages.app.invoicing.eyebrow} heading={pages.app.invoicing.heading} />
      {check ? <DriverCheck key={`${check.statement.id}|${check.driver.id}`} data={check} /> : <StatementsTab {...statements} />}
    </>
  );
}
