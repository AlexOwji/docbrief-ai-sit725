/**
 * Unit tests for src/lib/validation/document-text.ts
 *
 * These tests focus on text cleaning (normalisation) and Unicode edge cases,
 * i.e. the behaviour that is easy to get subtly wrong. The plain ASCII
 * boundary tests (exactly 20,000 accepted, 20,001 rejected, empty and
 * whitespace-only text) belong to Tom's "Write unit tests for input
 * validation" Trello card.
 *
 * Run with: npm test
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  MAX_DOCUMENT_CHARACTERS,
  countCharacters,
  normaliseDocumentText,
  validateDocumentText,
} from "../src/lib/validation/document-text.ts";

// A single emoji. In JavaScript "😀".length is 2, but it is one character.
const EMOJI = "😀";

describe("countCharacters", () => {
  it("counts plain ASCII text", () => {
    assert.equal(countCharacters("hello"), 5);
  });

  it("counts an emoji as one character, like PostgreSQL char_length", () => {
    assert.equal(EMOJI.length, 2); // shows why we cannot use .length
    assert.equal(countCharacters(EMOJI), 1);
  });

  it("counts a letter plus a separate accent mark as two characters", () => {
    // "e" followed by a combining acute accent. normaliseDocumentText joins
    // these into a single "é" before validation counts them.
    assert.equal(countCharacters("e\u0301"), 2);
  });
});

describe("normaliseDocumentText", () => {
  it("leaves already-clean text unchanged", () => {
    const clean = "Lecture 3: Software testing\n\tUnit tests check functions.";
    assert.equal(normaliseDocumentText(clean), clean);
  });

  it("converts Windows (\\r\\n) and old Mac (\\r) line endings to \\n", () => {
    assert.equal(normaliseDocumentText("a\r\nb\rc"), "a\nb\nc");
  });

  it("converts PDF page breaks (\\f) and vertical tabs (\\v) to \\n", () => {
    assert.equal(normaliseDocumentText("page 1\fpage 2\vline"), "page 1\npage 2\nline");
  });

  it("removes NUL and other control characters but keeps tabs and newlines", () => {
    // \u0000 = NUL (PostgreSQL rejects it), \u0007 = bell, \u007F = delete,
    // \u0085 = an extended control character.
    const dirty = "a\u0000b\u0007c\u007Fd\u0085e\tf\ng";
    assert.equal(normaliseDocumentText(dirty), "abcde\tf\ng");
  });

  it("replaces a broken emoji half (lone surrogate) with the replacement symbol", () => {
    // \uD83D on its own is the first half of an emoji with the second half missing.
    assert.equal(normaliseDocumentText("bad\uD83Dtext"), "bad\uFFFDtext");
  });

  it("joins a letter and a separate accent mark into one character (NFC)", () => {
    const result = normaliseDocumentText("cafe\u0301");
    assert.equal(result, "caf\u00E9"); // "café" with a single é character
    assert.equal(countCharacters(result), 4);
  });

  it("keeps leading and trailing whitespace so the UI counter matches the text box", () => {
    assert.equal(normaliseDocumentText("  text  "), "  text  ");
  });
});

describe("validateDocumentText", () => {
  it("uses the 20,000 character limit from SRS section 2.4", () => {
    assert.equal(MAX_DOCUMENT_CHARACTERS, 20_000);
  });

  // Values a client could send in a JSON body instead of a string.
  for (const [label, input] of [
    ["a number", 42],
    ["null", null],
    ["undefined (missing field)", undefined],
    ["an object", { text: "hello" }],
    ["an array", ["hello"]],
  ]) {
    it(`rejects ${label} with TEXT_NOT_STRING`, () => {
      assert.deepEqual(validateDocumentText(input), {
        ok: false,
        code: "TEXT_NOT_STRING",
        message: "Text must be a string.",
      });
    });
  }

  it("returns the cleaned and trimmed text with its character count", () => {
    assert.deepEqual(validateDocumentText("  Hello\r\nworld  "), {
      ok: true,
      text: "Hello\nworld",
      characterCount: 11,
    });
  });

  it("treats text made only of control characters as empty", () => {
    const result = validateDocumentText("\u0000\u0007\u0000");
    assert.equal(result.ok, false);
    assert.equal(result.code, "TEXT_EMPTY");
  });

  it("accepts 19,999 letters plus one emoji (exactly 20,000 characters)", () => {
    const result = validateDocumentText("a".repeat(19_999) + EMOJI);
    assert.equal(result.ok, true);
    assert.equal(result.characterCount, 20_000);
  });

  it("rejects 20,000 letters plus one emoji (20,001 characters)", () => {
    const result = validateDocumentText("a".repeat(20_000) + EMOJI);
    assert.equal(result.ok, false);
    assert.equal(result.code, "TEXT_TOO_LONG");
  });

  it("measures length after cleaning, so removed control characters do not count", () => {
    // 20,000 letters plus 5 NUL characters: the NULs are removed, so it fits.
    const result = validateDocumentText("a".repeat(20_000) + "\u0000".repeat(5));
    assert.equal(result.ok, true);
    assert.equal(result.characterCount, 20_000);
  });

  it("uses the exact error wording from docs/ai-contract.md", () => {
    assert.equal(validateDocumentText("   ").message, "Text must not be empty.");
    assert.equal(
      validateDocumentText("a".repeat(20_001)).message,
      "Text must be 20,000 characters or fewer.",
    );
  });
});
