"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { createDriverClient } from "@/lib/supabase/driver";

/** Marks the driver's own messages as read. Messages of other drivers are left alone by the database. */
export async function markMessagesRead(ids: string[]): Promise<void> {
  const clean = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 200);
  if (!clean.length) return;
  const supabase = await createDriverClient();
  await supabase.rpc("driver_message_read", { ids: clean });
}
