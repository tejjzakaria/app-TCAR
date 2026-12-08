/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { Suspense } from "react";
import { initials } from "@/lib/dates";
import { getDriver } from "@/lib/supabase/driver";
import { loadDriverPhoto, photoUrl } from "@/lib/supabase/driver-fines";
import { ProfileLink } from "./profile-link";
import { avatar } from "./styles";

/**
 * The profile button at the top right of the tab pages: the driver's accepted
 * selfie, or their initials. It opens Me. In the layout, like the tab bar.
 */
export function ProfileButton() {
  return (
    <Suspense fallback={null}>
      <Profile />
    </Suspense>
  );
}

async function Profile() {
  const d = await getDriver();
  if (d.state !== "ok" || d.me.docsDue.length > 0) return null;
  const photo = await loadDriverPhoto();
  return <ProfileLink initials={initials(d.me.fullName) || "TC"} photo={photo ? photoUrl(photo) : null} />;
}

/** The driver's picture: their accepted selfie, or their initials on green. */
export function DriverAvatar({ size, initials: text, photo }: { size: number; initials: string; photo: string | null }) {
  return (
    <span aria-hidden="true" style={{ ...avatar(size), overflow: "hidden" }}>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- a private photo from the driver's own route, not a static asset
        <img src={photo} alt="" width={size} height={size} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      ) : (
        text
      )}
    </span>
  );
}
