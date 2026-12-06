/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata, Viewport } from "next";
import { PhoneBackdrop } from "./_ui/backdrop";
import { SYSTEM_THEME_SCRIPT, SystemTheme } from "./_ui/system-theme";

export const metadata: Metadata = {
  title: { default: "Team Cargo", template: "%s · Team Cargo" },
  description: "The Team Cargo driver app",
  // Added to the home screen, it opens /driver full screen (see the manifest).
  manifest: "/driver/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Team Cargo", statusBarStyle: "default" },
  // Next writes only the unprefixed mobile-web-app-capable; iPhones have long
  // read the apple- one to open a Home Screen icon full screen. Send both.
  other: { "apple-mobile-web-app-capable": "yes" },
  icons: {
    icon: [{ url: "/driver/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/driver/apple-touch-icon.png", sizes: "180x180" }],
  },
  formatDetection: { telephone: false },
  // Personal pages: keep them out of search engines and other sites' logs.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Content may run under the notch and home bar; the pages pad for them.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#E8EFE6" },
    { media: "(prefers-color-scheme: dark)", color: "#060B08" },
  ],
};

/** The driver app: a phone app on its own session, over the floating cubes. */
export default function DriverLayout({ children }: LayoutProps<"/driver">) {
  return (
    <div className="drv">
      <script dangerouslySetInnerHTML={{ __html: SYSTEM_THEME_SCRIPT }} />
      <SystemTheme />
      <PhoneBackdrop />
      {children}
    </div>
  );
}
