/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { initials } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { getFormat, getT } from "@/lib/i18n/server";
import { e164, prettyPhone } from "@/lib/phone";
import { requireDriver } from "@/lib/supabase/driver";
import { HelpCard } from "../_ui/help-card";
import { LanguageSwitch } from "../_ui/language";
import { DriverSkeleton } from "../_ui/skeleton";
import { avatar, card, listCard, muted, row } from "../_ui/styles";
import { TabBar } from "../_ui/tabs";
import { SignOutButton } from "./sign-out";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("driverApp")).me.pageTitle };
}

/** Me: who they are, how to reach the office, language and sign out. */
export default function DriverMePage() {
  return (
    <>
      <Suspense fallback={<DriverSkeleton cards={[100, 130, 180]} />}>
        <Me />
      </Suspense>
      <TabBar />
    </>
  );
}

async function Me() {
  const [{ me }, tAll, f] = await Promise.all([requireDriver(), getT("driverApp"), getFormat()]);
  const t = tAll.me;
  const works = me.placements.map((p) => (p.depot.toLowerCase().startsWith(p.partner.toLowerCase()) ? p.depot : `${p.partner} ${p.depot}`));
  const phone = e164(me.phone);
  const details: [string, string][] = [
    [t.phone, phone ? prettyPhone(phone) : (me.phone ?? "–")],
    [t.licence, me.licences],
    ...(works.length ? ([[t.works, works.join(", ")]] as [string, string][]) : []),
  ];

  return (
    <main className="drv-main">
      <section className="glass" style={{ ...card, flexDirection: "row", alignItems: "center" }}>
        <span aria-hidden="true" style={avatar(64)}>
          {initials(me.fullName) || "TC"}
        </span>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ margin: 0, font: `700 20px ${F.display}`, letterSpacing: "-.02em", overflowWrap: "anywhere" }}>{me.fullName}</h1>
          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 3 }}>
            {t.driver}
            {me.startedOn && ` · ${t.since(f.monthYear(me.startedOn))}`}
          </div>
          {works.length > 0 && <div style={{ fontSize: 13, color: "var(--muted)" }}>{works.join(" · ")}</div>}
        </div>
      </section>

      <HelpCard phone={me.office?.phone} title={t.help} body={t.helpBody} whatsapp={t.whatsapp} call={t.call} />

      <section className="glass" aria-labelledby="drv-details" style={listCard}>
        <h2 id="drv-details" style={{ margin: "10px 12px 4px", fontSize: 15, fontWeight: 700 }}>
          {t.details}
        </h2>
        <dl style={{ margin: 0 }}>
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
        <div style={{ ...row(true), alignItems: "center", fontSize: 15, fontWeight: 600 }}>
          <span>{t.language}</span>
          <LanguageSwitch />
        </div>
      </section>

      <SignOutButton />
    </main>
  );
}
