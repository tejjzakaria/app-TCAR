"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { depotName, INCIDENT_KINDS, parseDriverOptions, type IncidentKind, type TeamDepot } from "@/lib/driver-team";
import { useT } from "@/lib/i18n/client";
import { createDriverBrowserClient } from "@/lib/supabase/driver-client";
import { showPlate } from "@/lib/van-check";
import { compressPhoto } from "../check/image";
import { D, Ic } from "../_ui/icons";
import { chip, field } from "../_ui/styles";
import { ErrorLine, FieldLabel, SheetHead } from "./sheet-parts";

const MAX_PHOTOS = 6;

type Photo = { path: string; url: string };

/**
 * Reports an incident at one of the team leader's depots: what happened, the
 * van and/or the driver, a description and up to six photos. Photos go to the
 * leader's own folder in the "incidents" bucket first; the report names them
 * (voorman_incident_report). The office sees it under Fleet.
 */
export function IncidentForm({
  me,
  today,
  depots,
  startDepot,
  startKind,
  vehicle,
  driver: startDriver,
  vans,
  onBusy,
  onSaved,
  onBack,
  onClose,
}: {
  /** The team leader's driver id: their photo folder. */
  me: string;
  today: string;
  depots: TeamDepot[];
  startDepot: string | null;
  startKind: IncidentKind;
  vehicle: { id: string; plate: string } | null;
  driver: { id: string; name: string } | null;
  /** Vans to pick from (besides `vehicle`). */
  vans: { id: string; plate: string }[];
  onBusy: (busy: boolean) => void;
  onSaved: (text: string) => void;
  onBack?: () => void;
  onClose: () => void;
}) {
  const tAll = useT("team");
  const t = tAll.incident;
  const router = useRouter();
  const [kind, setKind] = useState<IncidentKind>(startKind);
  const [depot, setDepot] = useState(startDepot ?? depots[0]?.id ?? "");
  const [van, setVan] = useState(vehicle?.id ?? "");
  const [driver, setDriver] = useState(startDriver?.id ?? "");
  const [drivers, setDrivers] = useState<{ id: string; name: string }[] | null>(null);
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [uploading, setUploading] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  useEffect(() => {
    let live = true;
    void createDriverBrowserClient()
      .rpc("voorman_drivers", { day: today })
      .then(({ data, error: err }) => {
        if (live) setDrivers(err || !data ? [] : parseDriverOptions(data as Parameters<typeof parseDriverOptions>[0]).map((d) => ({ id: d.id, name: d.name })));
      });
    return () => {
      live = false;
    };
  }, [today]);

  const vanOptions = vehicle && !vans.some((v) => v.id === vehicle.id) ? [vehicle, ...vans] : vans;
  const driverOptions = startDriver && !drivers?.some((d) => d.id === startDriver.id) ? [startDriver, ...(drivers ?? [])] : (drivers ?? []);
  const busy = sending || uploading > 0;

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, MAX_PHOTOS - photos.length);
    e.target.value = "";
    if (files.length === 0) return;
    setError(null);
    setUploading((n) => n + files.length);
    const supabase = createDriverBrowserClient();
    await Promise.all(
      files.map(async (file) => {
        try {
          const blob = await compressPhoto(file).catch(() => file);
          const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
          const path = `${me}/${crypto.randomUUID()}.${ext}`;
          const up = await supabase.storage.from("incidents").upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: false });
          if (up.error) throw new Error(up.error.message);
          const url = URL.createObjectURL(blob);
          urls.current.push(url);
          setPhotos((p) => (p.length < MAX_PHOTOS ? [...p, { path, url }] : p));
        } catch {
          setError(t.errors.photo);
        } finally {
          setUploading((n) => n - 1);
        }
      }),
    );
  };

  async function send() {
    if (!note.trim()) {
      setError(t.errors.note);
      return;
    }
    setSending(true);
    onBusy(true);
    setError(null);
    const { error: err } = await createDriverBrowserClient().rpc("voorman_incident_report", {
      depot,
      kind,
      vehicle: van || null,
      driver: driver || null,
      note: note.trim(),
      photos: photos.map((p) => p.path),
    });
    setSending(false);
    onBusy(false);
    if (err) {
      setError(/Describe/i.test(err.message) ? t.errors.note : t.errors.generic);
      return;
    }
    onSaved(t.sent);
    router.refresh();
  }

  return (
    <>
      <SheetHead id="team-sheet-title" title={t.title} busy={busy} backLabel={tAll.vans.back} closeLabel={tAll.sheet.close} onBack={onBack} onClose={onClose} />
      <form
        className="drv-scroll"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        style={{ display: "flex", flexDirection: "column", gap: 14, overflowY: "auto", maxHeight: "70dvh", margin: "0 -4px", padding: "2px 4px" }}
      >
        <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
          <legend style={{ margin: "0 4px 6px", padding: 0, fontSize: 13, fontWeight: 600, color: "var(--text2)" }}>{t.kind}</legend>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {INCIDENT_KINDS.map((k) => (
              <button key={k} type="button" className="press" aria-pressed={kind === k} onClick={() => setKind(k)} disabled={sending} style={{ ...chip(kind === k), minHeight: 40, fontSize: 14 }}>
                {t.kinds[k]}
              </button>
            ))}
          </div>
        </fieldset>

        {depots.length > 1 && (
          <div>
            <FieldLabel htmlFor="if-depot">{t.depot}</FieldLabel>
            <select id="if-depot" value={depot} onChange={(e) => setDepot(e.target.value)} style={field} disabled={sending}>
              {depots.map((d) => (
                <option key={d.id} value={d.id}>
                  {depotName(d)}
                </option>
              ))}
            </select>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          <div>
            <FieldLabel htmlFor="if-van">{t.van}</FieldLabel>
            <select id="if-van" value={van} onChange={(e) => setVan(e.target.value)} style={field} disabled={sending}>
              <option value="">{t.noVan}</option>
              {vanOptions.map((v) => (
                <option key={v.id} value={v.id}>
                  {showPlate(v.plate)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="if-driver">{t.driver}</FieldLabel>
            <select id="if-driver" value={driver} onChange={(e) => setDriver(e.target.value)} style={field} disabled={sending}>
              <option value="">{t.noDriver}</option>
              {driverOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="if-note">{t.note}</FieldLabel>
          <textarea
            id="if-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder={t.notePlaceholder}
            style={{ ...field, height: "auto", minHeight: 96, padding: "10px 12px", resize: "vertical", font: "inherit", fontSize: 16 }}
            disabled={sending}
          />
        </div>

        <div>
          <div style={{ margin: "0 4px 6px", fontSize: 13, fontWeight: 600, color: "var(--text2)" }}>{t.photos}</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
            {photos.map((p) => (
              <div key={p.path} style={{ position: "relative", aspectRatio: "1", borderRadius: 14, overflow: "hidden", background: "var(--field)" }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a local preview (blob: URL) */}
                <img src={p.url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                <button
                  type="button"
                  aria-label={t.removePhoto}
                  disabled={sending}
                  onClick={() => setPhotos((list) => list.filter((x) => x.path !== p.path))}
                  className="press"
                  style={{ position: "absolute", top: 4, right: 4, width: 30, height: 30, borderRadius: 10, border: 0, background: "rgba(0,0,0,.55)", color: "#fff", display: "grid", placeItems: "center" }}
                >
                  <Ic d={D.close} size={15} />
                </button>
              </div>
            ))}
            {Array.from({ length: uploading }, (_, i) => (
              <div key={`up-${i}`} aria-hidden="true" style={{ aspectRatio: "1", borderRadius: 14, background: "var(--field)", opacity: 0.6 }} />
            ))}
            {photos.length + uploading < MAX_PHOTOS && (
              <button
                type="button"
                className="press"
                disabled={sending}
                onClick={() => input.current?.click()}
                style={{ aspectRatio: "1", borderRadius: 14, border: "1.5px dashed var(--line)", background: "transparent", color: "var(--text2)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, fontSize: 12, fontWeight: 600 }}
              >
                <Ic d={D.camera} size={22} />
                {t.addPhoto}
              </button>
            )}
          </div>
          <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => void onFiles(e)} />
        </div>

        {error && <ErrorLine text={error} />}
        <button type="submit" className="drv-cta press" disabled={busy}>
          {sending ? t.sending : t.send}
        </button>
      </form>
    </>
  );
}
