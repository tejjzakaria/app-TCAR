/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type CSSProperties } from "react";
import { todayIso } from "@/lib/dates";
import { getFormat, getT } from "@/lib/i18n/server";
import { requireDriver } from "@/lib/supabase/driver";
import { nlClock } from "@/lib/van-check";
import { D, Ic } from "../_ui/icons";
import { DriverSkeleton } from "../_ui/skeleton";
import { badge, card, h2, muted } from "../_ui/styles";
import { MarkRead } from "./mark-read";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).messages.pageTitle };
}

/** Messages and announcements the office sent, newest first. */
export default function DriverMessagesPage() {
  return (
    <Suspense fallback={<DriverSkeleton cards={[44, 120, 120]} bare />}>
      <Messages />
    </Suspense>
  );
}

type Message = { id: string; body: string; sent_at: string; read: boolean };

async function Messages() {
  const [{ supabase, me }, tAll, f] = await Promise.all([requireDriver(), getT("driverApp"), getFormat()]);
  const t = tAll.messages;
  const { data, error } = await supabase.rpc("driver_messages");
  if (error) throw new Error(error.message);
  const list = (data as Message[] | null) ?? [];
  const unread = list.filter((m) => !m.read).map((m) => m.id);

  return (
    <main className="drv-main bare">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <Link href="/driver" aria-label={t.back} className="glass press" style={backBtn}>
          <Ic d={D.left} />
        </Link>
        <div style={{ fontSize: 16, fontWeight: 700 }}>{t.pageTitle}</div>
        <span style={{ width: 44 }} />
      </div>

      <h1 style={{ ...h2, fontSize: 22, padding: "0 4px" }}>{t.title}</h1>

      {list.length === 0 ? (
        <section className="glass" style={card}>
          <p style={muted}>{t.none}</p>
        </section>
      ) : (
        <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
          {list.map((m) => (
            <li key={m.id} className="glass" style={{ ...card, gap: 8, padding: 16, border: m.read ? undefined : "1px solid var(--ok-line)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>
                  {me.office?.name ?? "Team Cargo"} · {f.weekdayDay(todayIso(new Date(m.sent_at)))} {nlClock(m.sent_at)}
                </span>
                {!m.read && <span style={{ ...badge, background: "var(--ok-bg)", color: "var(--ok)" }}>{t.isNew}</span>}
              </div>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.body}</p>
            </li>
          ))}
        </ol>
      )}
      {list.length > 0 && <p style={{ ...muted, fontSize: 12, textAlign: "center" }}>{t.kept}</p>}
      <MarkRead ids={unread} />
    </main>
  );
}

const backBtn: CSSProperties = {
  width: 44,
  height: 44,
  borderRadius: 14,
  display: "grid",
  placeItems: "center",
  color: "var(--text)",
  border: "1px solid var(--glass-line)",
  padding: 0,
};
