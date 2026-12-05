/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * Text in both languages, for parts of a page that are prerendered once for
 * everyone (before the language is known). CSS in globals.css shows the half
 * that matches <html lang>, which is set before first paint.
 */
export function Bi({ en, nl }: { en: string; nl: string }) {
  if (en === nl) return en;
  return (
    <>
      <span className="l-en">{en}</span>
      <span className="l-nl">{nl}</span>
    </>
  );
}
