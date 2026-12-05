/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { SignIn } from "@/components/SignIn";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("pages")).signIn };
}

export default function SignInPage({ searchParams }: PageProps<"/">) {
  // Rendered per request, in the visitor's language (the cookie), with the URL notice if any.
  return (
    <Suspense fallback={null}>
      <SignInWithNotice searchParams={searchParams} />
    </Suspense>
  );
}

async function SignInWithNotice({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const sp = await searchParams;
  const notice = sp.setup ? "setup" : sp.error === "link" ? "linkErr" : sp.error === "session" ? "ended" : null;
  return <SignIn initialNotice={notice} />;
}
