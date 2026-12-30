/**
 * Safely reads the JSON body of an incoming API request.
 *
 * Calling `await request.json()` directly has three weaknesses:
 * 1. It reads the whole body into memory, however large, before we get a
 *    chance to reject it. A huge request could slow down or crash the server.
 * 2. It accepts any Content-Type, so the API would quietly accept form posts
 *    or plain text that our frontend never sends.
 * 3. When the JSON is broken it throws a vague SyntaxError, which would end up
 *    as a confusing 500 "server error" instead of a clear 400 for the client.
 *
 * `readJsonBody` fixes all three and throws the AppError types from
 * ./errors.ts, so a route handler can pass any failure to `toErrorResponse`.
 * Related SRS items: NFR-01 (server-side validation of size and content),
 * FR-08 (clear errors).
 *
 * Example inside a route handler:
 *
 *   const body = await readJsonBody(request);
 *   const result = validateDocumentText(body.text);
 */
import {
  PayloadTooLargeError,
  UnsupportedMediaTypeError,
  ValidationError,
} from "./errors.ts";

/**
 * Default maximum request size: 256 KB.
 *
 * The largest legitimate request is a save request containing up to 20,000
 * characters of document text plus the summary, key points and keywords.
 * Even if every character needed the maximum 4 bytes of UTF-8 (or 6 bytes
 * when written as a JSON escape such as \u00e9), that is roughly 120 KB, so
 * 256 KB leaves plenty of headroom while still blocking oversized requests.
 */
export const DEFAULT_MAX_JSON_BYTES = 256 * 1024;

/** Options for readJsonBody. */
export interface ReadJsonBodyOptions {
  /** Largest body accepted, in bytes. Defaults to DEFAULT_MAX_JSON_BYTES. */
  maxBytes?: number;
}

/**
 * Reads, size-checks and parses a JSON request body.
 *
 * Throws:
 * - UnsupportedMediaTypeError (415) if the Content-Type is not application/json
 * - PayloadTooLargeError (413) if the body is bigger than `maxBytes`
 * - ValidationError (400) if the body is empty, not UTF-8, not valid JSON,
 *   or not a JSON object (e.g. an array or a plain string)
 *
 * Returns the parsed object. Its values are still `unknown`: each route must
 * validate the fields it needs (e.g. with validateDocumentText).
 */
export async function readJsonBody(
  request: Request,
  options: ReadJsonBodyOptions = {},
): Promise<Record<string, unknown>> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_JSON_BYTES;

  // 1. Only accept JSON. Our frontend always sends application/json.
  if (!isJsonContentType(request.headers.get("content-type"))) {
    throw new UnsupportedMediaTypeError();
  }

  // 2. Fast rejection: if the client tells us the size up front and it is
  //    too big, refuse before reading a single byte.
  const declaredBytes = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
    throw new PayloadTooLargeError(maxBytes);
  }

  // 3. Read the body while counting bytes, because the declared size can be
  //    missing (streamed uploads) or simply wrong.
  const bytes = await readBodyWithLimit(request, maxBytes);

  if (bytes.byteLength === 0) {
    throw new ValidationError("The request body is empty.", {
      code: "EMPTY_BODY",
    });
  }

  // 4. Turn the bytes into text. "fatal: true" makes invalid UTF-8 an error
  //    instead of silently replacing bad bytes with � symbols.
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (cause) {
    throw new ValidationError("The request body must be UTF-8 encoded text.", {
      code: "INVALID_ENCODING",
      cause,
    });
  }

  // 5. Parse the JSON, reporting broken JSON as the client's mistake (400).
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (cause) {
    throw new ValidationError("The request body is not valid JSON.", {
      code: "INVALID_JSON",
      cause,
    });
  }

  // 6. All our endpoints expect an object such as { "text": "..." }.
  if (!isJsonObject(parsed)) {
    throw new ValidationError("The request body must be a JSON object.", {
      code: "INVALID_BODY",
    });
  }

  return parsed;
}

/**
 * True when a Content-Type header means JSON. Extra parameters are allowed,
 * e.g. "application/json; charset=utf-8", and letter case is ignored.
 */
function isJsonContentType(contentType: string | null): boolean {
  if (!contentType) {
    return false;
  }
  const mediaType = contentType.split(";")[0].trim().toLowerCase();
  return mediaType === "application/json";
}

/** True for a plain JSON object, and false for arrays, null, strings and numbers. */
function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Reads the request body chunk by chunk and stops as soon as it goes over
 * `maxBytes`, so an oversized body is never fully loaded into memory.
 */
async function readBodyWithLimit(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array> {
  if (!request.body) {
    return new Uint8Array(0);
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      // Tell the stream we are not reading any more, then reject the request.
      await reader.cancel();
      throw new PayloadTooLargeError(maxBytes);
    }
    chunks.push(value);
  }

  // Join the chunks into one block of bytes.
  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}
