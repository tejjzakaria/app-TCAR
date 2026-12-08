/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata, Viewport } from "next";
import { PhoneBackdrop } from "./_ui/backdrop";
import { ModeSwitch } from "./_ui/mode";
import { ProfileButton } from "./_ui/profile";
import { SYSTEM_THEME_SCRIPT, SystemTheme } from "./_ui/system-theme";
import { TabBar } from "./_ui/tabs";

export const metadata: Metadata = {
  title: { default: "Team Cargo", template: "%s · Team Cargo" },
  description: "The Team Cargo driver app",
  // The Home Screen tags (manifest, icons, full screen) are in the layout
  // below, not here: see HomeScreenTags.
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

/**
 * What a phone reads when the app is added to the Home Screen: the manifest
 * (opens /driver full screen), the icons and the iPhone full-screen tags.
 * Rendered here rather than in `metadata` because Next streams metadata of
 * request-time pages into <body>, and an iPhone reads them only from <head>:
 * without them it adds a plain website that shows Safari's address bar and
 * buttons. React puts these tags in <head> of the first part of the page.
 */
function HomeScreenTags() {
  return (
    <>
      <link rel="manifest" href="/driver/manifest.webmanifest" crossOrigin="use-credentials" />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-title" content="Team Cargo" />
      <meta name="apple-mobile-web-app-status-bar-style" content="default" />
      <link rel="icon" href="/driver/icon-192.png" sizes="192x192" type="image/png" />
      <link rel="apple-touch-icon" href="/driver/apple-touch-icon.png" sizes="180x180" />
    </>
  );
}

/** The driver app: a phone app on its own session, over the floating cubes. */
export default function DriverLayout({ children }: LayoutProps<"/driver">) {
  return (
    <div className="drv">
      <HomeScreenTags />
      <script dangerouslySetInnerHTML={{ __html: SYSTEM_THEME_SCRIPT }} />
      <SystemTheme />
      <PhoneBackdrop soft />
      <ModeSwitch />
      <ProfileButton />
      {children}
      <TabBar />
    </div>
  );
}
