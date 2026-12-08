"use server";
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { NOTIFS, type NotifKey } from "@/app/(app)/settings/config";
import { addDays, eur, mondayOf, todayIso } from "@/lib/dates";
import { getFormat, getT } from "@/lib/i18n/server";
import type { AppNotification, NotificationKind, ShellData } from "@/lib/notifications";
import { may, type AreaKey, type Level } from "@/lib/access";
import { loadCoverage } from "@/lib/planning/coverage";
import { requireUser } from "@/lib/supabase/server";
import { showPlate } from "@/lib/van-check";

/** Who gets which kind: people who can act on it (full access gets all). Two-step resets: full access only. */
const FOR: Record<Exclude<NotificationKind, "mfaReset">, [AreaKey, Level]> = {
  doc: ["documents", 2],
  application: ["applications", 2],
  shift: ["planning", 2],
  invoice: ["invoicing", 2],
  flags: ["drivers", 3],
  sick: ["planning", 2],
  docSent: ["documents", 2],
  vanCheck: ["fleet", 2],
  leave: ["planning", 2],
  swap: ["planning", 2],
  fineDispute: ["deductions", 2],
};
/** The Settings → Notifications switch that turns a kind off. */
const PREF: Partial<Record<NotificationKind, NotifKey>> = {
  doc: "doc_expiry",
  application: "new_applications",
  shift: "unfilled_shifts",
  invoice: "overdue_invoices",
};

const MAX = 60;
/** Expired documents stay listed this long; expiring ones show from 30 days ahead. */
const EXPIRED_DAYS = 60;
const EXPIRY_WINDOW = 30;

const at = (iso: string) => `${iso}T07:00:00Z`;
const one = <T>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

/** The signed-in person and their notifications, built from live data. */
export async function shellContext(): Promise<ShellData> {
  const [{ supabase, user }, t, f, common] = await Promise.all([requireUser(), getT("notify"), getFormat(), getT("common")]);
  const today = todayIso();
  const now = new Date().toISOString();

  const { data: prefRows } = await supabase.from("notification_prefs").select("key, enabled").eq("user_id", user.id);
  const prefs = new Map((prefRows ?? []).map((r) => [r.key as string, r.enabled as boolean]));
  const wants = (k: NotificationKind) => {
    if (k === "mfaReset") return user.fullAccess;
    if (!may(user, ...FOR[k])) return false;
    const p = PREF[k];
    return !p || (prefs.get(p) ?? NOTIFS.find((n) => n.key === p)?.def ?? true);
  };

  const skip = Promise.resolve({ data: null, error: null, count: null });
  const [docs, apps, roster, requests, invoices, flags, sick, leaveAsks, swapAsks, docSent, vanChecks, resets, disputes] = await Promise.all([
    wants("doc")
      ? supabase
          .from("driver_documents")
          .select("id, doc_type, expires_on, driver_id, driver:drivers(full_name), partner:partners(name)")
          .eq("uploaded", true)
          .gte("expires_on", addDays(today, -EXPIRED_DAYS))
          .lte("expires_on", addDays(today, EXPIRY_WINDOW))
          .order("expires_on")
          .limit(MAX)
      : skip,
    wants("application")
      ? supabase
          .from("applications")
          .select("id, full_name, source, created_at")
          .eq("state", "new")
          .order("created_at", { ascending: false })
          .limit(30)
      : skip,
    // Planned against needed drivers for today and the next two days (the Planning board).
    wants("shift")
      ? Promise.all([
          loadCoverage(supabase, today, addDays(today, 2)),
          supabase.from("depots").select("id, city, partner:partners(name)"),
        ]).catch(() => null)
      : null,
    wants("shift")
      ? supabase
          .from("partner_requests")
          .select("id, starts_on, needed, filled, depot:depots(city, partner:partners(name))")
          .gte("starts_on", today)
          .lte("starts_on", addDays(today, 7))
      : skip,
    wants("invoice")
      ? supabase
          .from("invoices")
          .select("id, number, amount, due_on, partner:partners(name)")
          .eq("status", "sent")
          .is("paid_on", null)
          .lt("due_on", today)
          .order("due_on")
          .limit(30)
      : skip,
    wants("flags")
      ? supabase
          .from("driver_flags")
          .select("created_at", { count: "exact" })
          .is("resolved_at", null)
          .order("created_at", { ascending: false })
          .limit(1)
      : skip,
    // Sick reports from the driver app the planner has not handled yet (last two weeks).
    wants("sick")
      ? supabase
          .from("sick_reports")
          .select("id, driver_id, starts_on, back, callback, released, created_at, driver:drivers(full_name)")
          .is("withdrawn_at", null)
          .is("handled_at", null)
          .gte("created_at", addDays(today, -14))
          .order("created_at", { ascending: false })
          .limit(30)
      : skip,
    // Leave the driver asked for in the app, not decided yet.
    wants("leave")
      ? supabase
          .from("leave_requests")
          .select("id, kind, starts_on, ends_on, created_at, driver:drivers!leave_requests_driver_id_fkey(full_name)")
          .eq("status", "pending")
          .order("created_at", { ascending: false })
          .limit(30)
      : skip,
    // Shift swaps a colleague accepted, waiting for the planner.
    wants("swap")
      ? supabase
          .from("shift_swaps")
          .select("id, shift, answered_at, from:drivers!shift_swaps_from_driver_fkey(full_name), to:drivers!shift_swaps_to_driver_fkey(full_name)")
          .eq("status", "accepted")
          .order("answered_at", { ascending: false })
          .limit(30)
      : skip,
    // Documents drivers photographed in the app, waiting for review.
    wants("docSent")
      ? supabase
          .from("document_submissions")
          .select("id, doc_type, submitted_at, driver:drivers(full_name), partner:partners(name)")
          .eq("status", "pending")
          .order("submitted_at", { ascending: false })
          .limit(30)
      : skip,
    // Van checks with new damage or not the planned van, not followed up yet (last two weeks).
    wants("vanCheck")
      ? supabase
          .from("van_checks")
          .select(
            "id, plate, matched, damage, damage_note, started_at, completed_at, driver:drivers(full_name), planned:vehicles!van_checks_planned_vehicle_id_fkey(plate)",
          )
          .is("handled_at", null)
          .or("damage.is.true,matched.is.false")
          .gte("day", addDays(today, -14))
          .order("started_at", { ascending: false })
          .limit(30)
      : skip,
    wants("mfaReset")
      ? supabase
          .from("team_members")
          .select("id, full_name, mfa_reset_requested_at")
          .eq("active", true)
          .not("mfa_reset_requested_at", "is", null)
          .order("mfa_reset_requested_at", { ascending: false })
          .limit(20)
      : skip,
    // Fines a driver disputed in the app, still Disputed (empty until migration 20261209040000: the error is ignored).
    wants("fineDispute")
      ? supabase
          .from("driver_charges")
          .select("id, driver_id, kind, amount, reference, disputed_at, dispute_reason, driver:drivers(full_name)")
          .eq("status", "Disputed")
          .not("disputed_at", "is", null)
          .order("disputed_at", { ascending: false })
          .limit(30)
      : skip,
  ]);

  const list: Omit<AppNotification, "read">[] = [];

  for (const d of (docs.data ?? []) as unknown as {
    id: string;
    doc_type: string;
    expires_on: string;
    driver_id: string;
    driver: { full_name: string } | null;
    partner: { name: string } | null;
  }[]) {
    const days = Math.round((Date.parse(d.expires_on) - Date.parse(today)) / 86_400_000);
    const type = d.partner ? t.badge(d.partner.name) : d.doc_type;
    list.push({
      key: `doc:${d.id}:${d.expires_on}`,
      kind: "doc",
      title: days < 0 ? t.docExpired(type) : days === 0 ? t.docExpiresToday(type) : t.docExpiresIn(type, days),
      body: t.docBody(one(d.driver)?.full_name ?? common.aDriver, days < 0, f.date(d.expires_on)),
      href: `/drivers/${d.driver_id}`,
      at: at(days < 0 ? d.expires_on : addDays(d.expires_on, -EXPIRY_WINDOW)),
      tone: days < 0 ? "crit" : days <= 7 ? "warn" : "info",
    });
  }

  for (const a of (apps.data ?? []) as { id: string; full_name: string; source: string; created_at: string }[]) {
    list.push({
      key: `app:${a.id}`,
      kind: "application",
      title: t.newApplication,
      body: t.via(a.full_name, a.source),
      href: "/applications",
      at: a.created_at,
      tone: "info",
    });
  }

  type DepotRef = { city: string; partner: { name: string } | null } | null;
  const where = (dep: DepotRef | DepotRef[]) => {
    const d = one(dep);
    return d ? `${one(d.partner)?.name ?? ""} ${d.city}`.trim() : t.aDepot;
  };
  const [cover, depotList] = roster ?? [[], { data: null }];
  const depotRef = new Map(((depotList.data ?? []) as unknown as ({ id: string } & NonNullable<DepotRef>)[]).map((d) => [d.id, d]));
  for (const r of cover) {
    const open = r.needed - r.planned;
    if (open <= 0) continue;
    list.push({
      key: `shift:${r.depotId}:${r.day}`,
      kind: "shift",
      title: t.shiftsOpen(open, where(depotRef.get(r.depotId) ?? null)),
      body: t.shiftsBody(f.weekdayDay(r.day), r.planned, r.needed),
      href: `/planning?week=${mondayOf(r.day)}`,
      at: at(addDays(r.day, -2)),
      tone: r.day === today ? "crit" : "warn",
    });
  }
  for (const r of (requests.data ?? []) as unknown as {
    id: string;
    starts_on: string;
    needed: number;
    filled: number;
    depot: DepotRef;
  }[]) {
    const open = r.needed - r.filled;
    if (open <= 0) continue;
    list.push({
      key: `req:${r.id}`,
      kind: "shift",
      title: t.driversNeeded(where(r.depot), open),
      body: t.requestBody(f.weekdayDay(r.starts_on), r.filled, r.needed),
      href: "/placements",
      at: at(addDays(r.starts_on, -7)),
      tone: "warn",
    });
  }

  for (const i of (invoices.data ?? []) as unknown as {
    id: string;
    number: string;
    amount: number;
    due_on: string;
    partner: { name: string } | null;
  }[]) {
    list.push({
      key: `inv:${i.id}`,
      kind: "invoice",
      title: t.invoiceOverdue(i.number),
      body: t.invoiceBody(one(i.partner)?.name ?? t.partner, eur(Number(i.amount)), f.date(i.due_on)),
      href: "/invoicing",
      at: at(addDays(i.due_on, 1)),
      tone: "crit",
    });
  }

  const latestFlag = (flags.data as { created_at: string }[] | null)?.[0]?.created_at;
  if (flags.count && latestFlag) {
    list.push({
      key: `flags:${latestFlag}`,
      kind: "flags",
      title: t.flags(flags.count),
      body: t.flagsBody,
      href: "/drivers",
      at: latestFlag,
      tone: "warn",
    });
  }

  for (const r of (sick.data ?? []) as unknown as {
    id: string;
    starts_on: string;
    back: string;
    callback: boolean;
    released: string[] | null;
    created_at: string;
    driver: { full_name: string } | null;
  }[]) {
    const name = one(r.driver)?.full_name ?? common.aDriver;
    list.push({
      key: `sick:${r.id}`,
      kind: "sick",
      title: t.sick(name),
      body: t.sickBody(f.weekdayDay(r.starts_on), t.sickBack[r.back] ?? r.back, r.released?.length ?? 0, r.callback),
      href: `/planning?week=${mondayOf(r.starts_on)}`,
      at: r.created_at,
      tone: r.starts_on <= addDays(today, 1) ? "crit" : "warn",
    });
  }

  for (const r of (leaveAsks.data ?? []) as unknown as {
    id: string;
    kind: string;
    starts_on: string;
    ends_on: string;
    created_at: string;
    driver: { full_name: string } | null;
  }[]) {
    const range = r.starts_on === r.ends_on ? f.weekdayDay(r.starts_on) : `${f.weekdayDay(r.starts_on)} – ${f.weekdayDay(r.ends_on)}`;
    list.push({
      key: `leave:${r.id}`,
      kind: "leave",
      title: t.leaveAsk(one(r.driver)?.full_name ?? common.aDriver),
      body: t.leaveAskBody(t.leaveKind[r.kind] ?? r.kind, range),
      href: `/planning?week=${mondayOf(r.starts_on)}`,
      at: r.created_at,
      tone: "info",
    });
  }

  // Team members who can no longer get codes and asked for a reset.
  for (const r of (resets.data ?? []) as { id: string; full_name: string; mfa_reset_requested_at: string }[]) {
    list.push({
      key: `mfaReset:${r.id}:${r.mfa_reset_requested_at}`,
      kind: "mfaReset",
      title: t.mfaReset,
      body: t.mfaResetBody(r.full_name),
      href: "/settings",
      at: r.mfa_reset_requested_at,
      tone: "warn",
    });
  }

  for (const w of (swapAsks.data ?? []) as unknown as {
    id: string;
    shift: { day: string; starts_at: string | null; ends_at: string | null; depot: string | null };
    answered_at: string | null;
    from: { full_name: string } | null;
    to: { full_name: string } | null;
  }[]) {
    const time = w.shift.starts_at && w.shift.ends_at ? `${w.shift.starts_at}–${w.shift.ends_at}` : null;
    list.push({
      key: `swap:${w.id}`,
      kind: "swap",
      title: t.swapAsk(one(w.from)?.full_name ?? common.aDriver, one(w.to)?.full_name ?? common.aDriver),
      body: [f.weekdayDay(w.shift.day), time, w.shift.depot].filter(Boolean).join(" · "),
      href: `/planning?week=${mondayOf(w.shift.day)}`,
      at: w.answered_at ?? now,
      tone: "info",
    });
  }

  for (const s of (docSent.data ?? []) as unknown as {
    id: string;
    doc_type: string;
    submitted_at: string;
    driver: { full_name: string } | null;
    partner: { name: string } | null;
  }[]) {
    const partner = one(s.partner);
    list.push({
      key: `docsub:${s.id}`,
      kind: "docSent",
      title: t.docSent(partner ? t.badge(partner.name) : s.doc_type),
      body: t.docSentBody(one(s.driver)?.full_name ?? common.aDriver),
      href: "/documents?review=1",
      at: s.submitted_at,
      tone: "info",
    });
  }

  for (const c of (vanChecks.data ?? []) as unknown as {
    id: string;
    plate: string;
    matched: boolean;
    damage: boolean | null;
    damage_note: string | null;
    started_at: string;
    completed_at: string | null;
    driver: { full_name: string } | null;
    planned: { plate: string } | null;
  }[]) {
    const name = one(c.driver)?.full_name ?? common.aDriver;
    const planned = one(c.planned)?.plate ?? null;
    const plate = showPlate(c.plate);
    list.push(
      c.damage
        ? {
            // A new key once damage is reported, so it shows as unread even if the wrong-van alert was read.
            key: `van:${c.id}:damage`,
            kind: "vanCheck",
            title: t.vanDamage(plate),
            body: t.vanDamageBody(name, c.damage_note),
            href: "/fleet?tab=checks&focus=action",
            at: c.completed_at ?? c.started_at,
            tone: "crit",
          }
        : {
            key: `van:${c.id}:other`,
            kind: "vanCheck",
            title: t.vanOther(plate),
            body: t.vanOtherBody(name, planned ? showPlate(planned) : null),
            href: "/fleet?tab=checks&focus=action",
            at: c.started_at,
            tone: "warn",
          },
    );
  }

  for (const c of (disputes.error ? [] : (disputes.data ?? [])) as unknown as {
    id: string;
    driver_id: string;
    kind: string;
    amount: number | string;
    reference: string | null;
    disputed_at: string;
    dispute_reason: string | null;
    driver: { full_name: string } | null;
  }[]) {
    list.push({
      key: `dispute:${c.id}:${c.disputed_at}`,
      kind: "fineDispute",
      title: t.fineDispute(one(c.driver)?.full_name ?? common.aDriver, eur(Number(c.amount), 2)),
      body: c.dispute_reason ?? c.reference ?? c.kind,
      href: `/drivers/${c.driver_id}?tab=fines`,
      at: c.disputed_at,
      tone: "warn",
    });
  }

  // Newest first; nothing dated in the future.
  list.forEach((n) => n.at > now && (n.at = now));
  list.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const shown = list.slice(0, MAX);

  let readKeys = new Set<string>();
  let canMarkRead = true;
  if (shown.length) {
    const { data, error } = await supabase
      .from("notification_reads")
      .select("key")
      .in(
        "key",
        shown.map((n) => n.key),
      );
    if (error) canMarkRead = false;
    else readKeys = new Set(data.map((r) => r.key as string));
  }

  return {
    user: { name: user.name, initials: user.initials, email: user.email, fullAccess: user.fullAccess, access: user.access },
    notifications: shown.map((n) => ({ ...n, read: readKeys.has(n.key) })),
    canMarkRead,
  };
}

/** Marks notifications as read (or unread again) for the signed-in person. */
export async function setNotificationsRead(keys: string[], read = true): Promise<{ ok: boolean }> {
  const clean = [...new Set(keys)].filter((k) => typeof k === "string" && k.length > 0 && k.length <= 200).slice(0, 200);
  if (!clean.length) return { ok: true };
  const { supabase, user } = await requireUser();
  const { error } = read
    ? await supabase.from("notification_reads").upsert(
        clean.map((key) => ({ user_id: user.id, key })),
        { onConflict: "user_id,key", ignoreDuplicates: true },
      )
    : await supabase.from("notification_reads").delete().eq("user_id", user.id).in("key", clean);
  return { ok: !error };
}
