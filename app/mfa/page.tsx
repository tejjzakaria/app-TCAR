/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { getT } from "@/lib/i18n/server";
import { TwoStep } from "./form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).mfa };
}

export default function MfaPage() {
  // Rendered per request, in the visitor's language (the cookie).
  return (
    <Suspense fallback={null}>
      <TwoStep />
    </Suspense>
  );
}
