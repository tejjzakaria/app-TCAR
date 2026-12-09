/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { F } from "@/lib/fonts";

/** Partners with an official logo in /public/partners, by partner id. */
const LOGOS: Record<string, string> = {
  amazon: "/partners/amazon.svg",
  dpd: "/partners/dpd.svg",
  fedex: "/partners/fedex.svg",
  gls: "/partners/gls.svg",
  transmission: "/partners/transmission.svg",
};

/**
 * The official logo of a partner, or undefined when there is none. Looks up
 * the id first, then the name (partner ids are their lowercased names), for
 * places that only know the partner's name, like the driver app's Team side.
 */
export function partnerLogoSrc(id: string | null | undefined, name: string): string | undefined {
  return (id ? LOGOS[id] : undefined) ?? LOGOS[name.trim().toLowerCase()];
}

type Props = {
  /** Partner id, e.g. "dpd". Null when the partner is not known. */
  id: string | null | undefined;
  name: string;
  /** Tile size in px. */
  size?: number;
};

/**
 * A partner's official logo on a transparent background. Unknown partners get
 * their initials on a brand tile instead.
 */
export function PartnerLogo({ id, name, size = 40 }: Props) {
  const src = partnerLogoSrc(id, name);
  const radius = Math.round(size * 0.32);
  if (!src) {
    return (
      <span
        aria-hidden="true"
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          flex: "none",
          display: "grid",
          placeItems: "center",
          background: "var(--brand)",
          color: "#FFFFFF",
          font: `700 ${Math.round(size * 0.32)}px ${F.display}`,
        }}
      >
        {initials(name)}
      </span>
    );
  }
  return (
    <span
      style={{
        // Wordmarks are wide: a wider box keeps them legible at small sizes.
        width: Math.round(size * 1.75),
        height: size,
        flex: "none",
        display: "grid",
        placeItems: "center",
        padding: `${Math.round(size * 0.12)}px 0`,
      }}
    >
      {/* Static SVG from /public: next/image adds nothing here. The wordmark reads as the partner's name, so that is its alt text. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={name} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
    </span>
  );
}

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
