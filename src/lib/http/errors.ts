/**
 * Shared error types for API route handlers, and one function that turns any
 * error into a safe JSON response.
 *
 * Why this exists:
 * - Every API route (e.g. /api/analyse and /api/documents) should report
 *   problems in the same JSON shape, so the frontend only needs one way of
 *   showing errors (SRS FR-08).
 * - The shape builds on docs/ai-contract.md, which already uses
 *   { "error": "message" }. We add an optional machine-readable "code" and,
 *   for form-style validation, a list of field-level "details".
 * - Unexpected errors (bugs, crashed libraries) must never leak stack traces
 *   or internal messages to the browser (SRS NFR-01). They are logged on the
 *   server and the user gets a generic message instead.
 *
 * How to use it in a route handler:
 *
 *   export async function POST(request: Request) {
 *     try {
 *       // ...throw new ValidationError("Title is required.") etc.
 *     } catch (error) {
 *       return toErrorResponse(error);
 *     }
 *   }
 */

/** One problem with one field of the request, e.g. a blank title. */
export interface ErrorDetail {
  /** The request field the problem relates to, e.g. "title" or "keywords[2]". */
  field: string;
  /** A user-friendly explanation of what is wrong with that field. */
  message: string;
}

/** The JSON body every API error response uses. */
export interface ErrorResponseBody {
  /** User-friendly message, safe to show in the interface. */
  error: string;
  /** Stable code the frontend or tests can check, e.g. "TEXT_EMPTY". */
  code: string;
  /** Present only for validation errors that concern specific fields. */
  details?: ErrorDetail[];
}

/** Optional extras accepted by every AppError. */
export interface AppErrorOptions {
  /** Overrides the default error code for this error type. */
  code?: string;
  /** Field-level problems, mainly used by ValidationError. */
  details?: ErrorDetail[];
  /** The original error that caused this one, kept for server-side logs. */
  cause?: unknown;
}

/**
 * Base class for "expected" errors: problems we anticipated and can describe
 * to the user, each linked to an HTTP status code.
 *
 * Note: fields are declared and assigned in the constructor rather than with
 * TypeScript "parameter properties", because our tests run TypeScript files
 * directly in Node, which only supports syntax it can simply delete.
 */
export class AppError extends Error {
  /** HTTP status code to send, e.g. 400 or 503. */
  readonly status: number;
  /** Stable, machine-readable code, e.g. "VALIDATION_FAILED". */
  readonly code: string;
  /** Field-level problems, if any. */
  readonly details?: ErrorDetail[];

  constructor(
    status: number,
    defaultCode: string,
    message: string,
    options: AppErrorOptions = {},
  ) {
    // Passing "cause" lets server logs show the original low-level error.
    super(message, { cause: options.cause });
    this.name = new.target.name;
    this.status = status;
    this.code = options.code ?? defaultCode;
    this.details = options.details;
  }
}

/** 400 Bad Request: the request content breaks one of our rules. */
export class ValidationError extends AppError {
  constructor(
    message = "The request is not valid.",
    options: AppErrorOptions = {},
  ) {
    super(400, "VALIDATION_FAILED", message, options);
  }
}

/** 409 Conflict: the request clashes with existing data, e.g. a duplicate. */
export class ConflictError extends AppError {
  constructor(
    message = "This conflicts with existing data.",
    options: AppErrorOptions = {},
  ) {
    super(409, "CONFLICT", message, options);
  }
}

/** 413 Content Too Large: the request body is bigger than we allow. */
export class PayloadTooLargeError extends AppError {
  constructor(maxBytes: number, options: AppErrorOptions = {}) {
    const maxKilobytes = Math.floor(maxBytes / 1024);
    super(
      413,
      "PAYLOAD_TOO_LARGE",
      `The request is too large. The maximum size is ${maxKilobytes} KB.`,
      options,
    );
  }
}

/** 415 Unsupported Media Type: the request was not sent as JSON. */
export class UnsupportedMediaTypeError extends AppError {
  constructor(options: AppErrorOptions = {}) {
    super(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "Requests must be sent as JSON (Content-Type: application/json).",
      options,
    );
  }
}

/**
 * 502 Bad Gateway: an outside service (the Groq AI API) failed or replied
 * with something we could not use. The default message matches
 * docs/ai-contract.md.
 */
export class BadGatewayError extends AppError {
  constructor(
    message = "Unable to generate a valid analysis.",
    options: AppErrorOptions = {},
  ) {
    super(502, "UPSTREAM_ERROR", message, options);
  }
}

/** 503 Service Unavailable: something we depend on, e.g. the database, is down. */
export class ServiceUnavailableError extends AppError {
  constructor(
    message = "The service is temporarily unavailable. Please try again.",
    options: AppErrorOptions = {},
  ) {
    super(503, "SERVICE_UNAVAILABLE", message, options);
  }
}

/** 504 Gateway Timeout: an outside service (the Groq AI API) took too long (SRS NFR-02). */
export class GatewayTimeoutError extends AppError {
  constructor(
    message = "The AI service took too long to respond. Please try again.",
    options: AppErrorOptions = {},
  ) {
    super(504, "UPSTREAM_TIMEOUT", message, options);
  }
}

/** Message shown for errors we did not anticipate (bugs). */
const UNEXPECTED_ERROR_MESSAGE =
  "Something went wrong on our side. Please try again.";

/**
 * Converts any thrown value into a JSON Response that is safe to send.
 *
 * - AppError (expected): uses its status, message, code and details.
 * - Anything else (unexpected): returns a generic 500 so no internal details
 *   reach the browser.
 *
 * Server-side problems (status 500 and above) are logged with console.error so
 * they can be investigated. User mistakes (4xx) are not logged, to keep the
 * logs focused on real problems.
 */
export function toErrorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    if (error.status >= 500) {
      console.error(error);
    }

    const body: ErrorResponseBody = { error: error.message, code: error.code };
    if (error.details && error.details.length > 0) {
      body.details = error.details;
    }
    return Response.json(body, { status: error.status });
  }

  console.error("Unexpected error while handling a request:", error);

  const body: ErrorResponseBody = {
    error: UNEXPECTED_ERROR_MESSAGE,
    code: "INTERNAL_ERROR",
  };
  return Response.json(body, { status: 500 });
}
