/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { initials } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { getFormat, getT } from "@/lib/i18n/server";
import { requireDriver } from "@/lib/supabase/driver";
import { loadDriverPhoto, photoUrl } from "@/lib/supabase/driver-fines";
import { HelpCard } from "../_ui/help-card";
import { PhoneEdit } from "../_ui/phone";
import { DriverAvatar } from "../_ui/profile";
import { LanguageSwitch } from "../_ui/language";
import { DriverSkeleton } from "../_ui/skeleton";
import { badge, card, listCard, muted, row } from "../_ui/styles";
import { NotificationsSwitch } from "./notifications";
import { RemindersSwitch } from "./reminders";
import { SignOutButton } from "./sign-out";
import { D, Ic } from "../_ui/icons";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).me.pageTitle };
}

/** Me: who they are, how to reach the office, language and sign out. */
export default function DriverMePage() {
  return (
    <Suspense fallback={<DriverSkeleton cards={[100, 130, 180]} />}>
      <Me />
    </Suspense>
  );
}

async function Me() {
  const [{ me }, tAll, f, photo] = await Promise.all([requireDriver(), getT("driverApp"), getFormat(), loadDriverPhoto()]);
  const t = tAll.me;
  const works = me.placements.map((p) => (p.depot.toLowerCase().startsWith(p.partner.toLowerCase()) ? p.depot : `${p.partner} ${p.depot}`));
  const faq = t.faq(me.office?.swapHours ?? 48, tAll.weekdays[(me.office?.hoursDay ?? 2) - 1]);
  const details: [string, string][] = [
    ...(me.email ? ([[t.email, me.email]] as [string, string][]) : []),
    ...(me.ibanLast4 ? ([[t.bank, `•••• ${me.ibanLast4}`]] as [string, string][]) : []),
    [t.licence, me.licenceExpires ? t.licenceUntil(me.licences, f.date(me.licenceExpires)) : me.licences],
    ...(works.length ? ([[t.works, works.join(", ")]] as [string, string][]) : []),
  ];

  return (
    <main className="drv-main">
      <section className="glass" style={{ ...card, flexDirection: "row", alignItems: "center" }}>
        <DriverAvatar size={64} initials={initials(me.fullName) || "TC"} photo={photo ? photoUrl(photo) : null} />
        <div style={{ minWidth: 0 }}>
          <h1 style={{ margin: 0, font: `700 20px ${F.display}`, letterSpacing: "-.02em", overflowWrap: "anywhere" }}>{me.fullName}</h1>
          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 3 }}>
            {t.driver}
            {me.startedOn && ` · ${t.since(f.monthYear(me.startedOn))}`}
          </div>
          {works.length > 0 && <div style={{ fontSize: 13, color: "var(--muted)" }}>{works.join(" · ")}</div>}
        </div>
      </section>

      <HelpCard
        id="drv-help"
        phone={me.office?.phone}
        whatsappNumber={me.office?.whatsapp}
        title={t.help}
        body={t.helpBody(me.office?.name ?? "Team Cargo")}
        whatsapp={t.whatsapp}
        call={t.call}
      />

      <Link href="/driver/messages" className="glass press" style={{ ...listCard, ...row(true), padding: 16, alignItems: "center", color: "var(--text)", fontSize: 15, fontWeight: 600 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Ic d={D.chat} size={20} />
          {t.messages}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {me.unreadMessages > 0 && <span style={{ ...badge, background: "var(--ok-bg)", color: "var(--ok)" }}>{me.unreadMessages}</span>}
          <Ic d={D.right} size={18} />
        </span>
      </Link>

      <section className="glass" aria-labelledby="drv-faq" style={listCard}>
        <h2 id="drv-faq" style={{ margin: "10px 12px 4px", fontSize: 15, fontWeight: 700 }}>
          {t.faqTitle}
        </h2>
        {faq.map((q, i) => (
          <details key={q.q} className="drv-faq" open={i === 0} style={{ borderBottom: i === faq.length - 1 ? "none" : "1px solid var(--row-line)" }}>
            <summary className="press">
              <span>{q.q}</span>
              <Ic d={D.down} size={18} />
            </summary>
            <p style={{ ...muted, fontSize: 14, padding: "0 12px 12px" }}>{q.a}</p>
          </details>
        ))}
      </section>

      <section className="glass" aria-labelledby="drv-details" style={listCard}>
        <h2 id="drv-details" style={{ margin: "10px 12px 4px", fontSize: 15, fontWeight: 700 }}>
          {t.details}
        </h2>
        <dl style={{ margin: 0 }}>
          <div style={{ ...row(false), alignItems: "center" }}>
            <dt style={{ color: "var(--muted)" }}>{t.phone}</dt>
            <dd style={{ margin: 0, fontWeight: 600, textAlign: "right" }}>
              <PhoneEdit current={me.phone?.trim() || null} />
            </dd>
          </div>
          {details.map(([k, v], i) => (
            <div key={k} style={row(i === details.length - 1)}>
              <dt style={{ color: "var(--muted)" }}>{k}</dt>
              <dd style={{ margin: 0, fontWeight: 600, textAlign: "right" }}>{v}</dd>
            </div>
          ))}
        </dl>
        <p style={{ ...muted, fontSize: 12, padding: "4px 12px 10px" }}>{t.detailsNote}</p>
      </section>

      <section className="glass" aria-labelledby="drv-settings" style={listCard}>
        <h2 id="drv-settings" className="sr-only-tc">
          {t.settings}
        </h2>
        <div style={{ ...row(false), display: "block" }}>
          <NotificationsSwitch />
        </div>
        <div style={{ ...row(true), display: "block" }}>
          <RemindersSwitch initial={me.shiftReminders} />
        </div>
        <div style={{ ...row(true), alignItems: "center", fontSize: 15, fontWeight: 600 }}>
          <span>{t.language}</span>
          <LanguageSwitch />
        </div>
      </section>

      <SignOutButton />
    </main>
  );
}
