/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * The portal's languages. The choice lives in one cookie (no URL prefix): set
 * from the browser's language on the first visit (English browsers get
 * English, everyone else Dutch) and changed with the switch in the profile
 * menu or on the sign-in page.
 */

export const LOCALES = ["en", "nl"] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_COOKIE = "tc-lang";
/** A year: the choice is a preference, not a session. */
export const LOCALE_MAX_AGE = 60 * 60 * 24 * 365;
/** Fired on window when the language changes in this tab. */
export const LOCALE_EVENT = "tc-lang-change";

export const isLocale = (v: unknown): v is Locale => v === "en" || v === "nl";

/**
 * The language for a browser that has not chosen one: the first of its
 * languages that we offer, else Dutch. "de-DE,en;q=0.8" → "en".
 */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale {
  if (!header) return "nl";
  const tags = header
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return { tag: tag.toLowerCase(), q: q ? Number(q.slice(2)) || 0 : 1 };
    })
    .filter((t) => t.tag && t.q > 0)
    .sort((a, b) => b.q - a.q);
  for (const { tag } of tags) {
    const base = tag.split("-")[0];
    if (isLocale(base)) return base;
  }
  return "nl";
}

/**
 * Runs before first paint (inline in the root layout): puts the chosen
 * language on <html lang>, which shows the right half of text that is
 * prerendered in both languages (see Bi) and tells client code the language.
 * Same fallback as localeFromAcceptLanguage, from navigator.languages.
 */
export const LOCALE_SCRIPT = `try{var m=document.cookie.match(/(?:^|; )${LOCALE_COOKIE}=(en|nl)(?:;|$)/),l=m&&m[1];if(!l){var a=navigator.languages||[navigator.language];for(var i=0;i<a.length&&!l;i++){var b=String(a[i]).toLowerCase().split("-")[0];if(b==="en"||b==="nl")l=b}}document.documentElement.lang=l||"nl"}catch(e){}`;
