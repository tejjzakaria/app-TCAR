/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * One isometric cargo cube: [x, y, size, opacity, bob seconds, delay seconds, soft].
 * (x, y) is the front corner of the top face; size is half the top face's height,
 * so the cube is size·√3 wide on each side and 2·size tall.
 * Soft cubes are blurred a little, as if further away.
 */
type Cube = [number, number, number, number, number, number, boolean?];

// Positions from the "Team Cargo background · Floating cargo cubes" design (1440 × 900).
const CUBES: Cube[] = [
  [160, 180, 23, 0.46, 6.0, 0],
  [420, 120, 11, 0.31, 7.7, -1.3, true],
  [980, 140, 17, 0.39, 11.1, -3.9],
  [1240, 240, 29, 0.53, 12.8, -5.2],
  [1360, 600, 13, 0.34, 6.0, -0.5],
  [820, 700, 20, 0.42, 9.4, -3.1],
  [520, 560, 15, 0.36, 11.1, -4.4],
  [250, 720, 32, 0.57, 12.8, -5.7],
  [90, 460, 12, 0.33, 6.0, -1.0, true],
  [700, 90, 9, 0.29, 7.7, -2.3, true],
  [1000, 820, 11, 0.31, 9.4, -3.6, true],
  [1300, 840, 22, 0.45, 11.1, -4.9],
  [380, 380, 8, 0.28, 12.8, -0.2, true],
  [880, 420, 10, 0.3, 6.0, -1.5, true],
];

/** The two big cubes that carry a small white cube: [cube, white cube [x, y, size], white delay]. */
const STACKS: [Cube, [number, number, number], number][] = [
  [[640, 260, 35, 0.61, 9.4, -2.6], [640, 180, 6], -3],
  [[1120, 520, 45, 0.73, 7.7, -1.8], [1120, 430, 8], 0],
];

const GREEN = ["#37B34A", "#006838", "#009345"] as const;
const WHITE = ["#FFFFFF", "#D0D2D3", "#929497"] as const;

const r1 = (n: number) => Math.round(n * 10) / 10;

/** The three faces (top, left, right) of a cube whose top face's front corner is at (x, y). */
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

const bob = (seconds: number, delay: number) => ({ animationDuration: `${seconds}s`, animationDelay: `${delay}s` });

/**
 * Floating Team Cargo cubes on the theme's background. Purely decorative.
 * soft: a little blurred and see-through, so the cubes stay in the background
 * behind the app pages.
 */
export function Backdrop({ soft = false }: { soft?: boolean }) {
  return (
    <div aria-hidden="true" style={{ position: "fixed", inset: 0, pointerEvents: "none", overflow: "hidden", background: "var(--bg)" }}>
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          ...(soft && { filter: "blur(3px)", opacity: 0.55 }),
        }}
      >
        <defs>
          <filter id="bd-soft" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="1.5" />
          </filter>
        </defs>
        {CUBES.map(([x, y, s, opacity, seconds, delay, soft]) => (
          <g key={`${x}-${y}`} className="bd-bob" filter={soft ? "url(#bd-soft)" : undefined} style={{ opacity, ...bob(seconds, delay) }}>
            {faces(x, y, s, GREEN)}
          </g>
        ))}
        {STACKS.map(([[x, y, s, opacity, seconds, delay], [wx, wy, ws], whiteDelay]) => (
          // The white cube rides on the big one and floats a little above it on its own.
          <g key={`${x}-${y}`} className="bd-bob" style={bob(seconds, delay)}>
            <g style={{ opacity }}>{faces(x, y, s, GREEN)}</g>
            <g className="bd-hover" style={bob(seconds * 0.6, whiteDelay)}>
              {faces(wx, wy, ws, WHITE)}
            </g>
          </g>
        ))}
      </svg>
    </div>
  );
}
