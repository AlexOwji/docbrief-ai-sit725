/**
 * Unit tests for src/lib/http/json-body.ts
 *
 * Each test builds a real web-standard Request object (the same type Next.js
 * passes to route handlers) and checks that readJsonBody either returns the
 * parsed object or throws the expected AppError.
 *
 * Run with: npm test
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_MAX_JSON_BYTES,
  readJsonBody,
} from "../src/lib/http/json-body.ts";

const URL = "http://localhost/api/test";

/** Builds a POST request with a JSON content type and the given body. */
function jsonRequest(body, headers = {}) {
  return new Request(URL, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
}

/**
 * Builds a request whose body arrives as a stream of chunks, with no
 * Content-Length header, like a streamed upload. Node requires
 * duplex: "half" for streamed request bodies.
 */
function streamedRequest(chunks) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Request(URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: stream,
    duplex: "half",
  });
}

/** Asserts that a promise rejects with the given HTTP status and error code. */
async function assertRejectsWith(promise, status, code) {
  await assert.rejects(promise, (error) => {
    assert.equal(error.status, status);
    assert.equal(error.code, code);
    return true;
  });
}

describe("readJsonBody – successful reads", () => {
  it("parses a valid JSON object", async () => {
    const body = await readJsonBody(jsonRequest(JSON.stringify({ text: "Hello" })));
    assert.deepEqual(body, { text: "Hello" });
  });

  it("accepts a content type with a charset and different letter case", async () => {
    const request = jsonRequest(JSON.stringify({ a: 1 }), {
      "content-type": "Application/JSON; charset=utf-8",
    });
    assert.deepEqual(await readJsonBody(request), { a: 1 });
  });

  it("reads a body that arrives in several chunks", async () => {
    const body = await readJsonBody(streamedRequest(['{"text":', '"Hel', 'lo"}']));
    assert.deepEqual(body, { text: "Hello" });
  });

  it("keeps non-English text and emoji intact", async () => {
    const text = "Résumé – 学习笔记 😀";
    const body = await readJsonBody(jsonRequest(JSON.stringify({ text })));
    assert.equal(body.text, text);
  });

  it("uses a 256 KB default limit", () => {
    assert.equal(DEFAULT_MAX_JSON_BYTES, 262_144);
  });
});

describe("readJsonBody – content type (415)", () => {
  it("rejects a request with no content type", async () => {
    const request = new Request(URL, { method: "POST", body: new Uint8Array([123, 125]) });
    await assertRejectsWith(readJsonBody(request), 415, "UNSUPPORTED_MEDIA_TYPE");
  });

  it("rejects plain text", async () => {
    // A string body without a content-type header defaults to text/plain.
    const request = new Request(URL, { method: "POST", body: '{"text":"Hello"}' });
    await assertRejectsWith(readJsonBody(request), 415, "UNSUPPORTED_MEDIA_TYPE");
  });

  it("rejects a form submission", async () => {
    const request = jsonRequest("text=Hello", {
      "content-type": "application/x-www-form-urlencoded",
    });
    await assertRejectsWith(readJsonBody(request), 415, "UNSUPPORTED_MEDIA_TYPE");
  });
});

describe("readJsonBody – size limit (413)", () => {
  it("rejects early when the declared Content-Length is too large", async () => {
    const request = jsonRequest("{}", { "content-length": String(DEFAULT_MAX_JSON_BYTES + 1) });
    await assertRejectsWith(readJsonBody(request), 413, "PAYLOAD_TOO_LARGE");
  });

  it("rejects an oversized body even without a Content-Length header", async () => {
    const big = JSON.stringify({ text: "a".repeat(DEFAULT_MAX_JSON_BYTES) });
    await assertRejectsWith(readJsonBody(streamedRequest([big])), 413, "PAYLOAD_TOO_LARGE");
  });

  it("counts bytes, not characters (each emoji is 4 bytes)", async () => {
    // 30 emoji = 120 bytes of UTF-8, which exceeds a 100-byte limit even
    // though it is only 30 characters.
    const request = jsonRequest(JSON.stringify({ text: "😀".repeat(30) }));
    await assertRejectsWith(readJsonBody(request, { maxBytes: 100 }), 413, "PAYLOAD_TOO_LARGE");
  });

  it("accepts a body exactly at the limit", async () => {
    const body = JSON.stringify({ t: "" }); // 8 bytes
    assert.deepEqual(await readJsonBody(jsonRequest(body), { maxBytes: 8 }), { t: "" });
  });
});

describe("readJsonBody – malformed bodies (400)", () => {
  it("rejects an empty body", async () => {
    await assertRejectsWith(readJsonBody(jsonRequest("")), 400, "EMPTY_BODY");
  });

  it("rejects a request with no body at all", async () => {
    const request = new Request(URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
    });
    await assertRejectsWith(readJsonBody(request), 400, "EMPTY_BODY");
  });

  it("rejects broken JSON", async () => {
    await assertRejectsWith(readJsonBody(jsonRequest('{"text": "Hello"')), 400, "INVALID_JSON");
  });

  it("rejects bytes that are not valid UTF-8", async () => {
    // 0xFF can never appear in UTF-8 text.
    const request = jsonRequest(new Uint8Array([0x7b, 0xff, 0x7d]));
    await assertRejectsWith(readJsonBody(request), 400, "INVALID_ENCODING");
  });

  for (const [label, json] of [
    ["an array", "[1, 2, 3]"],
    ["null", "null"],
    ["a string", '"just text"'],
    ["a number", "42"],
  ]) {
    it(`rejects ${label} because endpoints expect a JSON object`, async () => {
      await assertRejectsWith(readJsonBody(jsonRequest(json)), 400, "INVALID_BODY");
    });
  }

  it("explains broken JSON in plain English", async () => {
    await assert.rejects(readJsonBody(jsonRequest("{oops")), {
      message: "The request body is not valid JSON.",
    });
  });
});
