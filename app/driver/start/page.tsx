/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { initials } from "@/lib/dates";
import { docOrder } from "@/lib/documents";
import { F } from "@/lib/fonts";
import { getT } from "@/lib/i18n/server";
import { requireDriverSignedIn } from "@/lib/supabase/driver";
import { CaptureButton, UndoSubmission } from "../documents/capture";
import { SignOutButton } from "../me/sign-out";
import { HelpCard } from "../_ui/help-card";
import { D, Ic } from "../_ui/icons";
import { DriverSkeleton } from "../_ui/skeleton";
import { avatar, badge, card, listCard, muted, row, smallKicker } from "../_ui/styles";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).start.pageTitle };
}

/**
 * The first screen when the office asked for documents with the login: a
 * photo of each, then the app opens. Every other page sends the driver here
 * until nothing is due.
 */
export default function DriverStartPage() {
  return (
    <Suspense fallback={<DriverSkeleton cards={[60, 120, 260]} bare />}>
      <Start />
    </Suspense>
  );
}

type Sent = { id: string; type: string; partner_id: string | null; status: string; submitted_at: string };

async function Start() {
  const [{ supabase, me }, tAll] = await Promise.all([requireDriverSignedIn(), getT("driverApp")]);
  if (me.docsDue.length === 0) redirect("/driver");
  const t = tAll.start;
  const name = (type: string) => tAll.docs.names[type] ?? type;

  // What they sent so far that is waiting for review: shown as done, with Undo.
  const { data } = await supabase.rpc("driver_documents");
  const sent = (((data as { sent?: Sent[] } | null)?.sent ?? []) as Sent[]).filter(
    (s) => s.status === "pending" && s.partner_id === null && !me.docsDue.includes(s.type),
  );
  const due = [...me.docsDue].sort((a, b) => docOrder(a) - docOrder(b));
  const total = due.length + sent.length;
  const [first, ...rest] = due;
  const two = (type: string) => ["ID card", "Driving licence", "Residence permit"].includes(type);

  return (
    <main className="drv-main bare">
      <header style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span aria-hidden="true" style={avatar(46)}>
          {initials(me.fullName) || "TC"}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={smallKicker}>{t.kicker}</div>
          <h1 style={{ margin: "3px 0 0", font: `700 21px ${F.display}`, letterSpacing: "-.02em" }}>{t.title(me.firstName)}</h1>
        </div>
      </header>

      <section className="glass" style={card}>
        <p style={muted}>{t.body}</p>
        <div aria-hidden="true" style={{ height: 8, borderRadius: 99, background: "var(--field)", overflow: "hidden" }}>
          <div style={{ width: `${(sent.length / total) * 100}%`, height: "100%", borderRadius: 99, background: "var(--green)" }} />
        </div>
        <div style={{ fontSize: 13, fontWeight: 700, marginTop: -6 }}>{t.progress(sent.length, total)}</div>
      </section>

      <section className="glass" style={card}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 12, flex: "none", display: "grid", placeItems: "center", background: "var(--warn-bg)", color: "var(--warn)" }}>
            <Ic d={D.camera} size={20} />
          </span>
          <h2 style={{ margin: 0, font: `700 18px ${F.display}` }}>{name(first)}</h2>
        </div>
        <CaptureButton driverId={me.id} doc={{ type: first, partnerId: null }} partners={[]} label={t.toSend} />
        <p style={{ ...muted, fontSize: 12, textAlign: "center" }}>{two(first) ? tAll.docs.tipSides : tAll.docs.tipPage}</p>
      </section>

      {(rest.length > 0 || sent.length > 0) && (
        <section className="glass" style={listCard} aria-label={t.pageTitle}>
          <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {rest.map((type, i) => (
              <li key={type} style={{ ...row(i === rest.length - 1 && sent.length === 0), alignItems: "center" }}>
                <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, flex: "none", display: "grid", placeItems: "center", background: "var(--field)", color: "var(--green)" }}>
                  <Ic d={D.doc} size={18} />
                </span>
                <span style={{ flex: 1, minWidth: 0, fontWeight: 600 }}>{name(type)}</span>
                <CaptureButton driverId={me.id} doc={{ type, partnerId: null }} partners={[]} label={`${t.toSend}: ${name(type)}`} look="icon" />
              </li>
            ))}
            {sent.map((s, i) => (
              <li key={s.id} style={{ ...row(i === sent.length - 1), alignItems: "center" }}>
                <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, flex: "none", display: "grid", placeItems: "center", background: "var(--ok-bg)", color: "var(--ok)" }}>
                  <Ic d={D.check} size={18} />
                </span>
                <span style={{ flex: 1, minWidth: 0, fontWeight: 600 }}>{name(s.type)}</span>
                <span style={{ ...badge, background: "var(--ok-bg)", color: "var(--ok)" }}>{t.sent}</span>
                <UndoSubmission id={s.id} label={tAll.docs.undo} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <HelpCard
        phone={me.office?.phone}
        whatsappNumber={me.office?.whatsapp}
        title={t.help}
        body={t.helpBody(me.office?.name ?? "Team Cargo")}
        whatsapp={tAll.today.whatsapp}
        call={tAll.today.call}
      />

      <SignOutButton />

      <p style={{ ...muted, fontSize: 12, textAlign: "center", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
        <Ic d={D.lock} size={14} />
        {tAll.docs.private}
      </p>
    </main>
  );
}
