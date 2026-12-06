/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

/** Shared by scripts/db: the Supabase CLI version and the known projects. */
export const CLI = "supabase@3.5.0";
export const PRODUCTION = "yvfuiebivlmnlaupfgyj";
export const STAGING = "qspyaliwswkbxjhjpkry";
export const ROOT = resolve(import.meta.dirname, "../..");

export function option(name: string): string | null {
  const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3) : null;
}

/**
 * Runs `supabase db query` against a project over HTTPS (no database password:
 * the CLI uses your `supabase login`). Returns the result rows. Each call is one
 * request, which Postgres runs as one transaction.
 */
export function query(ref: string, args: string[]): Record<string, unknown>[] {
  const run = spawnSync("npx", ["-y", CLI, "db", "query", `--remote=${ref}`, "--output-format", "json", ...args], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.status !== 0) {
    const out = `${run.stdout ?? ""}${run.stderr ?? ""}`.trim();
    let message = out;
    try {
      message = JSON.parse(out.slice(out.indexOf("{"))).error?.message ?? out;
    } catch {
      // Not JSON: show the CLI's own text.
    }
    throw new Error(message || `supabase db query exited with ${run.status}`);
  }
  const out = run.stdout ?? "";
  const start = out.indexOf("{");
  if (start < 0) return [];
  const parsed = JSON.parse(out.slice(start)) as { rows?: Record<string, unknown>[] };
  return parsed.rows ?? [];
}
