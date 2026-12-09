/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { SAVED_DOC_KINDS } from "@/lib/new-driver";

/** Types shared by the Upload document dialog and its server actions. */

export const UPLOAD_DOC_KINDS = [...SAVED_DOC_KINDS, "Partner badge"] as const;
export type UploadDocKind = (typeof UPLOAD_DOC_KINDS)[number];

/** Identity documents whose full number HR keeps encrypted in the private details. */
export const ID_KINDS = ["Passport", "ID card", "Residence permit"] as const;

/** Files per upload, and where they go before they are confirmed: "uploads/<batch>/scan-12.jpg". */
export const MAX_UPLOAD_FILES = 50;
export const UPLOAD_PATH = /^uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/scan-([1-9]|[1-4][0-9]|50)\.(jpg|png|pdf)$/;

export type Candidate = { id: string; name: string; score: number; reasons: string[] };

/** One document found in the upload, with the drivers it could belong to. */
export type FoundDocument = {
  key: string;
  /** null when the AI could not tell (an "Other" file): the person picks the type. */
  kind: UploadDocKind | null;
  scans: string[];
  number: string;
  issuedOn: string;
  expiresOn: string;
  partnerId: string;
  /** Whose it is, as printed. */
  holder: { name: string; dateOfBirth: string | null };
  details: {
    nationality: string | null;
    /** Only for people allowed to edit private details. */
    bsn: string | null;
    workPermission: string | null;
    licences: string[] | null;
    automaticOnly: boolean | null;
  };
  notes: string | null;
  candidates: Candidate[];
  /** high: preselected and clear; medium: preselected, check it; none: pick a driver. */
  confidence: "high" | "medium" | "none";
  driverId: string | null;
};

/** What a driver already has on file, to compare a new document with. */
export type DriverDocContext = {
  id: string;
  name: string;
  licences: string[];
  automaticOnly: boolean;
  docs: {
    type: string;
    partnerId: string | null;
    last4: string | null;
    reference: string | null;
    expiresOn: string | null;
    uploaded: boolean;
  }[];
  /** null for roles that cannot see private details. */
  private: {
    dateOfBirth: string | null;
    nationality: string | null;
    bsnLast4: string | null;
    idType: string | null;
    idLast4: string | null;
    idExpiresOn: string | null;
    workPermit: string | null;
    workPermitUntil: string | null;
  } | null;
};

/** Updates a document can make besides saving itself; each one is ticked on the confirm screen. */
export type DocChanges = {
  licences?: string[];
  automaticOnly?: boolean;
  /** Store this ID document's number (encrypted) and expiry as the driver's ID. */
  idDocument?: boolean;
  workPermit?: { text: string; until: string };
  nationality?: string;
  dateOfBirth?: string;
  bsn?: string;
};

export type SaveDocumentInput = {
  driverId: string;
  kind: UploadDocKind;
  partnerId: string;
  number: string;
  issuedOn: string;
  expiresOn: string;
  scans: string[];
  /** The driver already has this type: true replaces it. */
  replace: boolean;
  changes: DocChanges;
};

// ── Traffic fines ───────────────────────────────────────────────────────────

/** The van a fine's plate belongs to, when it is in Fleet. */
export type FineVehicle = { id: string; plate: string; label: string };

/** Who had the van on the day, from the van history, the planning, the driver app and fill-ups. */
export type FineMatch = {
  vehicle: FineVehicle | null;
  candidates: Candidate[];
  /** high: preselected and clear; medium: preselected, check it; none: pick a driver. */
  confidence: "high" | "medium" | "none";
};

/** One traffic or parking fine found in the upload. Text fields are as the office edits them. */
export type FoundFine = FineMatch & {
  key: string;
  scans: string[];
  issuer: string | null;
  plate: string;
  occurredOn: string;
  /** HH:MM, or "". */
  occurredAt: string;
  /** As typed: "104,00". */
  amount: string;
  reference: string;
  description: string;
  location: string;
  dueOn: string;
  notes: string | null;
  driverId: string | null;
};

export type SaveFineInput = {
  driverId: string;
  vehicleId: string | null;
  plate: string;
  occurredOn: string;
  occurredAt: string;
  amount: number;
  reference: string;
  description: string;
  location: string;
  dueOn: string;
  /** The fine's uploaded file (its first page or photo is kept with the fine). */
  scans: string[];
};

/** A plate as stored in Fleet: "VDB-14-R" → "VDB14R". */
export const normPlate = (plate: string) => plate.replace(/[^0-9a-z]/gi, "").toUpperCase();
