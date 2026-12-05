/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";

export const EXTRACTION_MODEL = "gpt-6.2-sol";

const Line = z.object({
  description: z.string().describe("Service or charge name as printed, e.g. 'Normaal pakket', 'Delivery stop', 'Fuel surcharge'."),
  date: z.string().nullable().describe("YYYY-MM-DD when the line belongs to one day (per-day layouts); else null."),
  quantity: z.number().nullable().describe("Quantity, count or hours; null when none is printed."),
  unit_price: z.number().nullable().describe("Price per unit; null when none is printed."),
  amount: z.number().describe("Line total excluding VAT. Credits, deductions and penalties are negative."),
  remark: z.string().nullable().describe("Remark or note printed for this line, joined into one line; null when none."),
});

const Route = z.object({
  code: z
    .string()
    .describe(
      "The identifier of the unit a driver is paid for, as printed: a route or tour number ('045', 'H05', 'M58'), a driver or vehicle id. 'General' for charges that belong to no single unit.",
    ),
  label: z.string().nullable().describe("Short description printed with it (e.g. 'Afhaalroute', a driver name or plate); else null."),
  lines: z.array(Line),
  printed_subtotal: z
    .number()
    .nullable()
    .describe(
      "Subtotal the document prints for exactly this unit; null when none is printed, or when the printed subtotal covers more or less than this unit's lines.",
    ),
});

export const Statement = z.object({
  is_partner_invoice: z.boolean().describe("False when the document is not an invoice, credit note or billing statement."),
  partner_name: z
    .string()
    .describe("The carrier that issued or self-billed this statement (e.g. DPD, GLS, FedEx, Amazon), never Team Cargo."),
  invoice_number: z.string().nullable(),
  invoice_date: z.string().nullable().describe("YYYY-MM-DD"),
  period_start: z.string().nullable().describe("YYYY-MM-DD"),
  period_end: z.string().nullable().describe("YYYY-MM-DD"),
  currency: z.string().describe("ISO code, e.g. EUR"),
  group_label: z
    .string()
    .describe("What the document calls the units the lines are grouped by, singular, in English: 'Route', 'Tour', 'Driver', 'Vehicle'."),
  routes: z.array(Route),
  total_excl_vat: z.number().nullable(),
  vat_rate: z.number().nullable().describe("Percentage, e.g. 21"),
  vat_amount: z.number().nullable(),
  total_incl_vat: z.number().nullable(),
  notes: z.string().nullable().describe("Anything unclear or assumed while reading, in one or two short sentences; null when nothing."),
});
export type ExtractedStatement = z.infer<typeof Statement>;

const SYSTEM = `You read invoices, credit notes and self-billing statements that parcel carriers (DPD, GLS, FedEx, PostNL, Amazon, DHL and others) send to Team Cargo, a company that supplies delivery drivers. Every carrier uses its own layout and language (often Dutch, English or German). Team Cargo pays its drivers per unit of work, usually a route or tour, so the goal is: every billed line, grouped by the unit it was earned on.

How to group:
- Find the unit the document bills per: a route or tour number, a driver, or a vehicle. Prefer routes or tours when the document has them. Name it in group_label.
- One entry per unit. When the same unit appears in several places (one block per day or week, or on several pages), put all its lines under that one entry and set each line's date.
- When lines are printed without a unit code but a remark or description names one (for example "Tour M58"), use that code; a line with no code of its own belongs to the unit of the nearest line above it in the same block.
- Charges and credits that belong to no single unit (account-level fees, bonuses, deductions, corrections) go under one entry with code "General".
- printed_subtotal only when the document prints a subtotal for exactly that unit's lines.

How to read:
- Copy every billed line once. Do not skip, merge or invent lines.
- When the document has both a summary or recap and a detailed breakdown of the same charges, take only the detailed lines, so nothing is counted twice. When it only has a summary, take the summary lines.
- Numbers: read the document's own formatting. In Dutch and German, "." groups thousands and "," marks decimals ("€ 1.629,60" is 1629.60); in English it is the other way round. Return plain numbers without currency symbols. Credits, deductions and penalties are negative.
- A remark or note printed under or next to a line belongs to that line.
- Dates as YYYY-MM-DD. The period is the billing period the document states.
- Totals are the document's own printed totals; do not compute them. Use null for anything the document does not print.
- Addresses, bank details, terms, page headers and footers are not lines.
- If something is ambiguous, make the most reasonable choice and say so in notes.`;

export class ExtractionError extends Error {}

/** Reads a partner statement PDF into routes and lines. */
export async function extractStatement(pdf: Buffer): Promise<{ data: ExtractedStatement; model: string }> {
  let response;
  try {
    const client = new OpenAI();
    const stream = client.responses.stream({
      model: EXTRACTION_MODEL,
      max_output_tokens: 64000,
      reasoning: { effort: "medium" },
      instructions: SYSTEM,
      text: { format: zodTextFormat(Statement, "partner_statement") },
      input: [
        {
          role: "user",
          content: [
            { type: "input_file", filename: "statement.pdf", file_data: `data:application/pdf;base64,${pdf.toString("base64")}` },
            { type: "input_text", text: "Extract this statement." },
          ],
        },
      ],
    });
    response = await stream.finalResponse();
  } catch (error) {
    if (error instanceof OpenAI.AuthenticationError) {
      throw new ExtractionError("The OpenAI API key is missing or invalid. Set OPENAI_API_KEY in .env.local and restart the server.");
    }
    if (error instanceof OpenAI.RateLimitError)
      throw new ExtractionError("The OpenAI API is busy or out of credit. Try again in a minute.");
    if (error instanceof OpenAI.BadRequestError) throw new ExtractionError(`The PDF could not be read: ${error.message}`);
    if (error instanceof OpenAI.APIError) throw new ExtractionError(`The OpenAI API returned an error (${error.status}). Try again.`);
    if (error instanceof Error && /api key|apiKey|OPENAI_API_KEY/i.test(error.message)) {
      throw new ExtractionError("No OpenAI API key found. Set OPENAI_API_KEY in .env.local and restart the server.");
    }
    throw error;
  }

  if (response.status === "incomplete") {
    if (response.incomplete_details?.reason === "max_output_tokens")
      throw new ExtractionError("The document is too long to read in one go.");
    throw new ExtractionError("The document could not be processed.");
  }
  const refused = response.output.some((item) => item.type === "message" && item.content.some((c) => c.type === "refusal"));
  if (refused) throw new ExtractionError("The document could not be processed.");
  const data = response.output_parsed;
  if (!data) throw new ExtractionError("The document could not be read into a table. Try again.");
  if (!data.is_partner_invoice) throw new ExtractionError("This does not look like a partner invoice or statement.");
  if (data.routes.length === 0) throw new ExtractionError("No routes were found in this document.");
  return { data, model: response.model };
}
