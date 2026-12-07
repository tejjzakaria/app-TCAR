/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense, type CSSProperties } from "react";
import { daysBetween, todayIso } from "@/lib/dates";
import { docOrder } from "@/lib/documents";
import { getFormat, getT } from "@/lib/i18n/server";
import type { Formatters } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import { loadPhotoFiles, requireDriver } from "@/lib/supabase/driver";
import { loadDriverDocuments, type DriverDoc, type DriverSent } from "@/lib/supabase/driver-screens";
import { D, Ic } from "../_ui/icons";
import { DriverSkeleton } from "../_ui/skeleton";
import { badge, card, h2, listCard, muted, pageTitle, row, smallKicker } from "../_ui/styles";
import { CaptureButton, PhotoSource, UndoSubmission } from "./capture";

type T = Messages<"driverApp">["docs"];
type Tone = "ok" | "warn" | "crit" | "info";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).docs.pageTitle };
}

/** Documents: what is on file, what needs a new photo, and what is waiting for review. */
export default function DriverDocumentsPage() {
  return (
    <Suspense fallback={<DriverSkeleton cards={[56, 200, 320]} />}>
      <Documents />
    </Suspense>
  );
}

const TONE: Record<Tone, CSSProperties> = {
  ok: { background: "var(--ok-bg)", color: "var(--ok)" },
  warn: { background: "var(--warn-bg)", color: "var(--warn)" },
  crit: { background: "var(--crit-bg)", color: "var(--crit)" },
  info: { background: "var(--info-bg)", color: "var(--info)" },
};
const SIGN: Record<Tone, string> = { ok: "✓", warn: "!", crit: "!", info: "◷" };

const same = (a: { type: string; partnerId: string | null }, b: { type: string; partnerId: string | null }) =>
  a.type === b.type && a.partnerId === b.partnerId;

/** How one document shows: the line under its name and the chip on the right. */
function look(d: DriverDoc, pending: DriverSent | undefined, today: string, t: T, f: Formatters): { sub: string; tone: Tone; chip: string } {
  if (pending) {
    const day = todayIso(new Date(pending.submittedAt));
    return { sub: t.inReview(day === today ? t.today : f.dayMonth(day)), tone: "info", chip: t.st.review };
  }
  if (!d.uploaded) return { sub: t.notOnFile, tone: "crit", chip: t.st.missing };
  if (d.expiresOn) {
    const left = daysBetween(today, d.expiresOn);
    if (left < 0) return { sub: t.expiredOn(f.date(d.expiresOn)), tone: "crit", chip: t.st.expired };
    if (left <= 30) return { sub: t.expires(f.date(d.expiresOn)), tone: left <= 14 ? "crit" : "warn", chip: t.st.days(left) };
    if (d.requested) return { sub: t.validUntil(f.date(d.expiresOn)), tone: "warn", chip: t.st.requested };
    return { sub: t.validUntil(f.date(d.expiresOn)), tone: "ok", chip: t.st.valid };
  }
  if (d.requested) return { sub: t.onFileNoDate, tone: "warn", chip: t.st.requested };
  if (d.type === "BSN registration") return { sub: t.registered, tone: "ok", chip: t.st.done };
  if (d.type === "Selfie") return { sub: t.onFileNoDate, tone: "ok", chip: t.st.done };
  return { sub: d.issuedOn ? t.issued(f.date(d.issuedOn)) : t.onFileNoDate, tone: "ok", chip: t.st.valid };
}

/** Most urgent first: expired, then expiring soonest, then asked for, then missing. */
function urgency(d: DriverDoc, today: string): number {
  if (d.expiresOn && d.uploaded) {
    const left = daysBetween(today, d.expiresOn);
    if (left <= 30) return left;
  }
  if (d.requested) return 100;
  return 200;
}

async function Documents() {
  const [{ me }, data, tAll, f, files] = await Promise.all([requireDriver(), loadDriverDocuments(), getT("driverApp"), getFormat(), loadPhotoFiles()]);
  const t = tAll.docs;
  const { today, partners } = data;
  const name = (x: { type: string; partner: string | null }) => (x.type === "Partner badge" && x.partner ? t.badge(x.partner) : (t.names[x.type] ?? x.type));
  const docs = [...data.docs].sort((a, b) => docOrder(a.type) - docOrder(b.type) || (a.partner ?? "").localeCompare(b.partner ?? ""));
  const pending = data.sent.filter((s) => s.status === "pending");
  // A rejection still matters until something new was sent for that document.
  const rejected = data.sent.filter((s) => s.status === "rejected" && !pending.some((p) => same(p, s)));
  const urgent = docs
    .filter((d) => d.needs && !rejected.some((r) => same(r, d)))
    .sort((a, b) => urgency(a, today) - urgency(b, today))[0];
  const onFile = docs.filter((d) => d.uploaded).length;

  return (
    <PhotoSource files={files}>
      <main className="drv-main">
        <header>
          <div style={smallKicker}>{t.onFile(onFile)}</div>
          <h1 style={pageTitle}>{t.pageTitle}</h1>
        </header>

        {rejected.map((r) => (
          <section key={r.id} className="glass" style={{ ...card, border: "1px solid var(--crit-line)" }}>
            <Alert tone="crit" title={t.rejectedTitle(name(r))} body={t.rejectedBody(r.reviewNote)} />
            <CaptureButton driverId={me.id} doc={{ type: r.type, partnerId: r.partnerId }} partners={partners} label={t.tryAgain} />
          </section>
        ))}

        {urgent && <UrgentCard d={urgent} name={name(urgent)} today={today} t={t} f={f} driverId={me.id} partners={partners} />}

        {pending.map((p) => (
          <section key={p.id} className="glass drv-pop" style={{ ...card, flexDirection: "row", alignItems: "center", gap: 12 }}>
            <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 12, flex: "none", display: "grid", placeItems: "center", ...TONE.info }}>
              <Ic d={D.check} size={20} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 style={{ ...h2, fontSize: 15 }}>{t.sentTitle(name(p))}</h2>
              <p style={{ ...muted, fontSize: 13, marginTop: 2 }}>{t.sentBody(me.office?.reviewDays ?? 1)}</p>
            </div>
            <UndoSubmission id={p.id} label={t.undo} />
          </section>
        ))}

        <section className="glass" aria-label={t.pageTitle} style={listCard}>
          {docs.length === 0 ? (
            <p style={{ ...muted, fontSize: 14, padding: 12 }}>{t.none}</p>
          ) : (
            <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
              {docs.map((d, i) => {
                const wait = pending.find((p) => same(p, d));
                const l = look(d, wait, today, t, f);
                const canSend = d.needs && d !== urgent && !rejected.some((r) => same(r, d));
                return (
                  <li key={d.id} style={{ ...row(i === docs.length - 1), alignItems: "center" }}>
                    <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, flex: "none", display: "grid", placeItems: "center", background: "var(--field)", color: "var(--green)" }}>
                      <Ic d={D.doc} size={18} />
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{name(d)}</div>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>{l.sub}</div>
                    </div>
                    <span style={{ ...badge, ...TONE[l.tone] }}>
                      <span aria-hidden="true">{SIGN[l.tone]}</span>
                      {l.chip}
                    </span>
                    {canSend && (
                      <CaptureButton driverId={me.id} doc={{ type: d.type, partnerId: d.partnerId }} partners={partners} label={t.photographIt} look="icon" />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <CaptureButton driverId={me.id} partners={partners} label={t.another} look="link" />

        <p style={{ ...muted, fontSize: 12, textAlign: "center", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
          <Ic d={D.lock} size={14} />
          {t.private}
        </p>
      </main>
    </PhotoSource>
  );
}

function Alert({ tone, title, body }: { tone: Tone; title: string; body: string }) {
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
      <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 12, flex: "none", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 18, ...TONE[tone] }}>
        !
      </span>
      <div style={{ minWidth: 0 }}>
        <h2 style={{ ...h2, fontSize: 16 }}>{title}</h2>
        <p style={{ ...muted, fontSize: 13, marginTop: 4 }}>{body}</p>
      </div>
    </div>
  );
}

function UrgentCard({
  d,
  name,
  today,
  t,
  f,
  driverId,
  partners,
}: {
  d: DriverDoc;
  name: string;
  today: string;
  t: T;
  f: Formatters;
  driverId: string;
  partners: { id: string; name: string }[];
}) {
  let title: string;
  let body: string;
  const left = d.uploaded && d.expiresOn ? daysBetween(today, d.expiresOn) : null;
  if (left !== null && left < 0) {
    title = t.expiredTitle(name);
    body = t.expiredBody;
  } else if (left !== null && left <= 30) {
    title = t.expiresIn(name, left);
    body = t.beforeBody(`${+d.expiresOn!.slice(8, 10)} ${f.monthName(+d.expiresOn!.slice(5, 7) - 1)}`);
  } else if (d.requested) {
    title = t.requestedTitle(name);
    body = t.requestedBody;
  } else {
    title = t.missingTitle(name);
    body = t.missingBody;
  }
  const two = ["ID card", "Driving licence", "Residence permit"].includes(d.type);
  const tone: Tone = left !== null && left > 14 ? "warn" : "crit";
  return (
    <section className="glass" style={{ ...card, border: `1px solid var(--${tone}-line)` }}>
      <Alert tone={tone} title={title} body={body} />
      <CaptureButton driverId={driverId} doc={{ type: d.type, partnerId: d.partnerId }} partners={partners} label={d.uploaded ? t.photographNew : t.photographIt} />
      <p style={{ ...muted, fontSize: 12, textAlign: "center" }}>{two ? t.tipSides : t.tipPage}</p>
    </section>
  );
}
