/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { ReactNode } from "react";

/** The file of a driver's accepted selfie (their profile photo), from their documents. */
export function selfieFile(docs: { doc_type: string; uploaded: boolean; file_path?: string | null }[] | null | undefined): string | null {
  const d = (docs ?? []).find((x) => x.doc_type === "Selfie" && x.uploaded && x.file_path);
  return d?.file_path ?? null;
}

/**
 * Inside an avatar: the driver's profile photo when they have one, else what
 * is given (their initials). The avatar around it should clip (overflow: hidden).
 */
export function DriverPhoto({ driverId, file, children }: { driverId: string; file: string | null; children: ReactNode }) {
  if (!file) return <>{children}</>;
  const v = encodeURIComponent(file.slice(file.lastIndexOf("/") + 1));
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a private photo from the portal's own route, not a static asset
    <img
      src={`/drivers/${driverId}/photo?v=${v}`}
      alt=""
      loading="lazy"
      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
    />
  );
}
