"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { EmptyAction } from "@/components/EmptyState";
import { ICONS } from "@/components/Icon";
import { Chip, ClearButton, DataTable, DriverLink, Mono, Toolbar, dateCell, type Column } from "@/components/ListKit";
import { Pagination, usePagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { Select } from "@/components/Select";
import { F } from "@/lib/fonts";
import { useT } from "@/lib/i18n/client";
import { matches } from "@/lib/search";
import { nlClock, showPlate } from "@/lib/van-check";
import { vanCheckPhotos, type CheckPhoto } from "./actions";

export type VanCheck = {
  id: string;
  day: string;
  plate: string;
  method: string;
  matched: boolean;
  /** The van on the plan, when another one was scanned. */
  planned: string | null;
  driverId: string | null;
  driver: string | null;
  where: string | null;
  photos: number;
  damage: boolean | null;
  damageNote: string | null;
  completed: boolean;
  clockIn: string | null;
  clockOut: string | null;
};

type Focus = "all" | "damage" | "other" | "open";

/** The Fleet page's "Van checks" tab: what drivers checked before their shift. */
export function VanChecksTable({ checks }: { checks: VanCheck[] }) {
  const t = useT("fleet");
  const tk = t.checks;
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState<Focus>("all");
  const [open, setOpen] = useState<VanCheck | null>(null);

  const rows = checks.filter(
    (c) =>
      (focus === "all" ||
        (focus === "damage" && c.damage) ||
        (focus === "other" && !c.matched) ||
        (focus === "open" && !c.completed)) &&
      matches(q, c.plate, showPlate(c.plate), c.planned, c.driver, c.where, c.damageNote),
  );
  const narrowed = q.trim() !== "" || focus !== "all";
  const clear = () => {
    setQ("");
    setFocus("all");
  };
  const { rows: pageRows, bar } = usePagination(rows, { storageKey: "fleet-checks", resetKey: `${q}|${focus}` });

  const columns: Column<VanCheck>[] = [
    { label: tk.cols.day, nowrap: true, render: (c) => dateCell(c.day) },
    { label: tk.cols.driver, render: (c) => <DriverLink id={c.driverId} name={c.driver} /> },
    {
      label: tk.cols.van,
      render: (c) => (
        <span style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <span>
            <Mono>{showPlate(c.plate)}</Mono>
          </span>
          {c.matched ? (
            <span style={{ fontSize: 12, color: "var(--muted)" }}>{tk.methods[c.method] ?? c.method}</span>
          ) : (
            <span>
              <Chip tone="warn">{c.planned ? tk.planned(showPlate(c.planned)) : tk.notPlanned}</Chip>
            </span>
          )}
        </span>
      ),
    },
    { label: tk.cols.route, muted: true, render: (c) => c.where ?? "—" },
    {
      label: tk.cols.photos,
      render: (c) => (
        <button
          type="button"
          onClick={() => setOpen(c)}
          disabled={c.photos === 0}
          style={{
            height: 32,
            padding: "0 12px",
            borderRadius: 10,
            border: "1px solid var(--line)",
            background: "var(--field)",
            color: c.photos ? "var(--green)" : "var(--muted)",
            font: `600 13px ${F.body}`,
            cursor: c.photos ? "pointer" : "default",
            whiteSpace: "nowrap",
          }}
        >
          {`${tk.view} ${c.photos}/6`}
        </button>
      ),
    },
    {
      label: tk.cols.damage,
      render: (c) =>
        !c.completed ? (
          <Chip tone="neutral">{tk.open}</Chip>
        ) : c.damage ? (
          <span style={{ display: "flex", flexDirection: "column", gap: 3, maxWidth: 260 }}>
            <span>
              <Chip tone="crit">{tk.damage}</Chip>
            </span>
            {c.damageNote && <span style={{ fontSize: 12, color: "var(--text2)" }}>{c.damageNote}</span>}
          </span>
        ) : (
          <span style={{ color: "var(--muted)" }}>{tk.noDamage}</span>
        ),
    },
    {
      label: tk.cols.clock,
      nowrap: true,
      render: (c) =>
        c.clockIn ? (
          <Mono>{tk.clockRange(nlClock(c.clockIn), c.clockOut ? nlClock(c.clockOut) : null)}</Mono>
        ) : (
          <span style={{ color: "var(--muted)" }}>{tk.notClocked}</span>
        ),
    },
  ];

  return (
    <>
      <Toolbar>
        <SearchBox label={tk.searchLabel} placeholder={tk.searchPlaceholder} height={40} width={230} value={q} onChange={setQ} />
        <Select
          variant="pill"
          label={tk.show}
          height={40}
          value={focus}
          onChange={(v) => setFocus(v as Focus)}
          options={[
            { value: "all", label: tk.focus.all },
            { value: "damage", label: tk.focus.damage },
            { value: "other", label: tk.focus.other },
            { value: "open", label: tk.focus.open },
          ]}
        />
        {narrowed && <ClearButton onClick={clear} />}
        <span style={{ flex: 1 }} />
        <Link
          href="/fleet/stickers"
          title={tk.stickersHint}
          target="_blank"
          style={{
            height: 40,
            padding: "0 14px",
            borderRadius: 12,
            border: "1px solid var(--line)",
            background: "var(--field)",
            color: "var(--text)",
            display: "inline-flex",
            alignItems: "center",
            font: `600 14px ${F.body}`,
          }}
        >
          {tk.stickers}
        </Link>
      </Toolbar>
      <DataTable
        minWidth={1000}
        columns={columns}
        rows={pageRows}
        rowKey={(c) => c.id}
        empty={{
          icon: ICONS.fleet,
          title: checks.length === 0 ? tk.emptyTitle : tk.noMatchTitle,
          text: checks.length === 0 ? tk.emptyText : tk.tryAnother,
          action: narrowed ? <EmptyAction onClick={clear}>{t.clearAll}</EmptyAction> : undefined,
        }}
        footer={<Pagination {...bar} noun={t.nouns.checks} />}
      />
      <p style={{ margin: "8px 4px 0", fontSize: 12, color: "var(--muted)" }}>{tk.last}</p>
      {open && <PhotosDialog check={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** The six photos of one check, opened on demand (short-lived links). */
function PhotosDialog({ check, onClose }: { check: VanCheck; onClose: () => void }) {
  const tk = useT("fleet").checks;
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [photos, setPhotos] = useState<CheckPhoto[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    ref.current?.showModal();
    let live = true;
    vanCheckPhotos(check.id)
      .then((r) => {
        if (!live) return;
        if (r.ok) setPhotos(r.photos);
        else setFailed(true);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [check.id]);

  return (
    <dialog
      ref={ref}
      className="cdlg"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        width: "min(860px, calc(100vw - 32px))",
        margin: "auto",
        padding: 0,
        border: "1px solid var(--glass-line)",
        borderRadius: 24,
        background: "var(--menu)",
        color: "var(--text)",
        boxShadow: "0 40px 90px -30px rgba(6,40,20,.55)",
        font: `400 14px ${F.body}`,
      }}
    >
      <div style={{ padding: "20px 24px", display: "flex", alignItems: "flex-start", gap: 16, borderBottom: "1px solid var(--row-line)" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 id={titleId} style={{ margin: 0, font: `700 18px ${F.display}`, letterSpacing: "-.015em" }}>
            {tk.dialogTitle(showPlate(check.plate), check.driver ?? "—")}
          </h2>
          <div style={{ marginTop: 4, fontSize: 13, color: "var(--muted)" }}>
            {[check.where, check.clockIn ? tk.clockRange(nlClock(check.clockIn), check.clockOut ? nlClock(check.clockOut) : null) : null]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{
            height: 36,
            padding: "0 14px",
            borderRadius: 12,
            border: "1px solid var(--line)",
            background: "var(--field)",
            color: "var(--text)",
            font: `600 14px ${F.body}`,
            cursor: "pointer",
          }}
        >
          {tk.close}
        </button>
      </div>
      <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16, maxHeight: "75vh", overflowY: "auto" }}>
        {!check.matched && <Chip tone="warn">{check.planned ? tk.planned(showPlate(check.planned)) : tk.notPlanned}</Chip>}
        {check.damage && (
          <div style={{ padding: "12px 14px", borderRadius: 14, background: "var(--crit-bg)", color: "var(--crit)" }}>
            <div style={{ fontWeight: 700 }}>{tk.damage}</div>
            {check.damageNote && <div style={{ marginTop: 4 }}>{check.damageNote}</div>}
          </div>
        )}
        {failed ? (
          <p style={{ margin: 0, color: "var(--crit)" }}>{tk.photoError}</p>
        ) : !photos ? (
          <p style={{ margin: 0, color: "var(--muted)" }}>{tk.loading}</p>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 12 }}>
            {photos.map((p) => (
              <figure key={p.kind} style={{ margin: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                {p.url ? (
                  <a href={p.url} target="_blank" rel="noopener noreferrer" style={{ display: "block" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link to a private file */}
                    <img
                      src={p.url}
                      alt={tk.kinds[p.kind]}
                      style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover", borderRadius: 14, background: "var(--field)", display: "block" }}
                    />
                  </a>
                ) : (
                  <div
                    style={{
                      aspectRatio: "4 / 3",
                      borderRadius: 14,
                      background: "var(--field)",
                      display: "grid",
                      placeItems: "center",
                      color: "var(--muted)",
                    }}
                  >
                    {tk.noPhoto}
                  </div>
                )}
                <figcaption style={{ fontSize: 13, display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontWeight: 600 }}>{tk.kinds[p.kind]}</span>
                  {p.takenAt && <span style={{ color: "var(--muted)" }}>{nlClock(p.takenAt)}</span>}
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </div>
    </dialog>
  );
}
