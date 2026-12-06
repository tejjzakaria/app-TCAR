"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useState } from "react";
import { hms } from "@/lib/van-check";

/** Time since `since` as HH:MM:SS, ticking every second (blank until the page has loaded). */
export function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span style={{ fontVariantNumeric: "tabular-nums" }} suppressHydrationWarning>
      {now === null ? "--:--:--" : hms((now - new Date(since).getTime()) / 1000)}
    </span>
  );
}
