"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect } from "react";
import { markMessagesRead } from "./actions";

/** Marks the messages on screen as read once the list is shown. The "New" badges stay until the next visit. */
export function MarkRead({ ids }: { ids: string[] }) {
  const key = ids.join(",");
  useEffect(() => {
    if (key) void markMessagesRead(key.split(","));
  }, [key]);
  return null;
}
