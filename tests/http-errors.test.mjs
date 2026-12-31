/**
 * Unit tests for src/lib/http/errors.ts
 *
 * Checks that each error type carries the right HTTP status and code, and
 * that toErrorResponse produces the agreed JSON shape without leaking
 * internal details for unexpected errors.
 *
 * Run with: npm test
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  AppError,
  BadGatewayError,
  ConflictError,
  GatewayTimeoutError,
  PayloadTooLargeError,
  ServiceUnavailableError,
  UnsupportedMediaTypeError,
  ValidationError,
  toErrorResponse,
} from "../src/lib/http/errors.ts";

describe("AppError subclasses", () => {
  // [error instance, expected status, expected code, expected class name]
  const cases = [
    [new ValidationError(), 400, "VALIDATION_FAILED", "ValidationError"],
    [new ConflictError(), 409, "CONFLICT", "ConflictError"],
    [new PayloadTooLargeError(262_144), 413, "PAYLOAD_TOO_LARGE", "PayloadTooLargeError"],
    [new UnsupportedMediaTypeError(), 415, "UNSUPPORTED_MEDIA_TYPE", "UnsupportedMediaTypeError"],
    [new BadGatewayError(), 502, "UPSTREAM_ERROR", "BadGatewayError"],
    [new ServiceUnavailableError(), 503, "SERVICE_UNAVAILABLE", "ServiceUnavailableError"],
    [new GatewayTimeoutError(), 504, "UPSTREAM_TIMEOUT", "GatewayTimeoutError"],
  ];

  for (const [error, status, code, name] of cases) {
    it(`${name} has status ${status} and code ${code}`, () => {
      assert.ok(error instanceof AppError);
      assert.ok(error instanceof Error);
      assert.equal(error.status, status);
      assert.equal(error.code, code);
      assert.equal(error.name, name);
    });
  }

  it("lets a caller override the code, e.g. with a text validation code", () => {
    const error = new ValidationError("Text must not be empty.", { code: "TEXT_EMPTY" });
    assert.equal(error.code, "TEXT_EMPTY");
    assert.equal(error.message, "Text must not be empty.");
  });

  it("keeps the original error as the cause for server logs", () => {
    const original = new Error("connect ECONNREFUSED 127.0.0.1:5432");
    const error = new ServiceUnavailableError(undefined, { cause: original });
    assert.equal(error.cause, original);
  });

  it("states the size limit in KB in the 413 message", () => {
    assert.equal(
      new PayloadTooLargeError(262_144).message,
      "The request is too large. The maximum size is 256 KB.",
    );
  });

  it("uses the AI contract wording for a failed AI response (502)", () => {
    assert.equal(new BadGatewayError().message, "Unable to generate a valid analysis.");
  });
});

describe("toErrorResponse", () => {
  it("returns the status, message and code of an expected error", async () => {
    const response = toErrorResponse(
      new ValidationError("Text must not be empty.", { code: "TEXT_EMPTY" }),
    );
    assert.equal(response.status, 400);
    assert.match(response.headers.get("content-type"), /application\/json/);
    assert.deepEqual(await response.json(), {
      error: "Text must not be empty.",
      code: "TEXT_EMPTY",
    });
  });

  it("includes field-level details when there are any", async () => {
    const details = [{ field: "title", message: "Title is required." }];
    const response = toErrorResponse(new ValidationError(undefined, { details }));
    assert.deepEqual(await response.json(), {
      error: "The request is not valid.",
      code: "VALIDATION_FAILED",
      details,
    });
  });

  it("does not log user mistakes (4xx)", (t) => {
    const logged = t.mock.method(console, "error", () => {});
    toErrorResponse(new ValidationError());
    assert.equal(logged.mock.callCount(), 0);
  });

  it("logs server-side problems (5xx) but still returns their safe message", async (t) => {
    const logged = t.mock.method(console, "error", () => {});
    const response = toErrorResponse(new ServiceUnavailableError());
    assert.equal(response.status, 503);
    assert.equal(logged.mock.callCount(), 1);
    assert.equal(
      (await response.json()).error,
      "The service is temporarily unavailable. Please try again.",
    );
  });

  it("hides the details of unexpected errors behind a generic 500", async (t) => {
    const logged = t.mock.method(console, "error", () => {});
    const response = toErrorResponse(new TypeError("Cannot read properties of undefined"));

    assert.equal(response.status, 500);
    const body = await response.json();
    assert.deepEqual(body, {
      error: "Something went wrong on our side. Please try again.",
      code: "INTERNAL_ERROR",
    });
    // The internal message must not reach the browser...
    assert.doesNotMatch(JSON.stringify(body), /Cannot read properties/);
    // ...but it must be logged on the server for investigation.
    assert.equal(logged.mock.callCount(), 1);
  });

  it("handles values that are not Error objects", async (t) => {
    t.mock.method(console, "error", () => {});
    const response = toErrorResponse("a plain string was thrown");
    assert.equal(response.status, 500);
  });
});
