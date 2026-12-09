"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useState, type CSSProperties } from "react";
import { initials } from "@/lib/dates";
import { teamPhotoUrl, type TeamDepot, type TeamMember } from "@/lib/driver-team";
import { useT } from "@/lib/i18n/client";
import { e164 } from "@/lib/phone";
import { D, Ic } from "../../_ui/icons";
import { avatar, badge, field, muted } from "../../_ui/styles";
import { DepotTag, DotLine } from "../depot-tag";

/** The team, with a search once it is longer than a screen. */
export function PeopleList({ drivers, depots }: { drivers: TeamMember[]; depots: TeamDepot[] }) {
  const t = useT("team").people;
  const [query, setQuery] = useState("");
  const byId = new Map(depots.map((d) => [d.id, d]));
  const q = query.trim().toLowerCase();
  const shown = q ? drivers.filter((d) => d.name.toLowerCase().includes(q)) : drivers;

  if (drivers.length === 0)
    return (
      <section className="glass" style={{ borderRadius: 24, padding: 18 }}>
        <p style={muted}>{t.nothing}</p>
      </section>
    );

  return (
    <>
      {drivers.length > 6 && (
        <label className="glass" style={{ position: "relative", display: "block", borderRadius: 16 }}>
          <span className="sr-only-tc">{t.search}</span>
          <Ic d={D.search} size={17} style={{ position: "absolute", left: 13, top: 15, color: "var(--muted)" }} />
          <input
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder={t.search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ ...field, paddingLeft: 38, background: "transparent", border: "1px solid var(--glass-line)" }}
          />
        </label>
      )}

      {shown.length === 0 ? (
        <section className="glass" style={{ borderRadius: 24, padding: 18 }}>
          <p style={muted}>{t.noMatch}</p>
        </section>
      ) : (
        <ul className="glass" style={{ margin: 0, padding: 6, listStyle: "none", borderRadius: 24 }}>
          {shown.map((d, i) => (
            <li key={d.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 8px", borderTop: i ? "1px solid var(--row-line)" : 0 }}>
              <Avatar initials={initials(d.name) || "?"} photo={d.photo ? teamPhotoUrl(d.id, d.photo) : null} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                  <span style={{ fontSize: 15, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.name}</span>
                  {d.me && <span style={{ fontSize: 12, fontWeight: 700, color: "var(--green)", flex: "none" }}>{t.you}</span>}
                </div>
                <Today d={d} depot={d.today ? byId.get(d.today.depotId) : undefined} />
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 5 }}>
                  <span style={{ ...badge, fontSize: 11, padding: "3px 8px", background: "var(--field)", color: "var(--text2)" }}>{t.licences(d.licences)}</span>
                  {depots.length > 1 &&
                    d.depots.map((id) => {
                      const dp = byId.get(id);
                      return dp ? (
                        <span key={id} style={{ ...badge, fontSize: 11, padding: "3px 8px", background: "var(--field)", color: "var(--text2)" }}>
                          <DepotTag depot={dp} size={11} />
                        </span>
                      ) : null;
                    })}
                </div>
              </div>
              {!d.me && <Contact name={d.name} phone={d.phone} />}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Today in one line: working where and when, sick, on leave, or off. */
function Today({ d, depot }: { d: TeamMember; depot: TeamDepot | undefined }) {
  const t = useT("team");
  const line: CSSProperties = { fontSize: 13, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
  if (d.off === "sick") return <div style={{ ...line, color: "var(--warn)", fontWeight: 600 }}>{t.people.sick}</div>;
  if (d.off === "leave") return <div style={{ ...line, color: "var(--info)", fontWeight: 600 }}>{t.people.leave}</div>;
  if (!d.today) return <div style={{ ...line, color: "var(--muted)" }}>{t.people.offToday}</div>;
  return (
    <div style={{ ...line, color: "var(--text2)" }}>
      <DotLine parts={[t.people.today, d.today.startsAt, depot ? <DepotTag depot={depot} size={11} /> : null, d.today.route ? t.board.route(d.today.route) : null]} />
    </div>
  );
}

/** The driver's accepted selfie, or their initials on green. */
function Avatar({ initials: text, photo }: { initials: string; photo: string | null }) {
  return (
    <span aria-hidden="true" style={{ ...avatar(46), overflow: "hidden" }}>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- a private photo from the driver app's own route, not a static asset
        <img src={photo} alt="" width={46} height={46} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      ) : (
        text
      )}
    </span>
  );
}

/** Call and WhatsApp, as two round buttons. */
function Contact({ name, phone }: { name: string; phone: string | null }) {
  const t = useT("team").people;
  const number = e164(phone);
  if (!number) return <span className="sr-only-tc">{t.noPhone}</span>;
  return (
    <div style={{ display: "flex", gap: 6, flex: "none" }}>
      <a href={`https://wa.me/${number.slice(1)}`} target="_blank" rel="noopener noreferrer" aria-label={t.whatsapp(name)} className="press" style={roundBtn}>
        <Ic d={D.whatsapp} size={19} />
      </a>
      <a href={`tel:${number}`} aria-label={t.call(name)} className="press" style={{ ...roundBtn, background: "#063A1F", color: "#D4F25A", border: 0 }}>
        <Ic d={D.phone} size={18} />
      </a>
    </div>
  );
}

const roundBtn: CSSProperties = {
  width: 44,
  height: 44,
  borderRadius: 99,
  display: "grid",
  placeItems: "center",
  background: "var(--field)",
  border: "1px solid var(--line)",
  color: "var(--text)",
};
