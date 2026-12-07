/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { initials } from "@/lib/dates";
import { askOrder } from "@/lib/documents";
import { F } from "@/lib/fonts";
import { getT } from "@/lib/i18n/server";
import { loadPhotoFiles, requireDriverSignedIn } from "@/lib/supabase/driver";
import { CaptureButton, PhotoSource, UndoSubmission } from "../documents/capture";
import { SignOutButton } from "../me/sign-out";
import { HelpCard } from "../_ui/help-card";
import { D, Ic } from "../_ui/icons";
import { DriverSkeleton } from "../_ui/skeleton";
import { avatar, badge, card, listCard, muted, row, smallKicker } from "../_ui/styles";
import { PrivateEmailForm } from "./email";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).start.pageTitle };
}

/**
 * The first screen when the office asked for things with the login: the
 * private email, a selfie, a passport or ID card, documents. Every other
 * page sends the driver here until nothing is due.
 */
export default function DriverStartPage() {
  return (
    <Suspense fallback={<DriverSkeleton cards={[60, 120, 260]} bare />}>
      <Start />
    </Suspense>
  );
}

type Sent = { id: string; type: string; partner_id: string | null; status: string };

const TWO_SIDED = ["ID card", "Driving licence", "Residence permit"];

/** The document types that answer an ask. */
const answers = (ask: string) => (ask === "Passport or ID card" ? ["Passport", "ID card"] : [ask]);

async function Start() {
  const [{ supabase, me }, tAll] = await Promise.all([requireDriverSignedIn(), getT("driverApp")]);
  if (me.docsDue.length === 0) redirect("/driver");
  const t = tAll.start;
  const docName = (type: string) => tAll.docs.names[type] ?? type;
  const askName = (ask: string) => t.asks[ask] ?? docName(ask);

  const [askedRes, docsRes, files] = await Promise.all([supabase.rpc("driver_docs_asked"), supabase.rpc("driver_documents"), loadPhotoFiles()]);
  const asked = [...new Set([...((askedRes.data ?? []) as string[]), ...me.docsDue])].sort((a, b) => askOrder(a) - askOrder(b));
  const due = asked.filter((a) => me.docsDue.includes(a));
  const done = asked.filter((a) => !me.docsDue.includes(a));
  const pending = (((docsRes.data as { sent?: Sent[] } | null)?.sent ?? []) as Sent[]).filter((s) => s.status === "pending" && s.partner_id === null);
  const [first, ...rest] = due;

  return (
    <PhotoSource files={files}>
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
            <div style={{ width: `${(done.length / asked.length) * 100}%`, height: "100%", borderRadius: 99, background: "var(--green)" }} />
          </div>
          <div style={{ fontSize: 13, fontWeight: 700, marginTop: -6 }}>{t.progress(done.length, asked.length)}</div>
        </section>

        <Step ask={first} driverId={me.id} t={t} tipSides={tAll.docs.tipSides} tipPage={tAll.docs.tipPage} docName={docName} askName={askName} />

        {(rest.length > 0 || done.length > 0) && (
          <section className="glass" style={listCard} aria-label={t.pageTitle}>
            <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
              {rest.map((ask, i) => (
                <li key={ask} style={{ ...row(i === rest.length - 1 && done.length === 0), alignItems: "center" }}>
                  <Tile tone="todo" icon={ask === "Private email" ? D.mail : ask === "Selfie" ? D.me : D.doc} />
                  <span style={{ flex: 1, minWidth: 0, fontWeight: 600 }}>{askName(ask)}</span>
                </li>
              ))}
              {done.map((ask, i) => {
                const sent = pending.find((s) => answers(ask).includes(s.type));
                return (
                  <li key={ask} style={{ ...row(i === done.length - 1), alignItems: "center" }}>
                    <Tile tone="done" icon={D.check} />
                    <span style={{ flex: 1, minWidth: 0, fontWeight: 600 }}>{sent && ask === "Passport or ID card" ? docName(sent.type) : askName(ask)}</span>
                    <span style={{ ...badge, background: "var(--ok-bg)", color: "var(--ok)" }}>{ask === "Private email" ? t.saved : t.sent}</span>
                    {sent && <UndoSubmission id={sent.id} label={tAll.docs.undo} />}
                  </li>
                );
              })}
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
    </PhotoSource>
  );
}

type StartT = Awaited<ReturnType<typeof getT<"driverApp">>>["start"];

/** The card for what is asked next. */
function Step({
  ask,
  driverId,
  t,
  tipSides,
  tipPage,
  docName,
  askName,
}: {
  ask: string;
  driverId: string;
  t: StartT;
  tipSides: string;
  tipPage: string;
  docName: (type: string) => string;
  askName: (ask: string) => string;
}) {
  if (ask === "Private email") {
    return (
      <StepCard icon={D.mail} title={t.emailTitle} body={t.emailBody}>
        <PrivateEmailForm initial="" />
      </StepCard>
    );
  }
  if (ask === "Selfie") {
    return (
      <StepCard icon={D.camera} title={t.selfieTitle} body={t.selfieBody}>
        <CaptureButton driverId={driverId} doc={{ type: "Selfie", partnerId: null }} partners={[]} label={t.takeSelfie} />
      </StepCard>
    );
  }
  if (ask === "Passport or ID card") {
    return (
      <StepCard icon={D.doc} title={t.idTitle} body={t.idBody}>
        <CaptureButton driverId={driverId} doc={{ type: "Passport", partnerId: null }} partners={[]} label={docName("Passport")} />
        <CaptureButton driverId={driverId} doc={{ type: "ID card", partnerId: null }} partners={[]} label={docName("ID card")} />
      </StepCard>
    );
  }
  return (
    <StepCard icon={D.camera} title={askName(ask)} body={TWO_SIDED.includes(ask) ? tipSides : tipPage}>
      <CaptureButton driverId={driverId} doc={{ type: ask, partnerId: null }} partners={[]} label={t.toSend} />
    </StepCard>
  );
}

function StepCard({ icon, title, body, children }: { icon: string; title: string; body: string; children: ReactNode }) {
  return (
    <section className="glass drv-pop" style={card}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 12, flex: "none", display: "grid", placeItems: "center", background: "var(--warn-bg)", color: "var(--warn)" }}>
          <Ic d={icon} size={20} />
        </span>
        <h2 style={{ margin: 0, font: `700 18px ${F.display}` }}>{title}</h2>
      </div>
      <p style={{ ...muted, fontSize: 13, marginTop: -4 }}>{body}</p>
      {children}
    </section>
  );
}

function Tile({ tone, icon }: { tone: "todo" | "done"; icon: string }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: 38,
        height: 38,
        borderRadius: 12,
        flex: "none",
        display: "grid",
        placeItems: "center",
        background: tone === "done" ? "var(--ok-bg)" : "var(--field)",
        color: tone === "done" ? "var(--ok)" : "var(--green)",
      }}
    >
      <Ic d={icon} size={18} />
    </span>
  );
}
