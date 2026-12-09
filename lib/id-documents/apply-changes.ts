/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import { z } from "zod";
import { may } from "@/lib/access";
import { encryptPii, last4, normalizePii } from "@/lib/crypto/pii";
import { IDENTITY_TYPES, type DocType } from "@/lib/documents";
import type { Messages } from "@/lib/i18n/messages";
import { LICENCE_CATEGORIES } from "@/lib/new-driver";
import type { requireUser } from "@/lib/supabase/server";
import { ID_KINDS } from "@/lib/upload-documents";
import { isBsn } from "@/lib/validate";

type Ctx = Awaited<ReturnType<typeof requireUser>>;
type Texts = Messages<"upload">["server"];

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const day = z
  .string()
  .regex(ISO)
  .or(z.literal(""))
  .transform((v) => v || null);

/** The profile updates a confirmed document may carry (see DocChanges). */
export const docChangesSchema = (t: Texts) =>
  z.object({
    licences: z.array(z.enum(LICENCE_CATEGORIES)).min(1).optional(),
    automaticOnly: z.boolean().optional(),
    idDocument: z.boolean().optional(),
    workPermit: z.object({ text: z.string().trim().max(120), until: day }).optional(),
    nationality: z.string().trim().min(1).max(60).optional(),
    dateOfBirth: z.string().regex(ISO).optional(),
    bsn: z
      .string()
      .refine((v) => isBsn(v), t.bsn)
      .optional(),
  });

export type ParsedDocChanges = z.infer<ReturnType<typeof docChangesSchema>>;

/**
 * Makes the profile updates the person ticked for a document they confirmed:
 * licence categories on the driver; for those allowed to edit private details
 * also the ID number, work permit, nationality, date of birth and BSN
 * (encrypted where sensitive). Returns what could not be done, as warnings.
 * Shared by Upload document and the review of documents drivers send.
 */
export async function applyDocChanges(
  { supabase, user }: Pick<Ctx, "supabase" | "user">,
  doc: { driverId: string; kind: string; number: string | null; expiresOn: string | null },
  c: ParsedDocChanges,
  t: Texts,
): Promise<string[]> {
  const warnings: string[] = [];
  if (c.licences || c.automaticOnly !== undefined) {
    const { error: e } = await supabase
      .from("drivers")
      .update({
        ...(c.licences ? { licences: c.licences.join(", ") } : {}),
        ...(c.automaticOnly !== undefined ? { licence_automatic_only: c.automaticOnly } : {}),
      })
      .eq("id", doc.driverId);
    if (e) warnings.push(t.licenceNotUpdated(e.message));
  }

  const patch: Record<string, unknown> = {};
  if (c.idDocument && doc.number && (ID_KINDS as readonly string[]).includes(doc.kind)) {
    patch.id_type = doc.kind;
    patch.id_number_last4 = last4(doc.number);
    patch.id_expires_on = doc.expiresOn;
  }
  if (c.workPermit) {
    patch.work_permit = c.workPermit.text || null;
    patch.work_permit_until = c.workPermit.until;
  }
  if (c.nationality) patch.nationality = c.nationality;
  if (c.dateOfBirth) patch.date_of_birth = c.dateOfBirth;
  if (Object.keys(patch).length || c.bsn) {
    if (!may(user, "private", 2)) {
      warnings.push(t.privateNotAllowed);
    } else {
      try {
        if (patch.id_type) patch.id_number_enc = encryptPii(normalizePii(doc.number!));
        if (c.bsn) {
          const bsn = c.bsn.replace(/\D/g, "").padStart(9, "0");
          patch.bsn_enc = encryptPii(bsn);
          patch.bsn_last4 = last4(bsn);
        }
        // Only the columns sent are written; the rest of the private details stay.
        const { error: e } = await supabase
          .from("driver_private")
          .upsert({ driver_id: doc.driverId, ...patch, updated_at: new Date().toISOString() });
        if (e) warnings.push(t.privateNotUpdated(e.message));
      } catch {
        warnings.push(t.encryptFailed);
      }
    }
  }
  return warnings;
}

/**
 * Stores a document's number: identity documents keep only the last 4
 * characters, the others keep it as their reference. Returns the error, or null.
 */
export async function setDocNumber(
  supabase: Ctx["supabase"],
  doc: { driverId: string; type: string; partnerId: string | null } | { id: string; type: string },
  num: string,
): Promise<string | null> {
  const identity = IDENTITY_TYPES.includes(doc.type as DocType);
  const row = { number_last4: identity ? last4(num) : null, reference: identity ? null : num };
  let q = supabase.from("driver_documents").update(row);
  if ("id" in doc) q = q.eq("id", doc.id);
  else {
    q = q.eq("driver_id", doc.driverId).eq("doc_type", doc.type);
    q = doc.partnerId ? q.eq("partner_id", doc.partnerId) : q.is("partner_id", null);
  }
  const { error } = await q;
  return error?.message ?? null;
}
