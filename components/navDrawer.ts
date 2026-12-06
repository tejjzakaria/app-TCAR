/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useSyncExternalStore } from "react";

// On phones the sidebar is a drawer: the top bar's menu button opens it and the
// sidebar closes it. Both live in different trees, so they share this store.

let open = false;
const listeners = new Set<() => void>();

export function setNavOpen(next: boolean) {
  if (open === next) return;
  open = next;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Whether the phone menu is open. Always false on the server. */
export function useNavOpen() {
  return useSyncExternalStore(
    subscribe,
    () => open,
    () => false,
  );
}
