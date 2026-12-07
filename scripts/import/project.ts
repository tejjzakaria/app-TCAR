/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { cardKey, type CardFixes } from "./sources/betalingen.ts";

/** What the import scripts that work on one Supabase project share. */

export const ROOT = resolve(import.meta.dirname, "../..");
export const DATA = join(ROOT, "private-data");
export const OUT = join(DATA, "import");
export const PRODUCTION = "yvfuiebivlmnlaupfgyj";

export function option(name: string): string | null {
  const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3) : null;
}

/** Loads the env file that belongs to the project, so its own encryption key is used. */
export function loadEnvFor(ref: string): string {
  for (const f of [".env.local", ".env.staging.local", ".env.prod.local"]) {
    const path = join(ROOT, f);
    if (!existsSync(path)) continue;
    const url = /^NEXT_PUBLIC_SUPABASE_URL=(.*)$/m
      .exec(readFileSync(path, "utf8"))?.[1]
      ?.trim()
      .replace(/^["']|["']$/g, "");
    if (url?.includes(ref)) {
      process.loadEnvFile(path);
      return url;
    }
  }
  throw new Error(`No env file has the Supabase URL of project ${ref}.`);
}

/**
 * A read-only query through the Supabase CLI (signed in as the project owner).
 * The CLI prints either the rows as a plain JSON array or, when it runs under an
 * agent, an object with the rows under "rows". Both are read.
 */
export function query<T>(ref: string, sql: string): T[] {
  const out = execFileSync(
    "npx",
    ["-y", "supabase@3.5.0", "db", "query", `--remote=${ref}`, "--read-only", "--output-format", "json", sql],
    {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const starts = [out.indexOf("["), out.indexOf("{")].filter((i) => i >= 0);
  try {
    const parsed: unknown = JSON.parse(out.slice(Math.min(...starts)));
    if (Array.isArray(parsed)) return parsed as T[];
    const rows = (parsed as { rows?: unknown }).rows;
    if (Array.isArray(rows)) return rows as T[];
    throw new Error("no rows in the output");
  } catch (e) {
    throw new Error(`Could not read the CLI output for: ${sql.slice(0, 80)}…\n${out.slice(0, 300)}`, { cause: e });
  }
}

/** private-data/import/zzp-cards.csv (columns card,holder,driver): a card label or last 4 digits → a driver id, or "none". */
export function readCardFixes(): CardFixes {
  const path = join(OUT, "zzp-cards.csv");
  const out: CardFixes = new Map();
  if (!existsSync(path)) return out;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/).slice(1)) {
    const [card, , driver] = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    if (card && driver) out.set(/^\d{4}$/.test(card) ? card : cardKey(card), driver);
  }
  return out;
}

export const csv = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const eur = (v: number) => `€ ${v.toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
