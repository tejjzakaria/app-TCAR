/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// Date helpers for data loaders. Dates from the database are ISO strings
// ("2026-12-10"); all maths is done on UTC midnights so results don't depend on
// the server's time zone. "Today" is the calendar day in Amsterdam.

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MS_DAY = 86_400_000;

/** Today's date in Amsterdam as "YYYY-MM-DD". Call only in request-time code (after cookies()). */
export function todayIso(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

const toUtc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Whole days from `a` to `b` (positive when b is later). */
export const daysBetween = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / MS_DAY);
export const addDays = (iso: string, n: number) => fromUtc(toUtc(iso) + n * MS_DAY);
/** Monday of the week containing `iso`. */
export const mondayOf = (iso: string) => addDays(iso, -((new Date(toUtc(iso)).getUTCDay() + 6) % 7));

/** "10 Dec 2026" */
export const fmtDate = (iso: string) => `${+iso.slice(8, 10)} ${MON[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
/** "10 Dec" */
export const fmtDayMonth = (iso: string) => `${+iso.slice(8, 10)} ${MON[+iso.slice(5, 7) - 1]}`;
/** "Mar 2024" */
export const fmtMonthYear = (iso: string) => `${MON[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
/** "Thu" */
export const weekday = (iso: string) => DAY[new Date(toUtc(iso)).getUTCDay()];
/** "Sat 5 Dec" */
export const fmtWeekdayDay = (iso: string) => `${weekday(iso)} ${fmtDayMonth(iso)}`;

/** "2 hours ago", "Yesterday", "3 days ago", "2 weeks ago" for a timestamp. */
export function timeAgo(ts: string, now = new Date()): string {
  const mins = Math.max(0, Math.round((now.getTime() - new Date(ts).getTime()) / 60_000));
  if (mins < 1) return "Now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 14) return `${days} days ago`;
  const weeks = Math.floor(days / 7);
  return `${weeks} weeks ago`;
}

/** Initials from the capitalised words of a name ("Daan de Vries" → "DV"). */
export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((w) => w && w[0] === w[0].toUpperCase())
    .map((w) => w[0])
    .slice(0, 2)
    .join("");
}

/** "€214,880" (no decimals) or "€1.55" with decimals; stable on server and client. */
export function eur(v: number, decimals = 0) {
  const [int, frac] = Math.abs(v).toFixed(decimals).split(".");
  return (v < 0 ? "−€" : "€") + int.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac ? "." + frac : "");
}
