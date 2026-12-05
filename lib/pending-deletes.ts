/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useSyncExternalStore } from "react";
import { deleteTableRows } from "@/app/(app)/rows";
import { toast } from "@/lib/toast";

/**
 * Deletes wait 10 seconds before they reach the database. The rows disappear
 * at once and "Undo" simply cancels, so nothing ever has to be put back. The
 * wait survives moving between pages; closing or reloading the tab sends the
 * waiting deletes straight away.
 */

const WAIT_MS = 10_000;

type Job = { key: number; table: string; ids: string[]; label: string; timer: ReturnType<typeof setTimeout> };

let jobs: Job[] = [];
let hidden: ReadonlyMap<string, ReadonlySet<string>> = new Map();
let nextKey = 1;
const listeners = new Set<() => void>();

function recompute() {
  const m = new Map<string, Set<string>>();
  for (const j of jobs) {
    const s = m.get(j.table) ?? new Set<string>();
    j.ids.forEach((id) => s.add(id));
    m.set(j.table, s);
  }
  hidden = m;
  listeners.forEach((l) => l());
}

async function commit(key: number) {
  const job = jobs.find((j) => j.key === key);
  if (!job) return;
  const res = await deleteTableRows(job.table, job.ids).catch(() => ({ ok: false as const, error: "Could not reach the server." }));
  jobs = jobs.filter((j) => j.key !== key);
  recompute();
  if (!res.ok) toast({ tone: "crit", text: `${job.label} was not deleted: ${res.error}` });
}

/** Hides the rows now and deletes them in 10 seconds unless Undo is pressed. */
export function scheduleDelete(table: string, ids: string[], label: string) {
  const key = nextKey++;
  jobs = [...jobs, { key, table, ids, label, timer: setTimeout(() => void commit(key), WAIT_MS) }];
  recompute();
  toast({
    text: `${label} deleted`,
    ms: WAIT_MS,
    action: {
      label: "Undo",
      run: () => {
        const job = jobs.find((j) => j.key === key);
        if (!job) return;
        clearTimeout(job.timer);
        jobs = jobs.filter((j) => j.key !== key);
        recompute();
      },
    },
  });
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    if (!jobs.length) return;
    const body = JSON.stringify(jobs.map((j) => ({ table: j.table, ids: j.ids })));
    jobs.forEach((j) => clearTimeout(j.timer));
    jobs = [];
    void fetch("/api/rows/delete", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body }).catch(
      () => {},
    );
  });
}

const EMPTY: ReadonlySet<string> = new Set();

/** Ids of a table that are waiting to be deleted (hide them). */
export function useHiddenRows(table: string): ReadonlySet<string> {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => hidden.get(table) ?? EMPTY,
    () => EMPTY,
  );
}
