"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useT } from "@/lib/i18n/client";
import { D, Ic } from "../_ui/icons";
import { muted } from "../_ui/styles";

type State = { at: "loading" } | { at: "pdf"; pages: number } | { at: "image"; url: string } | { at: "failed" };

/**
 * The fine's letter in the app: a sheet with every page of the PDF drawn by
 * pdf.js (an iPhone shows only the first page of a PDF in a frame), or the
 * photo. The file comes from /driver/fines/<id>/file?raw=1, which serves only
 * the signed-in driver's own fines. "Open" shows it in the phone's own viewer
 * (zoom, share, save).
 */
export function FinePreview({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const t = useT("driverApp").fines;
  const [el, setEl] = useState<HTMLDialogElement | null>(null);
  const pagesRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State>({ at: "loading" });

  useEffect(() => {
    if (el && !el.open) el.showModal();
  }, [el]);

  useEffect(() => {
    let gone = false;
    let objectUrl: string | null = null;
    let destroy: (() => void) | null = null;
    (async () => {
      const res = await fetch(`/driver/fines/${id}/file?raw=1`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const type = res.headers.get("Content-Type") ?? "";
      if (type.startsWith("image/")) {
        objectUrl = URL.createObjectURL(await res.blob());
        if (!gone) setState({ at: "image", url: objectUrl });
        return;
      }
      const data = new Uint8Array(await res.arrayBuffer());
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
      const task = pdfjs.getDocument({ data });
      destroy = () => void task.destroy();
      const doc = await task.promise;
      if (gone) return;
      setState({ at: "pdf", pages: doc.numPages });
      // Wait for the page placeholders, then draw each page at the sheet's width (sharp on retina).
      await new Promise((r) => requestAnimationFrame(r));
      const box = pagesRef.current;
      if (!box) return;
      const width = box.clientWidth;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      for (let n = 1; n <= doc.numPages && !gone; n++) {
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: (width * dpr) / base.width });
        const canvas = box.querySelector<HTMLCanvasElement>(`canvas[data-page="${n}"]`);
        if (!canvas) continue;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.aspectRatio = `${base.width} / ${base.height}`;
        await page.render({ canvas, viewport }).promise;
      }
    })().catch(() => {
      if (!gone) setState({ at: "failed" });
    });
    return () => {
      gone = true;
      destroy?.();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);

  return (
    <dialog
      ref={setEl}
      className="drv-sheet drv-sheet-doc"
      aria-labelledby="drv-fine-preview-title"
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <h2
          id="drv-fine-preview-title"
          style={{
            margin: 0,
            flex: 1,
            minWidth: 0,
            fontSize: 18,
            fontWeight: 700,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {title}
        </h2>
        <button type="button" className="press" aria-label={t.closePreview} onClick={() => el?.close()} style={iconBtn}>
          <Ic d={D.close} size={18} />
        </button>
      </div>

      <div
        ref={pagesRef}
        aria-busy={state.at === "loading"}
        style={{ flex: 1, minHeight: 0, overflow: "auto", borderRadius: 16, background: "var(--field)", WebkitOverflowScrolling: "touch" }}
      >
        {state.at === "loading" && (
          <div
            role="status"
            style={{ height: "100%", minHeight: 240, display: "grid", placeItems: "center", gap: 10, alignContent: "center" }}
          >
            <span className="drv-spin" aria-hidden="true" />
            <span style={{ ...muted, fontSize: 14 }}>{t.previewLoading}</span>
          </div>
        )}
        {state.at === "failed" && (
          <div role="alert" style={{ padding: 18, display: "grid", gap: 6, textAlign: "center", alignContent: "center", minHeight: 240 }}>
            <span style={{ fontSize: 15, fontWeight: 700 }}>{t.previewFailed}</span>
            <span style={{ ...muted, fontSize: 14 }}>{t.previewFailedHint}</span>
          </div>
        )}
        {state.at === "image" && (
          // eslint-disable-next-line @next/next/no-img-element -- the driver's own fine, fetched privately
          <img src={state.url} alt={title} style={{ display: "block", width: "100%", height: "auto" }} />
        )}
        {state.at === "pdf" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {Array.from({ length: state.pages }, (_, i) => (
              <canvas
                key={i}
                data-page={i + 1}
                role="img"
                aria-label={t.previewPage(i + 1, state.pages)}
                style={{ display: "block", width: "100%", aspectRatio: "210 / 297", background: "#fff" }}
              />
            ))}
          </div>
        )}
      </div>

      <a href={`/driver/fines/${id}/file`} target="_blank" rel="noopener" className="drv-btn2 press" style={{ height: 46, flex: "none" }}>
        <Ic d={D.share} size={18} />
        {t.openFull}
      </a>
    </dialog>
  );
}

const iconBtn: CSSProperties = {
  width: 40,
  height: 40,
  flex: "none",
  borderRadius: 99,
  border: 0,
  display: "grid",
  placeItems: "center",
  background: "var(--field)",
  color: "var(--text)",
  cursor: "pointer",
};
