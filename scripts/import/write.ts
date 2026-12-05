/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { decryptPii } from "../../lib/crypto/pii-core.ts";
import type { Import, Row } from "./context.ts";
import { WRITE_ORDER } from "./finalize.ts";

/**
 * Writes the import to Supabase with the project's secret key, which bypasses
 * the access rules. The key is asked for at the prompt (or read from
 * SUPABASE_SECRET_KEY for this one command) and never stored. Changes made with
 * it are logged in the activity log as "System".
 *
 * Every row has a fixed id, so running the import again updates the same rows
 * instead of adding copies. Depots that already exist are left as they are.
 */

const CHUNK = 500;

/** Drops what a terminal can add around a pasted key: bracketed-paste markers, control characters, spaces, quotes. */
function cleanKey(raw: string): string {
  return raw
    .replace(/\x1b\[20[01]~/g, "")
    .replace(/[\x00-\x20\x7f"'`]/g, "")
    .trim();
}

export async function askSecret(prompt: string): Promise<string> {
  if (process.env.SUPABASE_SECRET_KEY) return cleanKey(process.env.SUPABASE_SECRET_KEY);
  if (!process.stdin.isTTY) throw new Error("Run this in a terminal: it asks for the secret key.");
  process.stdout.write(prompt);
  return new Promise((resolve) => {
    let value = "";
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding("utf8");
    const onData = (ch: string) => {
      for (const c of ch) {
        if (c === "\r" || c === "\n") {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(cleanKey(value));
          return;
        }
        if (c === "\u0003") process.exit(130); // Ctrl+C
        if (c === "\u007f") value = value.slice(0, -1);
        else value += c;
      }
    };
    process.stdin.on("data", onData);
  });
}

export async function confirm(prompt: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  process.stdout.write(prompt);
  return new Promise((resolve) => {
    process.stdin.resume();
    process.stdin.setEncoding("utf8");
    process.stdin.once("data", (d: string) => {
      process.stdin.pause();
      resolve(/^\s*(yes|ja)\s*$/i.test(d));
    });
  });
}

/** Says what kind of key was given, without showing any of the secret part. */
function checkKeyShape(key: string): void {
  if (key.startsWith("sb_secret_")) return;
  if (key.startsWith("sb_publishable_"))
    throw new Error("That is the publishable key. Use the secret key (sb_secret_…) from Project Settings → API Keys.");
  if (/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) return; // legacy service_role JWT
  throw new Error(
    `That does not look like a Supabase secret key (${key.length} characters, starting "${key.slice(0, 3)}…"). Copy the secret key (sb_secret_…) from Project Settings → API Keys and paste it again.`,
  );
}

async function preflight(db: SupabaseClient): Promise<void> {
  // A secret key reads private details without a signed-in user; the publishable key cannot.
  // A plain read, not a HEAD request: HEAD answers carry no error text.
  const probe = await db.from("driver_private").select("driver_id").limit(1);
  if (probe.error) {
    const why =
      probe.status === 401 && /invalid api key/i.test(probe.error.message)
        ? "Supabase says the key is not valid: it may be from another project, revoked, or cut off when pasted"
        : probe.error.code === "42501"
          ? "the key has no access to private details, so it is not the secret key"
          : probe.error.message || `HTTP ${probe.status}`;
    throw new Error(`That key cannot write the database: ${why}. Use the secret key (sb_secret_…) from Project Settings → API Keys.`);
  }
  const partners = await db.from("partners").select("id");
  if (partners.error) throw new Error(partners.error.message);
  const have = new Set((partners.data ?? []).map((p) => p.id as string));
  const missing = ["amazon", "dpd", "fedex", "gls", "transmission"].filter((p) => !have.has(p));
  if (missing.length) throw new Error(`Partners missing in the database: ${missing.join(", ")}. Add them first.`);
}

/** Keeps the stored ciphertext when the value did not change, so a re-run does not log every BSN as changed. */
async function keepUnchangedPii(db: SupabaseClient, rows: Row[]): Promise<void> {
  const ids = rows.map((r) => r.driver_id as string);
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data, error } = await db
      .from("driver_private")
      .select("driver_id, bsn_enc, iban_enc, id_number_enc")
      .in("driver_id", ids.slice(i, i + CHUNK));
    if (error) throw new Error(error.message);
    const existing = new Map((data ?? []).map((d) => [d.driver_id as string, d as Record<string, string | null>]));
    for (const row of rows) {
      const old = existing.get(row.driver_id as string);
      if (!old) continue;
      for (const col of ["bsn_enc", "iban_enc", "id_number_enc"]) {
        const next = row[col] as string | null;
        const prev = old[col];
        if (!next || !prev) continue;
        try {
          if (decryptPii(next) === decryptPii(prev)) row[col] = prev;
        } catch {
          // Stored with another key: overwrite with the new value.
        }
      }
    }
  }
}

export async function writeImport(ctx: Import, url: string): Promise<void> {
  const key = await askSecret("Supabase secret key (sb_secret_…, not shown): ");
  if (!key) throw new Error("No key given.");
  checkKeyShape(key);
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  await preflight(db);

  for (const { table, key: conflict, keepExisting } of WRITE_ORDER) {
    const rows = ctx.rows(table);
    if (rows.length === 0) continue;
    if (table === "driver_private") await keepUnchangedPii(db, rows);
    process.stdout.write(`  ${table.padEnd(24)} ${String(rows.length).padStart(6)} rows `);
    for (let i = 0; i < rows.length; i += CHUNK) {
      const { error } = await db.from(table).upsert(rows.slice(i, i + CHUNK), { onConflict: conflict, ignoreDuplicates: !!keepExisting });
      if (error) {
        process.stdout.write("\n");
        throw new Error(
          `${table}, rows ${i + 1}–${Math.min(i + CHUNK, rows.length)}: ${error.message}${error.details ? ` (${error.details})` : ""}. Rows before this point were written; fix the cause and run the import again: it updates rather than duplicates.`,
        );
      }
      process.stdout.write(".");
    }
    process.stdout.write(" done\n");
  }
}
