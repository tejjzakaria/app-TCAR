"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useShellT } from "@/lib/i18n/client";
import { avatar } from "./styles";
import { TAB_PAGES } from "./tab-links";

/** The round profile link at the top right, on the tab pages (not on Me itself, which shows the photo large). */
export function ProfileLink({ initials, photo }: { initials: string; photo: string | null }) {
  const { t } = useShellT("driverApp");
  const path = usePathname();
  if (!TAB_PAGES.test(path) || path.startsWith("/driver/me")) return null;
  return (
    <div className="drv-profile" key={path}>
      <Link
        href="/driver/me"
        aria-label={t.tabs.profile}
        className="press"
        style={{
          ...avatar(44),
          borderRadius: 99,
          overflow: "hidden",
          boxShadow: "0 8px 18px -10px rgba(6,40,20,.6)",
        }}
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- a private photo from the driver's own route, not a static asset
          <img src={photo} alt="" width={44} height={44} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          initials
        )}
      </Link>
    </div>
  );
}
