/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** English: Errors from reading ID documents and partner statements with AI. Dutch is in ../nl/extract.ts with the same keys. */
const en = {
  keyInvalid: "The OpenAI API key is missing or invalid. Set OPENAI_API_KEY in .env.local and restart the server.",
  busy: "The OpenAI API is busy or out of credit. Try again in a minute.",
  apiError: (status: number | undefined) => `The OpenAI API returned an error (${status}). Try again.`,
  noKey: "No OpenAI API key found. Set OPENAI_API_KEY in .env.local and restart the server.",

  /** ID documents and other driver documents. */
  fileUnreadable: "A file could not be read. Try a sharper photo or a PDF.",
  tooManyFiles: "The documents could not be read in one go. Try fewer files.",
  docsNotProcessed: "The documents could not be processed.",
  nothingRead: "Nothing could be read from the files. Try sharper photos.",
  noDriverDoc: "No driver document was recognised. Use a licence, ID card, passport, residence permit or certificate.",
  noDocument: "No document was recognised in these files.",

  /** Partner statements. */
  pdfUnreadable: (msg: string) => `The PDF could not be read: ${msg}`,
  tooLong: "The document is too long to read in one go.",
  notProcessed: "The document could not be processed.",
  notTable: "The document could not be read into a table. Try again.",
  notStatement: "This does not look like a partner invoice or statement.",
  noRoutes: "No routes were found in this document.",
};

export default en;
