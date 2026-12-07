/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { getT } from "@/lib/i18n/server";
import { e164 } from "@/lib/phone";
import { loadOfficePhone } from "@/lib/supabase/driver";
import { PhoneBackdrop } from "../_ui/backdrop";
import { DriverSkeleton } from "../_ui/skeleton";
import { SignInForm } from "./form";

// Just the app's name: drivers add the app to the Home Screen from this page,
// and iOS suggests the page title as the icon's name.
export async function generateMetadata(): Promise<Metadata> {
  return { title: { absolute: "Team Cargo" } };
}

/** Phone number, then the 6-digit code from the text message. */
export default function DriverSignInPage() {
  // The form's texts follow the language cookie: read at request time.
  return (
    <>
      {/* Sharp cubes over the layout's soft ones: nothing to read here yet. */}
      <PhoneBackdrop />
      <Suspense fallback={<DriverSkeleton cards={[40, 160, 150]} bare />}>
        <SignInForm
          help={
            <Suspense fallback={null}>
              <OfficeHelp />
            </Suspense>
          }
        />
      </Suspense>
    </>
  );
}

/** "Trouble signing in? Call the office", when the company phone number is on file. */
async function OfficeHelp() {
  const [phone, t] = await Promise.all([loadOfficePhone(), getT("driverApp")]);
  const number = e164(phone);
  if (!number) return null;
  return (
    <p style={{ margin: 0, textAlign: "center", fontSize: 14, color: "var(--muted)" }}>
      {t.signIn.trouble} <a href={`tel:${number}`}>{t.signIn.callOffice}</a>
    </p>
  );
}
