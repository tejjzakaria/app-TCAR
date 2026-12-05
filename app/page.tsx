/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { SignIn } from "@/components/SignIn";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage({ searchParams }: PageProps<"/">) {
  // The form is in the static shell; the URL notice (if any) streams in.
  return (
    <Suspense fallback={<SignIn />}>
      <SignInWithNotice searchParams={searchParams} />
    </Suspense>
  );
}

async function SignInWithNotice({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const sp = await searchParams;
  const notice = sp.setup ? "setup" : sp.error === "link" ? "linkErr" : sp.error === "session" ? "ended" : null;
  return <SignIn initialNotice={notice} />;
}
