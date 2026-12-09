/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import { EXTRACTION_MODEL } from "@/lib/statements/extract";

export const DOCUMENT_KINDS = [
  "Driving licence",
  "ID card",
  "Passport",
  "Residence permit",
  "BSN letter",
  "VOG certificate",
  "KIWA statement",
  "NIWO certificate",
  "Dangerous goods training",
  "Bank card",
  "Other",
] as const;

const date = () => z.string().nullable().describe("YYYY-MM-DD; null when not printed or not readable.");
const text = (what: string) => z.string().nullable().describe(what);

/**
 * What the portal reads from the files a recruiter drops in when adding a
 * driver. Deliberately left out: gender, place of birth, height, photo and
 * signature. The portal does not store those.
 */
export const DriverDocuments = z.object({
  documents: z
    .array(
      z.object({
        files: z
          .array(z.number().int())
          .describe("Numbers of the files (as labelled, starting at 1) that show this document: front and back together."),
        kind: z.enum(DOCUMENT_KINDS),
        issuing_country: text("Country that issued it, in English, e.g. 'Netherlands'."),
        number: text(
          "The document's own number: licence number (field 5), card or passport number, permit number, or the certificate number. Never a BSN.",
        ),
        issued_on: date(),
        expires_on: date(),
      }),
    )
    .describe("One entry per document found in the files. Empty when none of the files is a document of the driver."),
  person: z.object({
    first_names: text("Given names exactly as printed, in normal capitalisation ('Jan Pieter', not 'JAN PIETER')."),
    name_prefix: text("Dutch or Belgian surname prefix such as 'van', 'de', 'van der', 'el', in lower case; null when there is none."),
    last_name: text("Surname without the prefix, in normal capitalisation."),
    date_of_birth: date(),
    nationality: text("Nationality in English, e.g. 'Dutch', 'Polish'."),
    eu_citizen: z.boolean().nullable().describe("True when the nationality is of an EU/EEA country or Switzerland; null when unknown."),
    bsn: text("Dutch citizen service number (BSN, 'persoonsnummer', 9 digits) when printed, digits only."),
    street: text("Street and house number, from a document that prints an address (e.g. a BSN letter)."),
    postcode: text("Postcode of that address."),
    city: text("City of that address."),
    country: text("Country of that address, in English."),
  }),
  licence: z.object({
    categories: z
      .array(z.string())
      .describe("Driving licence categories the holder may drive, e.g. ['AM', 'B', 'BE', 'C1']. Empty when no licence."),
    automatic_only: z.boolean().nullable().describe("True when code 78 (automatic gearbox only) is printed; else null."),
  }),
  work: z.object({
    permission: text(
      "What a residence permit says about work, in English, short: e.g. 'Free to work, no work permit needed' or 'Work permit (TWV) required'.",
    ),
    permitted_until: date(),
  }),
  iban: text("The driver's own IBAN when printed on any of the files (bank card, bank letter, payslip, a letter), without spaces."),
  notes: text("Anything unreadable, cut off or uncertain, in one or two short sentences; null when all is clear."),
});
export type ExtractedDocuments = z.infer<typeof DriverDocuments>;

const SYSTEM = `You read the documents of a new delivery driver for Team Cargo, a Dutch staffing company. You get several files (photos or PDFs), each labelled "File N". They can be: driving licences (any EU country), identity cards, passports, residence permits, a BSN letter from a Dutch municipality or the RNI, a VOG certificate, KIWA, NIWO or dangerous goods (ADR) certificates, and bank cards. The front and back of one document are often separate files: list them as one document with both file numbers.

Fill in only what is printed. Use null for anything you cannot read with confidence; never guess a number or a date.

- Names: on EU driving licences field 1 is the surname and field 2 the given names; on passports and ID cards use the printed names (or the machine readable zone when the print is unclear). Split a Dutch or Belgian prefix ("van", "de", "van der", "el") off the surname into name_prefix. Use normal capitalisation.
- Dates are printed day first (DD.MM.YYYY or DD-MM-YYYY). Return YYYY-MM-DD. On EU licences: 3 is the date of birth, 4a the issue date, 4b the expiry date.
- Licence categories are usually on the back. Leave out a category whose valid-until date is in the past; when no dates are shown, list the categories as printed. Code 78 means automatic gearbox only.
- number is each document's own number. A BSN goes only in person.bsn, never in number.
- Give the person's details once, combined from all documents; when documents disagree, prefer the passport or ID card and say so in notes.
- Do not return gender, place of birth, height, the photo or the signature.
- A sample marked SPECIMEN or TEST counts as the document it shows (such samples are used to test this screen).
- A file that is not one of these documents: leave it out of documents and mention it in notes.`;

export class IdExtractionError extends Error {}

export type IdFile = { mime: "image/jpeg" | "image/png" | "application/pdf"; data: Buffer; name: string };

/** The files as labelled message parts: "File 1:", the file, "File 2:", … */
function asContent(files: IdFile[], ask: string): OpenAI.Responses.ResponseInputContent[] {
  const content: OpenAI.Responses.ResponseInputContent[] = [];
  files.forEach((f, i) => {
    content.push({ type: "input_text", text: `File ${i + 1}:` });
    content.push(
      f.mime === "application/pdf"
        ? { type: "input_file", filename: f.name, file_data: `data:application/pdf;base64,${f.data.toString("base64")}` }
        : { type: "input_image", image_url: `data:${f.mime};base64,${f.data.toString("base64")}`, detail: "high" },
    );
  });
  content.push({ type: "input_text", text: `Today is ${new Date().toISOString().slice(0, 10)}. ${ask}` });
  return content;
}

/** One structured-output request, with the errors turned into messages a person can act on. */
async function run<T extends z.ZodType>(opts: {
  schema: T;
  name: string;
  instructions: string;
  content: OpenAI.Responses.ResponseInputContent[];
  maxTokens: number;
}): Promise<{ data: z.infer<T>; model: string }> {
  const t = await getT("extract");
  let response;
  try {
    const client = new OpenAI();
    const stream = client.responses.stream({
      model: EXTRACTION_MODEL,
      max_output_tokens: opts.maxTokens,
      reasoning: { effort: "low" },
      instructions: opts.instructions,
      text: { format: zodTextFormat(opts.schema, opts.name) },
      input: [{ role: "user", content: opts.content }],
    });
    response = await stream.finalResponse();
  } catch (error) {
    if (error instanceof OpenAI.AuthenticationError) {
      throw new IdExtractionError(t.keyInvalid);
    }
    if (error instanceof OpenAI.RateLimitError) throw new IdExtractionError(t.busy);
    if (error instanceof OpenAI.BadRequestError) throw new IdExtractionError(t.fileUnreadable);
    if (error instanceof OpenAI.APIError) throw new IdExtractionError(t.apiError(error.status));
    if (error instanceof Error && /api key|apiKey|OPENAI_API_KEY/i.test(error.message)) {
      throw new IdExtractionError(t.noKey);
    }
    throw error;
  }

  if (response.status === "incomplete") throw new IdExtractionError(t.tooManyFiles);
  const refused = response.output.some((item) => item.type === "message" && item.content.some((c) => c.type === "refusal"));
  if (refused) throw new IdExtractionError(t.docsNotProcessed);
  const data = response.output_parsed as z.infer<T> | null;
  if (!data) throw new IdExtractionError(t.nothingRead);
  return { data, model: response.model };
}

/** Reads all the files a recruiter dropped in, in one request, into the portal's driver fields. */
export async function extractDriverDocuments(files: IdFile[]): Promise<{ data: ExtractedDocuments; model: string }> {
  const out = await run({
    schema: DriverDocuments,
    name: "driver_documents",
    instructions: SYSTEM,
    content: asContent(files, `Read these ${files.length} file(s).`),
    maxTokens: 12000,
  });
  if (out.data.documents.length === 0) {
    throw new IdExtractionError(out.data.notes ?? (await getT("extract")).noDriverDoc);
  }
  return out;
}

// ── Upload document: a pile of scans, possibly of several drivers ───────────

export const UPLOAD_KINDS = [...DOCUMENT_KINDS.filter((k) => k !== "Bank card" && k !== "Other"), "Partner badge", "Other"] as const;

/** One document found in an upload, with whose it is, so the portal can find the driver. */
export const UploadedDocuments = z.object({
  documents: z.array(
    z.object({
      files: z.array(z.number().int()).describe("Numbers of the files (starting at 1) that show this document: front and back together."),
      kind: z.enum(UPLOAD_KINDS),
      holder: z.object({
        first_names: text("Given names of the person the document belongs to, in normal capitalisation."),
        name_prefix: text("Dutch or Belgian surname prefix ('van', 'de', 'van der', 'el'), lower case; null when none."),
        last_name: text("Surname without the prefix, in normal capitalisation."),
        date_of_birth: date(),
      }),
      partner: text("For a partner badge or partner certificate: the company on it, e.g. 'FedEx', 'Amazon', 'DPD', 'GLS'. Else null."),
      issuing_country: text("Country that issued it, in English."),
      number: text("The document's own number (licence, card, passport, permit or certificate number). Never a BSN."),
      issued_on: date(),
      expires_on: date(),
      details: z.object({
        nationality: text("Nationality in English, from a passport, ID card or residence permit."),
        bsn: text("Dutch BSN ('persoonsnummer', 9 digits) when printed, digits only."),
        work_permission: text(
          "Residence permit only: what it says about work, short, in English (e.g. 'Free to work, no work permit needed').",
        ),
        licence_categories: z.array(z.string()).describe("Driving licence only: categories still valid, e.g. ['B', 'BE']. Else empty."),
        automatic_only: z.boolean().nullable().describe("Driving licence only: true when code 78 is printed; else null."),
      }),
      notes: text("What is unclear about this document, in one short sentence; null when all is clear."),
    }),
  ),
  fines: z
    .array(
      z.object({
        files: z.array(z.number().int()).describe("Numbers of the files (starting at 1) that show this fine: all its pages together."),
        issuer: text("Who issued it, e.g. 'CJIB', 'Gemeente Amsterdam', 'Parkeerbeheer Rotterdam'."),
        plate: text("The licence plate (kenteken) the fine is for, letters and digits as printed, e.g. 'VDB-14-R'."),
        offence_date: date(),
        offence_time: text("Time of the offence, 24-hour HH:MM; null when not printed."),
        amount: z
          .number()
          .nullable()
          .describe("The total to pay in euros, including administration costs ('te betalen bedrag'); null when not readable."),
        reference: text(
          "The fine's own number: CJIB number or beschikkingsnummer, or for a municipal parking fine the naheffingsaanslag/aanslag number.",
        ),
        description: text("What the offence was, short, as printed (e.g. 'Overschrijding maximumsnelheid met 14 km/h')."),
        location: text("Where it happened (street, town or road), as printed."),
        due_on: date(),
        notes: text("What is unclear about this fine, in one short sentence; null when all is clear."),
      }),
    )
    .describe("Traffic and parking fines for a vehicle. Empty when there are none."),
  notes: text("Files that are not a document of a person, or anything else to know, in one or two short sentences; null when nothing."),
});
export type ExtractedUpload = z.infer<typeof UploadedDocuments>;

const UPLOAD_SYSTEM = `You sort scans of documents of delivery drivers for Team Cargo, a Dutch staffing company. You get one or more files (photos or PDFs), each labelled "File N". They can belong to different people. Kinds: driving licence (any EU country), ID card, passport, residence permit, BSN letter from a Dutch municipality or the RNI, VOG certificate, KIWA statement, NIWO certificate, dangerous goods (ADR) training certificate, a partner badge (a pass or badge from FedEx, Amazon, DPD, GLS or another delivery company). Anything else is "Other".

A file can also be a traffic or parking fine for one of Team Cargo's vans: a CJIB decision ("Beschikking", "Inningscentrum"), a municipal parking fine ("naheffingsaanslag parkeerbelasting"), or a fine from another country. Fines go in fines, never in documents. For a fine:
- plate is the vehicle's licence plate (kenteken). offence_date and offence_time are when it happened ("datum/tijd overtreding", "pleegdatum"), not the date of the letter.
- amount is the total to pay in euros, with administration costs. due_on is the last day to pay ("uiterste betaaldatum", "betalen vóór").
- reference is the fine's own number (CJIB number or beschikkingsnummer, aanslagnummer); never the payment reference or an IBAN.
- A letter has no holder: the driver is found from the van.

- List each document once. Front and back of one document are often separate files: give both file numbers. Never put pages of different people in one document.
- holder is the person the document belongs to. On EU driving licences field 1 is the surname and field 2 the given names; split a Dutch or Belgian prefix off the surname. Use normal capitalisation.
- Dates are printed day first; return YYYY-MM-DD. On EU licences 3 is the date of birth, 4a the issue date, 4b the expiry date.
- number is the document's own number. A BSN goes only in details.bsn.
- Licence categories: leave out a category whose valid-until date is in the past; when no dates are shown, list them as printed.
- Fill in only what is printed; null for anything you cannot read with confidence. Never guess a number or a date.
- Do not return gender, place of birth, address, height, the photo or the signature.
- A sample marked SPECIMEN or TEST counts as the document or fine it shows (such samples are used to test this screen).`;

/** Reads an upload of up to 50 files (MAX_UPLOAD_FILES): which documents they are, and whose, and any traffic fines among them. */
export async function extractUploadedDocuments(files: IdFile[]): Promise<{ data: ExtractedUpload; model: string }> {
  const out = await run({
    schema: UploadedDocuments,
    name: "uploaded_documents",
    instructions: UPLOAD_SYSTEM,
    content: asContent(files, `Sort these ${files.length} file(s) into documents.`),
    // Room for the answer grows with the upload: about 1,000 tokens a file, at least 20,000.
    maxTokens: Math.max(20000, files.length * 1000),
  });
  if (out.data.documents.length === 0 && out.data.fines.length === 0) {
    throw new IdExtractionError(out.data.notes ?? (await getT("extract")).noDocument);
  }
  return out;
}

// ── One document of a known driver: sent from the app, or already on file ──

/** One document a driver photographed in the app (front and back, or one page). */
export const SubmittedDocument = z.object({
  kind: z.enum(UPLOAD_KINDS).describe("What the photos actually show, whatever the driver said it is."),
  holder: z.object({
    first_names: text("Given names of the person the document belongs to, in normal capitalisation."),
    name_prefix: text("Dutch or Belgian surname prefix ('van', 'de', 'van der', 'el'), lower case; null when none."),
    last_name: text("Surname without the prefix, in normal capitalisation."),
    date_of_birth: date(),
  }),
  partner: text("For a partner badge or partner certificate: the company on it, e.g. 'FedEx', 'Amazon', 'DPD'. Else null."),
  number: text("The document's own number (licence, card, passport, permit or certificate number). Never a BSN."),
  issued_on: date(),
  expires_on: date(),
  details: z.object({
    nationality: text("Nationality in English, from a passport, ID card or residence permit."),
    bsn: text("Dutch BSN ('persoonsnummer', 9 digits) when printed, digits only."),
    work_permission: text("Residence permit only: what it says about work, short, in English (e.g. 'Free to work, no work permit needed')."),
    licence_categories: z.array(z.string()).describe("Driving licence only: categories still valid, e.g. ['B', 'BE']. Else empty."),
    automatic_only: z.boolean().nullable().describe("Driving licence only: true when code 78 is printed; else null."),
  }),
  photo_problem: text(
    "When the photos make the document hard to check (blurry, glare, cut off, a side missing, a screen photo or a copy), say so in one short sentence; else null.",
  ),
  notes: text("Anything else that is unclear, in one short sentence; null when all is clear."),
});
export type ExtractedSubmission = z.infer<typeof SubmittedDocument>;

const SUBMITTED_SYSTEM = `You check one document of a delivery driver of Team Cargo, a Dutch staffing company: either photographed by the driver in the driver app, or already on the driver's file (scanned or photographed earlier). You get one to four files (photos or a PDF), each labelled "File N": usually the front and the back of one document, or its pages. You only read it; a person checks and decides.

Kinds: driving licence (any EU country), ID card, passport, residence permit, BSN letter from a Dutch municipality or the RNI, VOG certificate, KIWA statement, NIWO certificate, dangerous goods (ADR) training certificate, a partner badge (a pass or badge from FedEx, Amazon, DPD, GLS or another delivery company). Anything else is "Other".

- kind is what the files really show. You are told what it was sent or filed as; when the files show something else, give what they show.
- holder is the person the document belongs to. On EU driving licences field 1 is the surname and field 2 the given names; split a Dutch or Belgian prefix off the surname. Use normal capitalisation.
- Dates are printed day first; return YYYY-MM-DD. On EU licences 3 is the date of birth, 4a the issue date, 4b the expiry date.
- number is the document's own number. A BSN goes only in details.bsn.
- Licence categories: leave out a category whose valid-until date is in the past; when no dates are shown, list them as printed.
- Fill in only what is printed; null for anything you cannot read with confidence. Never guess a number or a date.
- Do not return gender, place of birth, address, height, the photo or the signature.
- A sample marked SPECIMEN or TEST counts as the document it shows (such samples are used to test this screen).`;

/** Reads the photos of one document a driver sent, told what the driver says it is. */
export async function extractSubmittedDocument(
  files: IdFile[],
  said: { type: string; partner: string | null; source: "app" | "file" },
  language: "English" | "Dutch",
): Promise<{ data: ExtractedSubmission; model: string }> {
  const what = said.type === "Partner badge" && said.partner ? `a ${said.partner} badge` : `their ${said.type}`;
  const claim =
    said.source === "app"
      ? `The driver says these ${files.length} photo(s) show ${what}.`
      : `These ${files.length} file(s) are on the driver's file as ${what} (scanned or photographed earlier).`;
  return run({
    schema: SubmittedDocument,
    name: "submitted_document",
    instructions: SUBMITTED_SYSTEM,
    content: asContent(files, `${claim} Read the document. Write photo_problem and notes in ${language}.`),
    maxTokens: 8000,
  });
}
