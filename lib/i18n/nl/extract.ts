/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import type en from "../en/extract";

/** Dutch: Errors from reading ID documents and partner statements with AI. Same keys as ../en/extract.ts. */
const nl: typeof en = {
  keyInvalid: "De OpenAI API-sleutel ontbreekt of is ongeldig. Zet OPENAI_API_KEY in .env.local en start de server opnieuw.",
  busy: "De OpenAI API is druk of het tegoed is op. Probeer het over een minuut opnieuw.",
  apiError: (status: number | undefined) => `De OpenAI API gaf een fout (${status}). Probeer het opnieuw.`,
  noKey: "Geen OpenAI API-sleutel gevonden. Zet OPENAI_API_KEY in .env.local en start de server opnieuw.",

  fileUnreadable: "Een bestand kon niet worden gelezen. Probeer een scherpere foto of een pdf.",
  tooManyFiles: "De documenten konden niet in één keer worden gelezen. Probeer minder bestanden.",
  docsNotProcessed: "De documenten konden niet worden verwerkt.",
  nothingRead: "Er kon niets uit de bestanden worden gelezen. Probeer scherpere foto’s.",
  noDriverDoc: "Geen document van een chauffeur herkend. Gebruik een rijbewijs, ID-kaart, paspoort, verblijfsvergunning of certificaat.",
  noDocument: "In deze bestanden is geen document herkend.",

  pdfUnreadable: (msg: string) => `De pdf kon niet worden gelezen: ${msg}`,
  tooLong: "Het document is te lang om in één keer te lezen.",
  notProcessed: "Het document kon niet worden verwerkt.",
  notTable: "Het document kon niet in een tabel worden gelezen. Probeer het opnieuw.",
  notStatement: "Dit lijkt geen factuur of partneroverzicht.",
  noRoutes: "Er zijn geen routes gevonden in dit document.",
};

export default nl;
