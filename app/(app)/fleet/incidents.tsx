"use client";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { EmptyAction } from "@/components/EmptyState";
import { ICONS } from "@/components/Icon";
import { Chip, ClearButton, DataTable, DriverLink, Mono, Toolbar, type Column } from "@/components/ListKit";
import { Pagination, usePagination } from "@/components/Pagination";
import { SearchBox } from "@/components/SearchBox";
import { Select } from "@/components/Select";
import { useBulk, useCsvAction } from "@/components/table/useBulk";
import { may } from "@/lib/access";
import { todayIso } from "@/lib/dates";
import { F } from "@/lib/fonts";
import { useFormat, useT } from "@/lib/i18n/client";
import { matches } from "@/lib/search";
import { useShell } from "@/lib/shell-store";
import { toast } from "@/lib/toast";
import { nlClock, showPlate } from "@/lib/van-check";
import { incidentPhotos, markIncidentHandled } from "./actions";

export type Incident = {
  id: string;
  kind: string;
  note: string;
  photos: number;
  reportedAt: string;
  depot: string | null;
  plate: string | null;
  driverId: string | null;
  driver: string | null;
  /** The team leader who reported it. */
  reporterId: string | null;
  reporter: string | null;
  status: "open" | "handled";
  handledAt: string | null;
  handledBy: string | null;
};

type Focus = "all" | "open" | "handled";

/** The Fleet page's "Incidents" tab: what team leaders reported from the driver app. */
export function IncidentsTable({ incidents }: { incidents: Incident[] }) {
  const t = useT("fleet");
  const ti = t.incidents;
  const f = useFormat();
  const me = useShell()?.user;
  const canHandle = !!me && may(me, "fleet", 2);
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState<Focus>(incidents.some((i) => i.status === "open") ? "open" : "all");
  const [open, setOpen] = useState<Incident | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const handle = (i: Incident, handled: boolean) => {
    setBusy(i.id);
    startTransition(async () => {
      const r = await markIncidentHandled(i.id, handled).catch(() => ({ ok: false }));
      setBusy(null);
      if (!r.ok) toast({ tone: "crit", text: ti.handleFailed });
    });
  };

  const rows = incidents.filter(
    (i) => (focus === "all" || i.status === focus) && matches(q, i.plate, i.plate ? showPlate(i.plate) : null, i.driver, i.reporter, i.depot, i.note, ti.kinds[i.kind]),
  );
  const narrowed = q.trim() !== "" || focus !== "all";
  const clear = () => {
    setQ("");
    setFocus("all");
  };
  const { rows: pageRows, bar } = usePagination(rows, { storageKey: "fleet-incidents", resetKey: `${q}|${focus}` });

  const csv = useCsvAction();
  const handleMany = async (list: Incident[]) => {
    let done = 0;
    for (const i of list) if ((await markIncidentHandled(i.id, true).catch(() => ({ ok: false }))).ok) done++;
    if (done < list.length) toast({ tone: "crit", text: ti.handleFailed });
    else toast({ text: ti.handledMany(done) });
    bulk.clear();
  };
  const bulk = useBulk<Incident>({
    id: (i) => i.id,
    name: (i) => [ti.kinds[i.kind] ?? i.kind, i.plate ? showPlate(i.plate) : null, i.driver].filter(Boolean).join(" · "),
    noun: t.nouns.incidents,
    actions: [
      ...(canHandle ? [{ label: ti.markHandled, icon: ICONS.check, writes: true, only: (i: Incident) => i.status === "open", run: handleMany }] : []),
      csv<Incident>("incidents", [
        { label: ti.cols.when, value: (i) => i.reportedAt },
        { label: ti.cols.kind, value: (i) => ti.kinds[i.kind] ?? i.kind },
        { label: ti.cols.depot, value: (i) => i.depot },
        { label: ti.cols.van, value: (i) => (i.plate ? showPlate(i.plate) : null) },
        { label: ti.cols.driver, value: (i) => i.driver },
        { label: ti.cols.note, value: (i) => i.note },
        { label: ti.cols.photos, value: (i) => i.photos },
        { label: ti.cols.by, value: (i) => i.reporter },
        { label: ti.cols.followUp, value: (i) => (i.status === "handled" ? i.handledAt : null) },
      ]),
    ],
  });

  const columns: Column<Incident>[] = [
    {
      label: ti.cols.when,
      nowrap: true,
      render: (i) => (
        <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span>{f.date(todayIso(new Date(i.reportedAt)))}</span>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>{nlClock(i.reportedAt)}</span>
        </span>
      ),
    },
    { label: ti.cols.kind, nowrap: true, render: (i) => <Chip tone={i.kind === "accident" ? "crit" : i.kind === "damage" ? "warn" : "neutral"}>{ti.kinds[i.kind] ?? i.kind}</Chip> },
    { label: ti.cols.depot, muted: true, render: (i) => i.depot ?? "—" },
    { label: ti.cols.van, nowrap: true, render: (i) => (i.plate ? <Mono>{showPlate(i.plate)}</Mono> : <span style={{ color: "var(--muted)" }}>—</span>) },
    { label: ti.cols.driver, render: (i) => (i.driver ? <DriverLink id={i.driverId} name={i.driver} /> : <span style={{ color: "var(--muted)" }}>—</span>) },
    { label: ti.cols.note, render: (i) => <span style={{ display: "block", maxWidth: 320, fontSize: 13, color: "var(--text2)", whiteSpace: "pre-wrap" }}>{i.note}</span> },
    {
      label: ti.cols.photos,
      render: (i) => (
        <button
          type="button"
          onClick={() => setOpen(i)}
          disabled={i.photos === 0}
          style={{
            height: 32,
            padding: "0 12px",
            borderRadius: 10,
            border: "1px solid var(--line)",
            background: "var(--field)",
            color: i.photos ? "var(--green)" : "var(--muted)",
            font: `600 13px ${F.body}`,
            cursor: i.photos ? "pointer" : "default",
            whiteSpace: "nowrap",
          }}
        >
          {i.photos ? `${ti.view} ${i.photos}` : ti.noPhotos}
        </button>
      ),
    },
    { label: ti.cols.by, render: (i) => (i.reporter ? <DriverLink id={i.reporterId} name={ti.teamLeader(i.reporter)} /> : <span style={{ color: "var(--muted)" }}>—</span>) },
    {
      label: ti.cols.followUp,
      render: (i) => {
        if (i.status === "handled") {
          return (
            <span style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12, color: "var(--text2)" }}>
              <span>
                <Chip tone="ok">{ti.handled(i.handledAt ? f.dayMonth(todayIso(new Date(i.handledAt))) : "")}</Chip>
              </span>
              <span style={{ color: "var(--muted)", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                {i.handledBy}
                {canHandle && (
                  <button
                    type="button"
                    onClick={() => handle(i, false)}
                    disabled={busy === i.id}
                    style={{ border: 0, padding: 0, background: "transparent", color: "var(--green)", font: `600 12px ${F.body}`, cursor: "pointer" }}
                  >
                    {ti.undoHandled}
                  </button>
                )}
              </span>
            </span>
          );
        }
        return canHandle ? (
          <button
            type="button"
            onClick={() => handle(i, true)}
            disabled={busy === i.id}
            style={{
              height: 32,
              padding: "0 12px",
              borderRadius: 10,
              border: 0,
              background: "var(--btn)",
              color: "#fff",
              font: `600 13px ${F.body}`,
              cursor: "pointer",
              whiteSpace: "nowrap",
              opacity: busy === i.id ? 0.6 : 1,
            }}
          >
            {ti.markHandled}
          </button>
        ) : (
          <Chip tone="warn">{ti.focus.open}</Chip>
        );
      },
    },
  ];

  return (
    <>
      <Toolbar>
        <SearchBox label={ti.searchLabel} placeholder={ti.searchPlaceholder} height={40} width={230} value={q} onChange={setQ} />
        <Select
          variant="pill"
          label={ti.show}
          height={40}
          value={focus}
          onChange={(v) => setFocus(v as Focus)}
          options={[
            { value: "all", label: ti.focus.all },
            { value: "open", label: ti.focus.open },
            { value: "handled", label: ti.focus.handled },
          ]}
        />
        {narrowed && <ClearButton onClick={clear} />}
      </Toolbar>
      <DataTable
        minWidth={1180}
        columns={columns}
        rows={pageRows}
        all={rows}
        bulk={bulk}
        rowKey={(i) => i.id}
        empty={{
          icon: ICONS.fleet,
          title: incidents.length === 0 ? ti.emptyTitle : ti.noMatchTitle,
          text: incidents.length === 0 ? ti.emptyText : ti.tryAnother,
          action: narrowed ? <EmptyAction onClick={clear}>{t.clearAll}</EmptyAction> : undefined,
        }}
        footer={<Pagination {...bar} noun={t.nouns.incidents} />}
      />
      <p style={{ margin: "8px 4px 0", fontSize: 12, color: "var(--muted)" }}>{ti.last}</p>
      {open && <PhotosDialog incident={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** An incident's photos, opened on demand (short-lived links). */
function PhotosDialog({ incident, onClose }: { incident: Incident; onClose: () => void }) {
  const ti = useT("fleet").incidents;
  const f = useFormat();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [urls, setUrls] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    ref.current?.showModal();
    let live = true;
    incidentPhotos(incident.id)
      .then((r) => {
        if (!live) return;
        if (r.ok) setUrls(r.urls);
        else setFailed(true);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [incident.id]);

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
            {ti.dialogTitle(ti.kinds[incident.kind] ?? incident.kind, `${f.date(todayIso(new Date(incident.reportedAt)))} ${nlClock(incident.reportedAt)}`)}
          </h2>
          <div style={{ marginTop: 4, fontSize: 13, color: "var(--muted)" }}>
            {[incident.depot, incident.plate ? showPlate(incident.plate) : null, incident.driver, incident.reporter ? ti.teamLeader(incident.reporter) : null].filter(Boolean).join(" · ")}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{ height: 36, padding: "0 14px", borderRadius: 12, border: "1px solid var(--line)", background: "var(--field)", color: "var(--text)", font: `600 14px ${F.body}`, cursor: "pointer" }}
        >
          {ti.close}
        </button>
      </div>
      <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16, maxHeight: "75vh", overflowY: "auto" }}>
        <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{incident.note}</p>
        {failed ? (
          <p style={{ margin: 0, color: "var(--crit)" }}>{ti.photoError}</p>
        ) : !urls ? (
          <p style={{ margin: 0, color: "var(--muted)" }}>{ti.loading}</p>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 12 }}>
            {urls.map((u) => (
              <a key={u} href={u} target="_blank" rel="noopener noreferrer" style={{ display: "block" }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link to a private file */}
                <img src={u} alt="" style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover", borderRadius: 14, background: "var(--field)", display: "block" }} />
              </a>
            ))}
          </div>
        )}
      </div>
    </dialog>
  );
}
