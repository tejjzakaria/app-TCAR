/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { EXTRACTION_MODEL } from "@/lib/statements/extract";
import { cleanPlate } from "@/lib/van-check";

const Plate = z.object({
  plate: z
    .string()
    .nullable()
    .describe("The number plate's letters and digits in upper case, without dashes or spaces; null when no plate is readable."),
});

const INSTRUCTIONS = `A delivery driver points their phone at the number plate of a van to start a van check. Read the plate in the photo.

- Usually a Dutch plate (yellow, e.g. "V-482-TK"), sometimes another European one.
- Return only the letters and digits, upper case, without dashes, spaces or the country code: "V482TK".
- When several plates show, return the largest, most central one.
- When no plate can be read with confidence, return null. Never guess a character.`;

export type PlateResult = { ok: true; plate: string } | { ok: false; reason: "none" | "busy" | "setup" };

/** Reads the number plate in a JPEG photo (base64, no data: prefix). */
export async function readPlate(jpegBase64: string): Promise<PlateResult> {
  try {
    const client = new OpenAI();
    const stream = client.responses.stream({
      model: EXTRACTION_MODEL,
      max_output_tokens: 2000,
      reasoning: { effort: "low" },
      instructions: INSTRUCTIONS,
      text: { format: zodTextFormat(Plate, "number_plate") },
      input: [
        {
          role: "user",
          content: [{ type: "input_image", image_url: `data:image/jpeg;base64,${jpegBase64}`, detail: "high" }],
        },
      ],
    });
    const response = await stream.finalResponse();
    const plate = cleanPlate(response.output_parsed?.plate ?? "");
    return /^[A-Z0-9]{4,10}$/.test(plate) ? { ok: true, plate } : { ok: false, reason: "none" };
  } catch (error) {
    if (error instanceof OpenAI.RateLimitError) return { ok: false, reason: "busy" };
    if (error instanceof OpenAI.AuthenticationError) return { ok: false, reason: "setup" };
    if (error instanceof OpenAI.APIError) return { ok: false, reason: error.status === 400 ? "none" : "busy" };
    if (error instanceof Error && /api key|apiKey|OPENAI_API_KEY/i.test(error.message)) return { ok: false, reason: "setup" };
    throw error;
  }
}
