/**
 * Document text rules shared by the browser and the server.
 *
 * Everything in this file is "pure": it only looks at the string it is given
 * and never touches the network, database or environment variables. That
 * means it is safe to import from client components (e.g. the live character
 * counter on the Analyse page) as well as from API route handlers, and both
 * sides apply exactly the same rules.
 *
 * Related SRS items: FR-01, FR-02 (input limits) and NFR-01 (server-side
 * validation).
 */

/**
 * The longest document text we accept, measured in characters.
 *
 * SRS section 2.4 sets this at 20,000 characters (roughly 5,000 tokens of
 * English). It is shared so the UI counter, the API and the database
 * constraint all use the same number.
 */
export const MAX_DOCUMENT_CHARACTERS = 20_000;

/**
 * Counts characters the way a person would, and the way PostgreSQL does.
 *
 * JavaScript's built-in `text.length` counts UTF-16 "code units", so a single
 * emoji such as 😀 counts as 2. PostgreSQL's `char_length()` counts Unicode
 * "code points", where 😀 counts as 1. We count code points so a document
 * that the UI says is under the limit is also under the limit in the database.
 *
 * `Array.from` splits a string into code points rather than code units.
 */
export function countCharacters(text: string): number {
  return Array.from(text).length;
}

/**
 * Matches invisible "control characters" that should never be stored:
 * - U+0000 to U+0008, U+000B to U+001F: old terminal/printer control codes,
 *   including NUL (U+0000), which PostgreSQL refuses to store in a text column
 * - U+007F to U+009F: DEL and the extended control codes
 *
 * Tab (U+0009) and newline (U+000A) are deliberately NOT in this list because
 * they are meaningful in study notes. Carriage returns, form feeds and
 * vertical tabs are converted to newlines before this pattern is applied.
 */
const DISALLOWED_CONTROL_CHARACTERS = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;

/**
 * Cleans up raw pasted or extracted text so it is safe and consistent to
 * analyse and store. It does not decide whether the text is valid; that is
 * the job of `validateDocumentText`.
 *
 * Steps, in order:
 * 1. Replace any broken emoji halves ("lone surrogates", often left behind
 *    when text is cut mid-character) with the standard replacement symbol �,
 *    because PostgreSQL cannot store them.
 * 2. Convert Windows (\r\n) and old Mac (\r) line endings to \n, and turn
 *    page breaks (\f) and vertical tabs (\v) from PDFs into \n as well.
 * 3. Remove the remaining invisible control characters (see above).
 * 4. Apply Unicode NFC normalisation, so visually identical text such as
 *    "é" typed as one character or as "e" + accent is stored the same way.
 *    This keeps character counts and duplicate detection reliable.
 *
 * Leading and trailing spaces are kept here, so the live counter in the UI
 * matches what the user sees; trimming happens during validation.
 */
export function normaliseDocumentText(text: string): string {
  return text
    .toWellFormed()
    .replace(/\r\n?/g, "\n")
    .replace(/[\f\v]/g, "\n")
    .replace(DISALLOWED_CONTROL_CHARACTERS, "")
    .normalize("NFC");
}
