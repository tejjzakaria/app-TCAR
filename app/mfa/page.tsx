/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { TwoStep } from "./form";

export const metadata: Metadata = { title: "Two-step sign-in" };

export default function MfaPage() {
  return <TwoStep />;
}
