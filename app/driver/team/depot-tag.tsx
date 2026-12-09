/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { Fragment, type ReactNode } from "react";
import { partnerLogoSrc } from "@/components/PartnerLogo";
import { depotName, type TeamDepot } from "@/lib/driver-team";

/**
 * A depot on the Team side: the partner's official logo (the portal's, from
 * /public/partners) and the city. The logo sits on a small white tile, so dark
 * wordmarks (Amazon, DPD) stay readable in dark mode. A partner without a logo
 * keeps its name in text, as before. `size` is the logo's height in px.
 */
export function DepotTag({ depot, size = 14, upper = false }: { depot: TeamDepot; size?: number; upper?: boolean }) {
  const src = partnerLogoSrc(null, depot.partner);
  const name = upper ? depotName(depot).toUpperCase() : depotName(depot);
  if (!src) return <>{name}</>;
  // "Amazon Amsterdam" as a city: the logo already says Amazon.
  const city = depot.city.toLowerCase().startsWith(depot.partner.toLowerCase()) ? depot.city.slice(depot.partner.length).trim() || depot.city : depot.city;
  return (
    <span title={depotName(depot)} style={{ display: "inline-flex", alignItems: "center", gap: Math.round(size * 0.45), maxWidth: "100%", minWidth: 0, verticalAlign: "middle" }}>
      <span
        style={{
          flex: "none",
          display: "inline-grid",
          placeItems: "center",
          padding: `${Math.max(2, Math.round(size * 0.2))}px ${Math.round(size * 0.4)}px`,
          borderRadius: Math.round(size * 0.4),
          background: "#FFFFFF",
          boxShadow: "inset 0 0 0 1px rgba(0,0,0,.08)",
        }}
      >
        {/* Static SVG from /public: next/image adds nothing here. The wordmark reads as the partner's name, so that is its alt text. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={depot.partner} style={{ width: Math.round(size * 3), height: size, objectFit: "contain", display: "block" }} />
      </span>
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{upper ? city.toUpperCase() : city}</span>
    </span>
  );
}

/** Parts of a line joined with " · ", skipping empty ones; a part may be a DepotTag. */
export function DotLine({ parts }: { parts: (ReactNode | null | undefined | false)[] }) {
  const shown = parts.filter((p) => p !== null && p !== undefined && p !== false && p !== "");
  return (
    <>
      {shown.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && " · "}
          {p}
        </Fragment>
      ))}
    </>
  );
}
