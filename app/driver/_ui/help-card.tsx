/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { e164 } from "@/lib/phone";
import { D, Ic } from "./icons";
import { card, h2, muted } from "./styles";

/** WhatsApp and call the office. Nothing when the company has no phone number on file. */
export function HelpCard({
  phone,
  whatsappNumber,
  title,
  body,
  whatsapp,
  call,
  id,
}: {
  phone: string | null | undefined;
  /** The office's WhatsApp number, when it differs from the phone. */
  whatsappNumber?: string | null;
  title: string;
  body: string;
  whatsapp: string;
  call: string;
  /** For a link to this card (#drv-help on Me). */
  id?: string;
}) {
  const number = e164(phone);
  if (!number) return null;
  const chat = e164(whatsappNumber) ?? number;
  return (
    <section id={id} className="glass" style={{ ...card, borderRadius: 24, padding: 16, gap: 12, scrollMarginTop: 16 }}>
      <div>
        <h2 style={{ ...h2, fontSize: 16 }}>{title}</h2>
        <p style={{ ...muted, fontSize: 13, marginTop: 2 }}>{body}</p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
        <a href={`https://wa.me/${chat.slice(1)}`} target="_blank" rel="noopener noreferrer" className="drv-cta press" style={{ height: 52 }}>
          <Ic d={D.whatsapp} size={19} />
          {whatsapp}
        </a>
        <a href={`tel:${number}`} className="drv-btn2 press" style={{ height: 52 }}>
          <Ic d={D.phone} size={18} />
          {call}
        </a>
      </div>
    </section>
  );
}
