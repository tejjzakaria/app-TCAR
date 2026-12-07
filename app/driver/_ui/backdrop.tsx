/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * One cube: [x, y, size, opacity, bob seconds, delay seconds, blurred].
 * (x, y) is the front corner of the top face on a 390 × 844 phone.
 * From the design's "cubesm" backdrop.
 */
type Cube = [number, number, number, number, number, number, boolean?];

const CUBES: Cube[] = [
  [70, 120, 15, 0.47, 6.0, 0],
  [330, 96, 23, 0.61, 7.6, -1.3],
  [205, 250, 8, 0.34, 9.2, -2.6, true],
  [355, 330, 11, 0.4, 10.8, -3.9],
  [40, 420, 20, 0.55, 12.4, -5.2],
  [300, 560, 31, 0.75, 6.0, -0.5],
  [120, 660, 13, 0.43, 7.6, -1.8],
  [365, 740, 14, 0.45, 9.2, -3.1],
  [62, 808, 23, 0.61, 10.8, -4.4],
  [235, 790, 8, 0.34, 12.4, -5.7, true],
  [185, 470, 6.5, 0.32, 6.0, -1.0, true],
];

const GREEN = ["#37B34A", "#006838", "#009345"] as const;
const WHITE = ["#FFFFFF", "#D0D2D3", "#929497"] as const;
const r1 = (n: number) => Math.round(n * 10) / 10;

function faces(x: number, y: number, s: number, fill: readonly [string, string, string]) {
  const w = r1(s * Math.sqrt(3));
  return (
    <>
      <path d={`M${x} ${y}L${r1(x - w)} ${y - s}L${x} ${y - 2 * s}L${r1(x + w)} ${y - s}Z`} fill={fill[0]} />
      <path d={`M${x} ${y}L${r1(x - w)} ${y - s}V${y + s}L${x} ${y + 2 * s}Z`} fill={fill[1]} />
      <path d={`M${x} ${y}L${r1(x + w)} ${y - s}V${y + s}L${x} ${y + 2 * s}Z`} fill={fill[2]} />
    </>
  );
}

/**
 * Floating Team Cargo cubes behind the driver app. Purely decorative.
 * soft: blurred and faded, like the portal's backdrop behind its pages, so the
 * cubes stay in the background. The layout draws the soft one; the sign-in
 * page draws a sharp one over it.
 */
export function PhoneBackdrop({ soft = false }: { soft?: boolean }) {
  return (
    <div aria-hidden="true" style={{ position: "fixed", inset: 0, pointerEvents: "none", overflow: "hidden", background: "var(--bg)" }}>
      <svg
        viewBox="0 0 390 844"
        preserveAspectRatio="xMidYMid slice"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", ...(soft && { filter: "blur(3px)", opacity: 0.55 }) }}
      >
        {CUBES.map(([x, y, s, opacity, seconds, delay, soft]) => (
          <g
            key={`${x}-${y}`}
            className="bd-bob"
            style={{ opacity, animationDuration: `${seconds}s`, animationDelay: `${delay}s`, filter: soft ? "blur(1.2px)" : undefined }}
          >
            {faces(x, y, s, GREEN)}
          </g>
        ))}
        {/* The small white cube riding on the big one. */}
        <g className="bd-bob" style={{ animationDuration: "8s" }}>
          {faces(300, 488, 5, WHITE)}
        </g>
      </svg>
    </div>
  );
}
