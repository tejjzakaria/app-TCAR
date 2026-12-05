/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Geist_Mono, Inter, Unbounded } from "next/font/google";
import { LocaleProvider } from "@/lib/i18n/client";
import { LOCALE_SCRIPT } from "@/lib/i18n/locale";
import { getLocale } from "@/lib/i18n/server";
import "./globals.css";

const display = Unbounded({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const body = Inter({
  variable: "--font-body",
  subsets: ["latin"],
  axes: ["opsz"],
});

const mono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: {
    default: "Team Cargo",
    template: "%s · Team Cargo",
  },
  description: "Team Cargo management system",
};

// Applies the saved theme before first paint so dark mode never flashes light.
const themeScript = `try{var t=localStorage.getItem("tc-theme");if(t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  // Not awaited: pages read it inside their <Suspense>, so the shell stays prerendered.
  const locale = getLocale();
  return (
    // lang is set before first paint by LOCALE_SCRIPT, from the language cookie.
    <html lang="en" suppressHydrationWarning className={`tc ${display.variable} ${body.variable} ${mono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LOCALE_SCRIPT + themeScript }} />
      </head>
      <body>
        <LocaleProvider locale={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
