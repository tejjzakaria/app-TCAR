/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { selfieFile } from "@/components/DriverPhoto";
import { notFound } from "next/navigation";
import { addDays, todayIso } from "@/lib/dates";
import { docLabel, docOrder } from "@/lib/documents";
import { may } from "@/lib/access";
import { getFormat, getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/server";
import { pickRaw } from "@/lib/tables/types";
import { docNote, docState } from "../data";
import type { DriverFlag } from "../view";
import type { Charge, LeaveRow, Profile, ProfileData, Shift } from "./view";
import type { VoormanState } from "./voorman-access";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** How many recent shifts the profile loads. */
const SHIFT_LIMIT = 200;
/** How many recent fill-ups the profile loads. */
const FILL_UP_LIMIT = 100;

type One<T> = T | null;
type DepotRow = One<{ city: string; partner: One<{ id: string; name: string }> }>;

/** "07:30" in Dutch time, worked out on the server so it matches on every screen. */
export function clock(ts: string | null): string | null {
  if (!ts) return null;
  return new Date(ts).toLocaleTimeString("en-GB", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit" });
}

const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));

/** Everything the driver profile shows, read as the signed-in user. */
export async function loadDriverProfile(id: string): Promise<ProfileData> {
  if (!UUID.test(id)) notFound();
  const { supabase, user } = await requireUser();
  const today = todayIso();
  const [t, td, f, tn] = await Promise.all([getT("driver"), getT("drivers"), getFormat(), getT("notify")]);
  const canSeePrivate = may(user, "private", 1);
  const see = { contracts: may(user, "contracts"), charges: may(user, "deductions"), leave: may(user, "leave") };

  const PROFILE_SELECT =
    "id, full_name, first_name, name_prefix, last_name, phone, email, licences, licence_automatic_only, status, employment, started_on, left_on, leave_reason, languages, available_days, " +
    "placements(id, depot_id, contract_type, starts_on, ends_on, route, partner_ref, depot:depots(city, partner:partners(id, name))), " +
    "docs:driver_documents(id, doc_type, number_last4, reference, issued_on, expires_on, uploaded, file_path, photos, partner:partners(name)), " +
    "flags:driver_flags(id, kind, source, message, resolved_at, created_at), " +
    "ids:driver_external_ids(id, system, external_id), " +
    "items:driver_items(id, item, size, quantity, issued_on, returned_on, deposit, charged, notes)";
  const readDriver = (select: string) => supabase.from("drivers").select(select).eq("id", id).maybeSingle();
  // Without the archive columns while the database has none yet (migration 20261208190000 not applied).
  const driverQ = readDriver(`${PROFILE_SELECT}, archived_at, archived_reason`).then((res) =>
    res.error && /archived/.test(res.error.message) ? readDriver(PROFILE_SELECT) : res,
  );
  const vehiclesQ = supabase
    .from("vehicle_assignments")
    .select("id, route, starts_on, ends_on, vehicle:vehicles(plate, make, model, vehicle_class), depot:depots(city)")
    .eq("driver_id", id)
    .order("starts_on", { ascending: false });
  const cardsQ = supabase
    .from("fuel_cards")
    .select("id, provider, card_last4, issued_on, returned_on, status, notes, vehicle:vehicles(plate)")
    .eq("driver_id", id)
    .order("issued_on", { ascending: false, nullsFirst: false });
  const shiftsQ = supabase
    .from("shifts")
    .select(
      "id, work_date, route, vehicle_class, starts_at, ends_at, break_minutes, hours, note, source, approved, depot:depots(city, partner:partners(id, name))",
      {
        count: "exact",
      },
    )
    .eq("driver_id", id)
    .order("work_date", { ascending: false })
    .order("starts_at", { ascending: false, nullsFirst: false })
    .limit(SHIFT_LIMIT);

  // Contracts and housing, deductions, leave and private details: each for those allowed to see that area.
  const contractsQ = see.contracts
    ? supabase
        .from("driver_contracts")
        .select("id, number, employer, contract_type, hours_per_week, starts_on, ends_on, notes")
        .eq("driver_id", id)
        .order("number")
    : null;
  const housingQ = see.contracts
    ? supabase
        .from("driver_housing")
        .select("id, location, starts_on, ends_on, weekly_cost, note")
        .eq("driver_id", id)
        .order("starts_on", { ascending: false })
    : null;
  const CHARGE_SELECT =
    "id, kind, occurred_on, amount, description, location, reference, plate, status, recorded_on, settled_on, payments:driver_charge_payments(amount), vehicle:vehicles(id, plate)";
  const readCharges = (select: string) =>
    supabase.from("driver_charges").select(select).eq("driver_id", id).order("occurred_on", { ascending: false, nullsFirst: false });
  // Without the driver's dispute, then without the fine's file and time, then without the pay-by date,
  // while the database has none yet (migrations 20261209040000, 20261209020000 and 20261208220000).
  const chargesQ = see.charges
    ? readCharges(`${CHARGE_SELECT}, due_on, file_path, occurred_at, disputed_at, dispute_reason`)
        .then((res) =>
          res.error && /disputed_at|dispute_reason/.test(res.error.message) ? readCharges(`${CHARGE_SELECT}, due_on, file_path, occurred_at`) : res,
        )
        .then((res) => (res.error && /file_path|occurred_at/.test(res.error.message) ? readCharges(`${CHARGE_SELECT}, due_on`) : res))
        .then((res) => (res.error && /due_on/.test(res.error.message) ? readCharges(CHARGE_SELECT) : res))
    : null;
  const leaveQ = see.leave
    ? supabase
        .from("leave_summary")
        .select("year, kind, entitled_hours, carried_over_hours, adjustment_hours, taken_hours, balance_hours")
        .eq("driver_id", id)
        .order("year", { ascending: false })
    : null;
  const privateQ = canSeePrivate
    ? supabase
        .from("driver_private")
        .select(
          "date_of_birth, nationality, address, postcode, city, country, private_email, bsn_last4, iban_last4, id_type, id_number_last4, id_expires_on, " +
            "work_permit, work_permit_until, emergency_name, emergency_phone, emergency_relation, eu_citizen, rni_registered_on, rni_ends_on",
        )
        .eq("driver_id", id)
        .maybeSingle()
    : null;

  // Placement notes on their own: a database without the column (migration 20261208170000) still shows the profile.
  const notesQ = supabase.from("placements").select("id, note").eq("driver_id", id).not("note", "is", null);

  // Whether the driver has the driver app (null when never invited).
  const appQ = supabase
    .rpc("driver_app_status", { driver: id })
    .maybeSingle<{ invited_at: string; email: string | null; last_sign_in_at: string | null; last_seen_at: string | null }>();

  // The documents the login asks for before the app opens, and those not sent yet.
  // A database without the function (migration 20261208230000) shows no list.
  const docsQ = supabase.rpc("driver_login_docs_state", { driver: id });

  // What can be handed over from the profile: vans and fuel cards, for those who may change the fleet.
  const mayFleet = may(user, "fleet", 2);
  const VAN_SELECT = "id, plate, make, model, status, assignments:vehicle_assignments(starts_on, ends_on, driver:drivers(full_name))";
  // Every van: earlier periods may be with vans that are returned, sold or archived by now.
  const readVans = (select: string) => supabase.from("vehicles").select(select).order("plate");
  const vansQ = mayFleet
    ? readVans(`${VAN_SELECT}, archived_at`).then((res) => (res.error && /archived/.test(res.error.message) ? readVans(VAN_SELECT) : res))
    : null;
  const pickCardsQ = mayFleet
    ? supabase
        .from("fuel_cards")
        .select("id, provider, card_last4, status, driver_id, driver:drivers(full_name)")
    : null;
  // A self-employed driver's company, their own rates and their fill-ups, for those allowed to see them.
  const businessQ = supabase
    .from("driver_business")
    .select("company_name, kvk, vat_number, agency:agencies(name)")
    .eq("driver_id", id)
    .maybeSingle();
  const ratesQ = supabase
    .from("driver_rates")
    .select(
      "id, valid_from, stop_rate, hourly_rate, delivery_normal, delivery_small, collection_normal, collection_small, pickup_normal, pickup_small, commission, note",
    )
    .eq("driver_id", id)
    .order("valid_from", { ascending: false });
  const seeFuel = may(user, "fleet", 1) || may(user, "invoicing", 1);
  const fillUpsQ = seeFuel
    ? supabase
        .from("fuel_transactions")
        .select("id, occurred_on, occurred_at, station, product, volume, amount_excl, amount_incl, card_id, card:fuel_cards(provider, card_last4), vehicle:vehicles(plate)", {
          count: "exact",
        })
        .eq("driver_id", id)
        .order("occurred_on", { ascending: false })
        .order("occurred_at", { ascending: false, nullsFirst: false })
        .limit(FILL_UP_LIMIT)
    : null;
  // Who had which card when (migration 20261208210000); null while the database has no such table yet.
  const cardPeriodsQ = supabase
    .from("fuel_card_assignments")
    .select("id, starts_on, ends_on, card:fuel_cards(id, provider, card_last4, status)")
    .eq("driver_id", id)
    .order("starts_on", { ascending: false });

  // Team leader (voorman): the depots they lead, and every depot to pick from. Started here so it runs
  // with the rest; unavailable while the database has no such table (migration 20261209070000).
  const voormanP = Promise.all([
    supabase.from("driver_role_depots").select("depot_id").eq("driver_id", id),
    supabase.from("depots").select("id, city, sort, partner:partners(name)").order("sort").order("city"),
  ]);

  const [driverRes, vehiclesRes, cardsRes, shiftsRes, contractsRes, housingRes, chargesRes, leaveRes, privateRes, appRes, notesRes, docsRes] =
    await Promise.all([driverQ, vehiclesQ, cardsQ, shiftsQ, contractsQ, housingQ, chargesQ, leaveQ, privateQ, appQ, notesQ, docsQ]);
  const loginDocs = (docsRes.error ? null : docsRes.data) as { asked: string[]; due: string[]; files?: unknown } | null;
  if (driverRes.error) throw new Error(t.loadFailed(driverRes.error.message));
  const r = driverRes.data as unknown as Record<string, unknown> | null;
  if (!r) notFound();
  for (const res of [vehiclesRes, cardsRes, shiftsRes, contractsRes, housingRes, chargesRes, leaveRes, privateRes, appRes]) {
    if (res?.error) throw new Error(t.loadProfileFailed(res.error.message));
  }

  type PlacementRow = {
    id: string;
    depot_id: string;
    contract_type: string;
    starts_on: string;
    ends_on: string | null;
    route: string | null;
    partner_ref: string | null;
    depot: DepotRow;
  };
  type DocRow = {
    id: string;
    doc_type: string;
    number_last4: string | null;
    reference: string | null;
    issued_on: string | null;
    expires_on: string | null;
    uploaded: boolean;
    file_path: string | null;
    photos?: string[] | null;
    partner: One<{ name: string }>;
  };
  type FlagRow = DriverFlag & { resolved_at: string | null; created_at: string };

  const notes = new Map(((notesRes.error ? [] : notesRes.data) ?? []).map((n) => [n.id as string, n.note as string]));
  const placements = ((r.placements ?? []) as PlacementRow[])
    .map((p) => ({
      id: p.id,
      depotId: p.depot_id,
      note: notes.get(p.id) ?? null,
      partnerId: p.depot?.partner?.id ?? null,
      partner: p.depot?.partner?.name ?? "—",
      depot: p.depot?.city ?? "—",
      route: p.route,
      partnerRef: p.partner_ref,
      contract: p.contract_type,
      startsOn: p.starts_on,
      endsOn: p.ends_on,
      state: (p.starts_on > today ? "starting" : p.ends_on && p.ends_on < today ? "ended" : "current") as "starting" | "current" | "ended",
      raw: { ...pickRaw(p, ["contract_type", "starts_on", "ends_on", "route", "partner_ref"]), note: notes.get(p.id) ?? null },
    }))
    .sort((a, b) => Number(a.state === "ended") - Number(b.state === "ended") || b.startsOn.localeCompare(a.startsOn));

  const docs = ((r.docs ?? []) as DocRow[])
    .slice()
    .sort((a, b) => docOrder(a.doc_type) - docOrder(b.doc_type))
    .map((d) => {
      const s = docState(d, today);
      return {
        id: d.id,
        type: docLabel(d.doc_type, d.partner, tn.badge),
        note: docNote(d, s, td, f),
        level: s.level,
        last4: d.number_last4,
        storedType: d.doc_type,
        partner: d.partner?.name ?? null,
        hasFile: Boolean(d.file_path || d.photos?.length),
        raw: pickRaw(d, ["number_last4", "reference", "issued_on", "expires_on", "uploaded"]),
      };
    });

  const flags = ((r.flags ?? []) as FlagRow[])
    .filter((f) => !f.resolved_at)
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.created_at.localeCompare(b.created_at))
    .map(({ id: fid, kind, source, message }) => ({ id: fid, kind, source, message }));
  const checkedFlags = ((r.flags ?? []) as FlagRow[]).length - flags.length;

  type VehicleRow = {
    id: string;
    route: string | null;
    starts_on: string;
    ends_on: string | null;
    vehicle: One<{ plate: string; make: string | null; model: string | null; vehicle_class: string | null }>;
    depot: One<{ city: string }>;
  };
  const vehicles = ((vehiclesRes.data ?? []) as unknown as VehicleRow[]).map((v) => ({
    id: v.id,
    plate: v.vehicle?.plate ?? "—",
    model: [v.vehicle?.make, v.vehicle?.model].filter(Boolean).join(" ") || null,
    vehicleClass: v.vehicle?.vehicle_class ?? null,
    route: v.route,
    depot: v.depot?.city ?? null,
    startsOn: v.starts_on,
    endsOn: v.ends_on,
    current: v.starts_on <= today && (!v.ends_on || v.ends_on >= today),
    raw: pickRaw(v, ["route", "starts_on", "ends_on"]),
  }));

  type CardRow = {
    id: string;
    provider: string | null;
    card_last4: string | null;
    issued_on: string | null;
    returned_on: string | null;
    status: string;
    notes: string | null;
    vehicle: One<{ plate: string }>;
  };
  const fuelCards = ((cardsRes.data ?? []) as unknown as CardRow[]).map((c) => ({
    id: c.id,
    provider: c.provider,
    last4: c.card_last4,
    plate: c.vehicle?.plate ?? null,
    issuedOn: c.issued_on,
    returnedOn: c.returned_on,
    status: c.status,
    raw: pickRaw(c, ["provider", "card_last4", "issued_on", "returned_on", "status", "notes"]),
  }));

  type ItemRow = {
    id: string;
    item: string;
    size: string | null;
    quantity: number;
    issued_on: string | null;
    returned_on: string | null;
    deposit: number | null;
    charged: number | null;
    notes: string | null;
  };
  const items = ((r.items ?? []) as ItemRow[])
    .map((i) => ({
      id: i.id,
      item: i.item,
      size: i.size,
      quantity: i.quantity,
      issuedOn: i.issued_on,
      returnedOn: i.returned_on,
      deposit: i.deposit === null ? null : num(i.deposit),
      charged: i.charged === null ? null : num(i.charged),
      raw: pickRaw(i, ["item", "size", "quantity", "issued_on", "returned_on", "deposit", "charged", "notes"]),
    }))
    .sort((a, b) => Number(!!a.returnedOn) - Number(!!b.returnedOn) || (b.issuedOn ?? "").localeCompare(a.issuedOn ?? ""));

  type ShiftRow = {
    id: string;
    work_date: string;
    route: string | null;
    vehicle_class: string | null;
    starts_at: string | null;
    ends_at: string | null;
    break_minutes: number;
    hours: number | null;
    note: string | null;
    source: string;
    approved: boolean;
    depot: DepotRow;
  };
  const shifts: Shift[] = ((shiftsRes.data ?? []) as unknown as ShiftRow[]).map((s) => ({
    id: s.id,
    date: s.work_date,
    partnerId: s.depot?.partner?.id ?? null,
    partner: s.depot?.partner?.name ?? null,
    depot: s.depot?.city ?? null,
    route: s.route,
    start: clock(s.starts_at),
    end: clock(s.ends_at),
    breakMinutes: s.break_minutes,
    hours: s.hours === null ? null : num(s.hours),
    source: s.source,
    approved: s.approved,
    raw: pickRaw(s, ["work_date", "route", "vehicle_class", "break_minutes", "hours", "note"]),
  }));
  const fourWeeksAgo = addDays(today, -28);
  const recentHours = shifts.filter((s) => s.date >= fourWeeksAgo && s.date <= today).reduce((t, s) => t + (s.hours ?? 0), 0);

  let money: Profile["money"] = null;
  if (see.contracts || see.charges || see.leave) {
    type ChargeRow = {
      id: string;
      kind: string;
      occurred_on: string | null;
      amount: number;
      description: string | null;
      location: string | null;
      reference: string | null;
      plate: string | null;
      status: string;
      recorded_on: string | null;
      settled_on: string | null;
      due_on?: string | null;
      file_path?: string | null;
      occurred_at?: string | null;
      disputed_at?: string | null;
      dispute_reason?: string | null;
      payments: { amount: number }[];
      vehicle: One<{ id: string; plate: string }>;
    };
    const chargeRows = (chargesRes?.data ?? []) as unknown as ChargeRow[];
    // Who had the van on the fine's day, from the van history (only for those who may see the fleet).
    const norm = (plate: string) => plate.replace(/[^0-9a-z]/gi, "").toUpperCase();
    const dated = chargeRows.filter((c) => c.occurred_on && (c.vehicle || c.plate));
    const vanOnDay = new Map<string, Charge["van"]>();
    if (dated.length && may(user, "fleet", 1)) {
      const { data: fleet } = await supabase.from("vehicles").select("id, plate");
      const byPlate = new Map(((fleet ?? []) as { id: string; plate: string }[]).map((v) => [norm(v.plate), v.id]));
      const vanOf = (c: ChargeRow) => c.vehicle?.id ?? (c.plate ? byPlate.get(norm(c.plate)) : undefined) ?? null;
      const ids = [...new Set(dated.map(vanOf).filter((v): v is string => !!v))];
      const { data: periods } = ids.length
        ? await supabase
            .from("vehicle_assignments")
            .select("vehicle_id, driver_id, starts_on, ends_on, driver:drivers(full_name)")
            .in("vehicle_id", ids)
        : { data: [] };
      type P = { vehicle_id: string; driver_id: string | null; starts_on: string; ends_on: string | null; driver: One<{ full_name: string }> };
      for (const c of dated) {
        const van = vanOf(c);
        const day = c.occurred_on!;
        const had = van
          ? ((periods ?? []) as unknown as P[]).find((p) => p.vehicle_id === van && p.starts_on <= day && (!p.ends_on || p.ends_on >= day))
          : undefined;
        vanOnDay.set(
          c.id,
          !van
            ? { state: "unknown" }
            : !had
              ? { state: "nobody" }
              : had.driver_id === id
                ? { state: "this" }
                : { state: "other", who: had.driver?.full_name ?? null },
        );
      }
    }
    const charges: Charge[] = chargeRows.map((c) => {
      const amount = num(c.amount);
      const paid = (c.payments ?? []).reduce((t, p) => t + num(p.amount), 0);
      const closed = c.status === "Settled" || c.status === "Waived";
      return {
        id: c.id,
        kind: c.kind,
        occurredOn: c.occurred_on,
        amount,
        paid,
        open: closed ? 0 : Math.max(0, Math.round((amount - paid) * 100) / 100),
        status: c.status,
        description: c.description,
        location: c.location,
        plate: c.plate ?? c.vehicle?.plate ?? null,
        reference: c.reference,
        recordedOn: c.recorded_on,
        settledOn: c.settled_on,
        dueOn: c.due_on ?? null,
        occurredAt: c.occurred_at ? c.occurred_at.slice(0, 5) : null,
        hasFile: !!c.file_path,
        dispute: c.disputed_at ? { at: c.disputed_at, reason: c.dispute_reason ?? "" } : null,
        van: vanOnDay.get(c.id) ?? null,
        raw: pickRaw(c, [
          "kind",
          "occurred_on",
          "amount",
          "description",
          "location",
          "reference",
          "plate",
          "status",
          "recorded_on",
          "settled_on",
          "due_on",
        ]),
      };
    });
    type LeaveDbRow = {
      year: number;
      kind: "Holiday" | "ATV";
      entitled_hours: number;
      carried_over_hours: number;
      adjustment_hours: number;
      taken_hours: number;
      balance_hours: number;
    };
    const leave: LeaveRow[] = ((leaveRes?.data ?? []) as unknown as LeaveDbRow[]).map((l) => ({
      year: l.year,
      kind: l.kind,
      entitled: num(l.entitled_hours),
      carried: num(l.carried_over_hours),
      adjustment: num(l.adjustment_hours),
      taken: num(l.taken_hours),
      balance: num(l.balance_hours),
    }));
    type ContractRow = {
      id: string;
      number: number;
      employer: string;
      contract_type: string;
      hours_per_week: number | null;
      starts_on: string;
      ends_on: string | null;
      notes: string | null;
    };
    type HousingRow = {
      id: string;
      location: string;
      starts_on: string | null;
      ends_on: string | null;
      weekly_cost: number | null;
      note: string | null;
    };
    money = {
      contracts: ((contractsRes?.data ?? []) as unknown as ContractRow[]).map((c) => ({
        id: c.id,
        number: c.number,
        employer: c.employer,
        type: c.contract_type,
        hoursPerWeek: c.hours_per_week === null ? null : num(c.hours_per_week),
        startsOn: c.starts_on,
        endsOn: c.ends_on,
        current: c.starts_on <= today && (!c.ends_on || c.ends_on >= today),
        raw: pickRaw(c, ["employer", "contract_type", "hours_per_week", "starts_on", "ends_on", "notes"]),
      })),
      housing: ((housingRes?.data ?? []) as unknown as HousingRow[]).map((h) => ({
        id: h.id,
        location: h.location,
        startsOn: h.starts_on,
        endsOn: h.ends_on,
        weeklyCost: h.weekly_cost === null ? null : num(h.weekly_cost),
        raw: pickRaw(h, ["location", "starts_on", "ends_on", "weekly_cost", "note"]),
      })),
      charges,
      leave,
      see,
    };
  }

  type PrivateRow = Record<string, string | boolean | null>;
  const p = (privateRes?.data ?? null) as PrivateRow | null;
  const s = (k: string) => (p?.[k] as string | null) ?? null;
  const priv: Profile["private"] = p
    ? {
        dateOfBirth: s("date_of_birth"),
        nationality: s("nationality"),
        euCitizen: (p.eu_citizen as boolean | null) ?? null,
        address: [s("address"), [s("postcode"), s("city")].filter(Boolean).join(" "), s("country")].filter(Boolean).join(", ") || null,
        privateEmail: s("private_email"),
        bsnLast4: s("bsn_last4"),
        ibanLast4: s("iban_last4"),
        idType: s("id_type"),
        idLast4: s("id_number_last4"),
        idExpiresOn: s("id_expires_on"),
        workPermit: s("work_permit"),
        workPermitUntil: s("work_permit_until"),
        emergency:
          [s("emergency_name"), s("emergency_relation") && `(${s("emergency_relation")})`, s("emergency_phone")]
            .filter(Boolean)
            .join(" ") || null,
        rni: s("rni_registered_on") ? { from: s("rni_registered_on")!, until: s("rni_ends_on") } : null,
      }
    : null;

  type VanPickRow = {
    id: string;
    plate: string;
    make: string | null;
    model: string | null;
    status: string;
    archived_at?: string | null;
    assignments: { starts_on: string; ends_on: string | null; driver: One<{ full_name: string }> }[];
  };
  type CardPickRow = {
    id: string;
    provider: string | null;
    card_last4: string | null;
    status: string;
    driver_id: string | null;
    driver: One<{ full_name: string }>;
  };
  const [vansRes, pickCardsRes, cardPeriodsRes, businessRes, ratesRes, fillUpsRes] = await Promise.all([
    vansQ,
    pickCardsQ,
    cardPeriodsQ,
    businessQ,
    ratesQ,
    fillUpsQ,
  ]);
  const cardLabel = (c: { provider: string | null; card_last4: string | null }) =>
    `${c.provider ?? t.vehicles.fuelCard}${c.card_last4 ? ` ···· ${c.card_last4}` : ""}`;
  const pick: ProfileData["pick"] = mayFleet
    ? {
        vans: ((vansRes?.data ?? []) as unknown as VanPickRow[])
          .map((v) => ({
            id: v.id,
            plate: v.plate,
            model: [v.make, v.model].filter(Boolean).join(" ") || null,
            inUse: !v.archived_at && v.status !== "Returned" && v.status !== "Sold",
            holder:
              v.assignments.find((a) => a.starts_on <= today && (!a.ends_on || a.ends_on >= today))?.driver?.full_name ?? null,
          }))
          .sort((a, b) => Number(!!a.holder) - Number(!!b.holder) || a.plate.localeCompare(b.plate)),
        cards: ((pickCardsRes?.data ?? []) as unknown as CardPickRow[])
          .map((c) => ({
            id: c.id,
            name: cardLabel(c),
            returned: c.status === "Returned",
            driverId: c.driver_id,
            holder: c.driver?.full_name ?? null,
          }))
          .sort((a, b) => Number(!!a.holder) - Number(!!b.holder) || a.name.localeCompare(b.name)),
      }
    : null;

  type CardPeriodRow = {
    id: string;
    starts_on: string;
    ends_on: string | null;
    card: One<{ id: string; provider: string | null; card_last4: string | null; status: string }>;
  };
  const cardPeriods = cardPeriodsRes.error
    ? null
    : ((cardPeriodsRes.data ?? []) as unknown as CardPeriodRow[]).map((c) => ({
        id: c.id,
        cardId: c.card?.id ?? null,
        name: c.card ? cardLabel(c.card) : "—",
        startsOn: c.starts_on,
        endsOn: c.ends_on,
        current: c.starts_on <= today && (!c.ends_on || c.ends_on >= today),
        raw: pickRaw(c, ["starts_on", "ends_on"]),
      }));

  const covers = (from: string, to: string | null, day: string) => from <= day && (!to || to >= day);
  type BusinessRow = { company_name: string; kvk: string | null; vat_number: string | null; agency: One<{ name: string }> };
  const b = businessRes.error ? null : (businessRes.data as unknown as BusinessRow | null);
  const business = b ? { company: b.company_name, kvk: b.kvk, vat: b.vat_number, agency: b.agency?.name ?? null } : null;
  const niwoRow = ((r.docs ?? []) as DocRow[]).find((d) => d.doc_type === "NIWO certificate");
  const niwo = niwoRow ? { last4: niwoRow.number_last4, expiresOn: niwoRow.expires_on } : null;

  type RateRow = {
    id: string;
    valid_from: string;
    stop_rate: number | null;
    hourly_rate: number | null;
    delivery_normal: number | null;
    delivery_small: number | null;
    collection_normal: number | null;
    collection_small: number | null;
    pickup_normal: number | null;
    pickup_small: number | null;
    commission: number | null;
    note: string | null;
  };
  const n = (v: number | null) => (v === null ? null : Number(v));
  const rates = ratesRes.error
    ? null
    : ((ratesRes.data ?? []) as unknown as RateRow[]).map((x) => ({
        id: x.id,
        validFrom: x.valid_from,
        current: false,
        stop: n(x.stop_rate),
        hourly: n(x.hourly_rate),
        deliveryNormal: n(x.delivery_normal),
        deliverySmall: n(x.delivery_small),
        collectionNormal: n(x.collection_normal),
        collectionSmall: n(x.collection_small),
        pickupNormal: n(x.pickup_normal),
        pickupSmall: n(x.pickup_small),
        commission: n(x.commission),
        note: x.note,
      }));
  // The rates that apply today: the latest from today or before.
  const nowRate = rates?.find((x) => x.validFrom <= today);
  if (nowRate) nowRate.current = true;

  type FillUpRow = {
    id: string;
    occurred_on: string;
    occurred_at: string | null;
    station: string | null;
    product: string | null;
    volume: number | null;
    amount_excl: number;
    amount_incl: number | null;
    card_id: string | null;
    card: One<{ provider: string | null; card_last4: string | null }>;
    vehicle: One<{ plate: string }>;
  };
  // Each fill-up against the history: did the driver have that card, and that van, on the day?
  const fillUps =
    !fillUpsRes || fillUpsRes.error
      ? null
      : ((fillUpsRes.data ?? []) as unknown as FillUpRow[]).map((x) => {
          const plate = x.vehicle?.plate ?? null;
          return {
            id: x.id,
            on: x.occurred_on,
            at: x.occurred_at ? x.occurred_at.slice(0, 5) : null,
            station: x.station,
            product: x.product,
            volume: x.volume === null ? null : Number(x.volume),
            amount: Number(x.amount_incl ?? x.amount_excl),
            card: x.card ? cardLabel(x.card) : null,
            plate,
            cardHeld:
              cardPeriods && x.card_id
                ? cardPeriods.some((c) => c.cardId === x.card_id && covers(c.startsOn, c.endsOn, x.occurred_on))
                : null,
            vanHeld: plate ? vehicles.some((v) => v.plate === plate && covers(v.startsOn, v.endsOn, x.occurred_on)) : null,
          };
        });

  const profile: Profile = {
    id: r.id as string,
    name: r.full_name as string,
    photo: selfieFile((r.docs ?? []) as DocRow[]),
    phone: (r.phone as string | null) ?? null,
    email: (r.email as string | null) ?? null,
    status: r.status as Profile["status"],
    employment: r.employment as string,
    archivedAt: (r.archived_at as string | null | undefined) ?? null,
    archivedReason: (r.archived_reason as string | null | undefined) ?? null,
    licences: r.licences as string,
    automaticOnly: r.licence_automatic_only as boolean,
    startedOn: (r.started_on as string | null) ?? null,
    leftOn: (r.left_on as string | null) ?? null,
    leaveReason: (r.leave_reason as string | null) ?? null,
    languages: (r.languages as string | null) ?? null,
    availableDays: ((r.available_days ?? []) as number[]).slice().sort(),
    externalIds: ((r.ids ?? []) as { id: string; system: string; external_id: string }[])
      .map((x) => ({ rowId: x.id, system: x.system, id: x.external_id, raw: pickRaw(x, ["external_id"]) }))
      .sort((a, b) => a.system.localeCompare(b.system)),
    placements,
    docs,
    flags,
    checkedFlags,
    vehicles,
    fuelCards,
    cardPeriods,
    fillUps,
    fillUpTotal: fillUpsRes?.count ?? fillUps?.length ?? 0,
    business,
    niwo,
    rates,
    items,
    shifts,
    shiftTotal: shiftsRes.count ?? shifts.length,
    recentHours,
    money,
    private: priv,
    raw: pickRaw(r, [
      "first_name",
      "name_prefix",
      "last_name",
      "phone",
      "email",
      "licences",
      "licence_automatic_only",
      "languages",
      "status",
      "employment",
      "started_on",
      "left_on",
      "leave_reason",
    ]),
  };

  const [roleRes, depotsRes] = await voormanP;
  const voorman: VoormanState =
    roleRes.error || depotsRes.error
      ? null
      : {
          depots: (roleRes.data ?? []).map((r) => r.depot_id as string),
          options: ((depotsRes.data ?? []) as unknown as { id: string; city: string; partner: One<{ name: string }> }[])
            .map((d) => ({ id: d.id, city: d.city, partner: d.partner?.name ?? "" }))
            .sort((a, b) => a.partner.localeCompare(b.partner) || 0),
        };

  return {
    profile,
    canSeePrivate,
    canResolveFlags: may(user, "drivers", 3),
    voorman,
    canEditDrivers: may(user, "drivers", 2),
    pick,
    app: appRes.data
      ? {
          invitedAt: appRes.data.invited_at,
          email: appRes.data.email,
          lastSignInAt: appRes.data.last_seen_at ?? appRes.data.last_sign_in_at,
          docsAsked: loginDocs?.asked ?? [],
          docsDue: loginDocs?.due ?? [],
          // The documents the driver may send from files; none (camera only) before migration 20261209010000.
          photoFiles: Array.isArray(loginDocs?.files) ? (loginDocs.files as string[]) : [],
        }
      : null,
    today,
  };
}
