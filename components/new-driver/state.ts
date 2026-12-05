/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type { QuickAddContext } from "@/app/(app)/drivers/quick-add";
import {
  EMPTY_PRIVATE,
  SYSTEMS,
  type ContractInput,
  type DocInput,
  type NewDriverInput,
  type PlacementInput,
  type PrivateInput,
  type SystemName,
} from "@/lib/new-driver";
import type { Messages } from "@/lib/i18n/messages";
import { isBsn, isEmail, isIban } from "@/lib/validate";

/** The New driver dialog's form, step by step. */

export type Person = {
  firstName: string;
  prefix: string;
  lastName: string;
  phone: string;
  email: string;
  languages: string[];
  otherLanguages: string;
  licences: string[];
  automaticOnly: boolean;
};

export type Work = {
  status: "Available" | "Starting";
  startedOn: string;
  /** ISO weekdays as strings, "1" = Monday. */
  availableDays: string[];
  placements: PlacementInput[];
  externalIds: Record<SystemName, string>;
  addContract: boolean;
  contract: ContractInput;
};

export type FormState = { person: Person; work: Work; docs: DocInput[]; priv: PrivateInput };

export const EMPTY_FORM: FormState = {
  person: {
    firstName: "",
    prefix: "",
    lastName: "",
    phone: "",
    email: "",
    languages: [],
    otherLanguages: "",
    licences: ["B"],
    automaticOnly: false,
  },
  work: {
    status: "Available",
    startedOn: "",
    availableDays: [],
    placements: [],
    externalIds: Object.fromEntries(SYSTEMS.map((s) => [s, ""])) as Record<SystemName, string>,
    addContract: false,
    contract: { employer: "Team Cargo", type: "Fixed-term", hoursPerWeek: "", startsOn: "", endsOn: "" },
  },
  docs: [],
  priv: EMPTY_PRIVATE,
};

export type StepKey = "docs" | "person" | "work" | "private" | "review";
/** The steps in order; their names are in the newDriver messages (`steps.<key>`). */
export const STEPS: { key: StepKey; hrOnly?: boolean }[] = [
  { key: "docs" },
  { key: "person" },
  { key: "work" },
  { key: "private", hrOnly: true },
  { key: "review" },
];

export type Errors = Record<string, string>;

/** Problems per field, keyed like "person.firstName" or "work.placements.<key>.depotId". */
export function validate(form: FormState, ctx: QuickAddContext | null, t: Messages<"newDriver">["invalid"]): Errors {
  const e: Errors = {};
  const { person: p, work: w, priv: v } = form;
  if (!p.firstName.trim()) e["person.firstName"] = t.firstName;
  if (!p.lastName.trim()) e["person.lastName"] = t.lastName;
  if (p.email.trim() && !isEmail(p.email)) e["person.email"] = t.email;

  for (const pl of w.placements) if (!pl.depotId) e[`work.placements.${pl.key}.depotId`] = t.depot;
  if (w.addContract && ctx?.canSavePrivate) {
    const c = w.contract;
    if (!c.employer.trim()) e["work.contract.employer"] = t.employer;
    if (!c.startsOn) e["work.contract.startsOn"] = t.startsOn;
    if (c.endsOn && c.startsOn && c.endsOn < c.startsOn) e["work.contract.endsOn"] = t.endsBeforeStart;
    const h = c.hoursPerWeek.trim().replace(",", ".");
    if (h && !(/^\d{1,2}(\.\d)?$/.test(h) && +h <= 60)) e["work.contract.hoursPerWeek"] = t.hours;
  }

  for (const d of form.docs) {
    if (d.issuedOn && d.expiresOn && d.expiresOn < d.issuedOn) e[`docs.${d.key}.expiresOn`] = t.expiresBeforeIssued;
  }
  const idDocs = form.docs.filter((d) => d.kind === "ID card" || d.kind === "Passport");
  if (idDocs.length > 1) e[`docs.${idDocs[1].key}.kind`] = t.oneId;
  const kinds = form.docs.map((d) => d.kind);
  form.docs.forEach((d, i) => {
    if (d.kind !== "ID card" && d.kind !== "Passport" && kinds.indexOf(d.kind) !== i) e[`docs.${d.key}.kind`] = t.duplicate(d.kind);
  });

  if (ctx?.canSavePrivate) {
    if (v.bsn.trim() && !isBsn(v.bsn)) e["priv.bsn"] = t.bsn;
    if (v.iban.trim() && !isIban(v.iban)) e["priv.iban"] = t.iban;
    if (v.privateEmail.trim() && !isEmail(v.privateEmail)) e["priv.privateEmail"] = t.email;
    if (v.rniRegisteredOn && v.rniEndsOn && v.rniEndsOn < v.rniRegisteredOn) e["priv.rniEndsOn"] = t.endsBeforeStart;
  }
  return e;
}

/** The step a field (or a server error's field) belongs to. */
export function stepOf(field: string): StepKey {
  if (field.startsWith("docs") || field.startsWith("documents")) return "docs";
  if (field.startsWith("priv")) return "private";
  if (field.startsWith("work") || /^(status|startedOn|availableDays|placements|externalIds|contract)/.test(field)) return "work";
  return "person";
}

/** "Dutch, English, Tigrinya". */
export function languagesText(p: Person): string {
  const other = p.otherLanguages
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return [...p.languages, ...other].join(", ");
}

/** The form as the server action takes it. */
export function toInput(form: FormState, id: string, uploaded: string[], ctx: QuickAddContext | null): NewDriverInput {
  const { person: p, work: w } = form;
  return {
    id,
    firstName: p.firstName,
    prefix: p.prefix,
    lastName: p.lastName,
    phone: p.phone,
    email: p.email,
    languages: languagesText(p),
    licences: p.licences,
    automaticOnly: p.automaticOnly,
    status: w.status,
    startedOn: w.startedOn,
    availableDays: w.availableDays.map(Number),
    placements: w.placements,
    externalIds: Object.fromEntries(Object.entries(w.externalIds).filter(([, v]) => v.trim())),
    documents: form.docs,
    contract: w.addContract && ctx?.canSavePrivate ? w.contract : null,
    private: ctx?.canSavePrivate ? form.priv : null,
    uploaded,
  };
}

/** What every step gets from the dialog. */
export type StepApi = {
  form: FormState;
  /** Fields filled in from a document, keyed like the errors. */
  marks: Set<string>;
  /** Problems to show now (after Next or Save was tried). */
  errors: Errors;
  ctx: QuickAddContext;
  disabled: boolean;
  setPerson: <K extends keyof Person>(key: K, value: Person[K]) => void;
  setWork: <K extends keyof Work>(key: K, value: Work[K]) => void;
  setContract: <K extends keyof ContractInput>(key: K, value: ContractInput[K]) => void;
  setExternalId: (system: SystemName, value: string) => void;
  setPriv: <K extends keyof PrivateInput>(key: K, value: PrivateInput[K]) => void;
  setDoc: (key: string, patch: Partial<DocInput>) => void;
  setPlacement: (key: string, patch: Partial<PlacementInput>) => void;
  addPlacement: () => void;
  removePlacement: (key: string) => void;
  goTo: (step: StepKey) => void;
};
