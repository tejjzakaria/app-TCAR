/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { Metadata } from "next";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { Suspense } from "react";
import { F } from "@/lib/fonts";
import { getT } from "@/lib/i18n/server";
import { requireAccess } from "@/lib/supabase/server";
import { showPlate, vanLink } from "@/lib/van-check";
import { PrintButton } from "./print-button";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("fleet")).checks.stickers };
}

/**
 * One QR sticker per active van, to print on sticker paper (A4, 3 × 4). The
 * code opens the driver app's van check with that van, so a driver can scan
 * it with the app or with the phone's own camera.
 */
export default function StickersPage() {
  return (
    <Suspense fallback={null}>
      <Stickers />
    </Suspense>
  );
}

async function Stickers() {
  const [{ supabase, allowed }, t, h] = await Promise.all([requireAccess("fleet", 1), getT("fleet"), headers()]);
  if (!allowed) return <p style={{ padding: 24 }}>403</p>;

  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const origin = `${proto}://${host}`;

  const { data, error } = await supabase.from("vehicles").select("plate, make, model").in("status", ["Active", "Off road"]).order("plate");
  if (error) throw new Error(error.message);
  const vans = await Promise.all(
    (data ?? []).map(async (v) => ({
      plate: v.plate as string,
      model: [v.make, v.model].filter(Boolean).join(" "),
      svg: await QRCode.toString(vanLink(origin, v.plate as string), { type: "svg", margin: 0, errorCorrectionLevel: "M" }),
    })),
  );

  return (
    <div style={{ background: "#FFFFFF", color: "#0F1712", minHeight: "100vh", font: `400 14px ${F.body}` }}>
      <style>{`
        @page { size: A4; margin: 10mm; }
        @media print { .no-print { display: none !important; } }
        .stk { break-inside: avoid; }
      `}</style>
      <div className="no-print" style={{ padding: "20px 24px", display: "flex", alignItems: "center", gap: 16, borderBottom: "1px solid #E3E8E4" }}>
        <div style={{ flex: 1 }}>
          <h1 style={{ margin: 0, font: `700 20px ${F.display}` }}>{t.checks.stickers}</h1>
          <p style={{ margin: "4px 0 0", color: "#4F5B53" }}>{t.checks.stickersHint}</p>
        </div>
        <PrintButton />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "6mm", padding: "6mm" }}>
        {vans.map((v) => (
          <div
            key={v.plate}
            className="stk"
            style={{ border: "1px dashed #B9C4BC", borderRadius: "4mm", padding: "5mm", display: "flex", flexDirection: "column", alignItems: "center", gap: "3mm" }}
          >
            <div style={{ font: `700 9pt ${F.display}`, letterSpacing: ".04em", color: "#00773C" }}>TEAM CARGO · VAN CHECK</div>
            <div style={{ width: "38mm", height: "38mm" }} dangerouslySetInnerHTML={{ __html: v.svg }} />
            <div style={{ padding: "1.5mm 4mm", borderRadius: "1.5mm", background: "#F2C300", border: "0.5mm solid #1A1A1A", font: `700 15pt ${F.mono}`, letterSpacing: ".06em" }}>
              {showPlate(v.plate)}
            </div>
            {v.model && <div style={{ fontSize: "8pt", color: "#4F5B53" }}>{v.model}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}
