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

/**
 * Short, stable codes for each way the text can be rejected.
 * Code (and tests) should check the code, not the wording of the message,
 * so the wording can be improved later without breaking anything.
 */
export type DocumentTextErrorCode =
  | "TEXT_NOT_STRING"
  | "TEXT_EMPTY"
  | "TEXT_TOO_LONG";

/**
 * The message shown to the user for each error code.
 * These match the wording agreed in docs/ai-contract.md.
 */
export const DOCUMENT_TEXT_ERROR_MESSAGES: Readonly<
  Record<DocumentTextErrorCode, string>
> = {
  TEXT_NOT_STRING: "Text must be a string.",
  TEXT_EMPTY: "Text must not be empty.",
  // Formats 20000 as "20,000" so the message always matches the real limit.
  TEXT_TOO_LONG: `Text must be ${MAX_DOCUMENT_CHARACTERS.toLocaleString("en-AU")} characters or fewer.`,
};

/**
 * The result of validating document text. It is either:
 * - a success, carrying the cleaned text that should be sent to the AI or
 *   saved, plus its character count; or
 * - a failure, carrying an error code and a user-friendly message.
 *
 * Returning a result (instead of throwing an error) keeps this function
 * simple to use in both the browser and the server. The API route decides
 * how to turn a failure into an HTTP 400 response.
 */
export type DocumentTextValidationResult =
  | { ok: true; text: string; characterCount: number }
  | { ok: false; code: DocumentTextErrorCode; message: string };

/**
 * Checks that submitted document text is acceptable before any AI request is
 * made or anything is saved (SRS FR-01, FR-02, NFR-01).
 *
 * The checks run in this order:
 * 1. It must be a string. Anything else (a number, null, a missing field)
 *    means the request was malformed.
 * 2. It is cleaned with `normaliseDocumentText` and trimmed of leading and
 *    trailing whitespace.
 * 3. It must not be empty after trimming, so whitespace-only text is rejected.
 * 4. It must be no longer than MAX_DOCUMENT_CHARACTERS after cleaning.
 *
 * The input type is `unknown` on purpose: it usually comes straight from a
 * JSON request body, so we cannot trust that it is a string.
 *
 * Note: the API should also limit the overall request size (see
 * src/lib/http/json-body.ts) so huge payloads are rejected before reaching
 * this function.
 */
export function validateDocumentText(
  input: unknown,
): DocumentTextValidationResult {
  if (typeof input !== "string") {
    return failure("TEXT_NOT_STRING");
  }

  const text = normaliseDocumentText(input).trim();

  if (text.length === 0) {
    return failure("TEXT_EMPTY");
  }

  const characterCount = countCharacters(text);

  if (characterCount > MAX_DOCUMENT_CHARACTERS) {
    return failure("TEXT_TOO_LONG");
  }

  return { ok: true, text, characterCount };
}

/** Builds a failure result with the matching user-friendly message. */
function failure(code: DocumentTextErrorCode): DocumentTextValidationResult {
  return { ok: false, code, message: DOCUMENT_TEXT_ERROR_MESSAGES[code] };
}
