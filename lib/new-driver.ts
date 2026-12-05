/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** Lists and types shared by the New driver dialog and its server actions. */

/** Documents the dialog can save. A passport is kept as the ID document; a BSN letter as "BSN registration". */
export const SAVED_DOC_KINDS = [
  "Driving licence",
  "ID card",
  "Passport",
  "Residence permit",
  "BSN letter",
  "VOG certificate",
  "KIWA statement",
  "NIWO certificate",
  "Dangerous goods training",
] as const;
export type SavedDocKind = (typeof SAVED_DOC_KINDS)[number];

/** Identity documents: only the last 4 characters of their number are shown; HR keeps the full number encrypted. */
export const IDENTITY_KINDS: readonly SavedDocKind[] = ["Driving licence", "ID card", "Passport", "Residence permit", "BSN letter"];

export const SYSTEMS = ["ADP", "Shiftbase", "Kenjo", "Timesheet", "Ementor"] as const;
export type SystemName = (typeof SYSTEMS)[number];

export const LICENCE_CATEGORIES = ["AM", "A1", "A2", "A", "B", "BE", "C1", "C1E", "C", "CE", "D1", "D1E", "D", "DE"] as const;

export const LANGUAGES = [
  "Dutch",
  "English",
  "Polish",
  "Romanian",
  "Bulgarian",
  "Ukrainian",
  "Turkish",
  "Arabic",
  "Spanish",
  "Portuguese",
  "German",
  "French",
] as const;

export const CONTRACT_TYPES = ["Agency", "Fixed-term", "Permanent", "On call"] as const;
export const PLACEMENT_TYPES = ["Agency", "Fixed-term"] as const;

/** Files per upload, and the path they get: "<new driver id>/scan-3.jpg". */
export const MAX_FILES = 8;
export const SCAN_PATH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/scan-[1-8]\.(jpg|png|pdf)$/;

export type DocInput = {
  /** Stable key for the list in the dialog. */
  key: string;
  kind: SavedDocKind;
  number: string;
  issuedOn: string;
  expiresOn: string;
  /** Storage paths of the scans of this document (front and back). */
  scans: string[];
};

export type PlacementInput = {
  key: string;
  depotId: string;
  contractType: (typeof PLACEMENT_TYPES)[number];
  startsOn: string;
  route: string;
  partnerRef: string;
};

export type ContractInput = {
  employer: string;
  type: (typeof CONTRACT_TYPES)[number];
  hoursPerWeek: string;
  startsOn: string;
  endsOn: string;
};

export type PrivateInput = {
  dateOfBirth: string;
  nationality: string;
  /** "yes", "no" or "" for not known. */
  euCitizen: "" | "yes" | "no";
  street: string;
  postcode: string;
  city: string;
  country: string;
  privateEmail: string;
  bsn: string;
  iban: string;
  workPermit: string;
  workPermitUntil: string;
  payrollTaxCredit: boolean;
  payrollTaxCreditFrom: string;
  rniRegisteredOn: string;
  rniEndsOn: string;
  emergencyName: string;
  emergencyPhone: string;
  emergencyRelation: string;
};

export type NewDriverInput = {
  id: string;
  firstName: string;
  prefix: string;
  lastName: string;
  phone: string;
  email: string;
  languages: string;
  licences: string[];
  automaticOnly: boolean;
  status: "Available" | "Starting";
  startedOn: string;
  /** ISO weekdays, 1 = Monday. */
  availableDays: number[];
  placements: PlacementInput[];
  externalIds: Partial<Record<SystemName, string>>;
  documents: DocInput[];
  /** Only for people allowed to edit private details. */
  contract: ContractInput | null;
  /** Only for people allowed to edit private details. */
  private: PrivateInput | null;
  /** Every scan uploaded, so the ones not kept with a document can be removed. */
  uploaded: string[];
};

export const EMPTY_PRIVATE: PrivateInput = {
  dateOfBirth: "",
  nationality: "",
  euCitizen: "",
  street: "",
  postcode: "",
  city: "",
  country: "",
  privateEmail: "",
  bsn: "",
  iban: "",
  workPermit: "",
  workPermitUntil: "",
  payrollTaxCredit: false,
  payrollTaxCreditFrom: "",
  rniRegisteredOn: "",
  rniEndsOn: "",
  emergencyName: "",
  emergencyPhone: "",
  emergencyRelation: "",
};
