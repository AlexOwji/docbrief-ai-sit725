/**
 * Database tests for the documents table (Trello: Create documents table and
 * migration). They check that the committed migrations create a table that
 * accepts valid saved analyses and rejects invalid ones, even when the app's
 * own validation is bypassed.
 *
 * Run with: npm run db:up && npm run test:db
 * Uses the docbrief_ai_test database only (see tests/db/test-database.mjs).
 *
 * Related SRS: FR-03, FR-04, FR-05, FR-06, NFR-05, section 4.3.
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";

import {
  applyMigrations,
  createTestClient,
  describeError,
  getTestDatabaseUrl,
  sha256Hex,
  validDocument,
} from "./test-database.mjs";

/** PostgreSQL error code for "a CHECK constraint was violated". */
const CHECK_VIOLATION = "23514";

let prisma;

before(() => {
  const url = getTestDatabaseUrl();
  applyMigrations(url);
  prisma = createTestClient(url);
});

// Every test starts with an empty table, so tests cannot affect each other.
beforeEach(async () => {
  await prisma.$executeRaw`TRUNCATE TABLE documents`;
});

after(async () => {
  await prisma?.$disconnect();
});

/** Asserts that `action` is rejected by the named CHECK constraint. */
async function assertRejectedBy(action, constraintName) {
  await assert.rejects(action, (error) => {
    const details = describeError(error);
    assert.ok(details.includes(CHECK_VIOLATION), `expected a CHECK violation, got: ${details}`);
    assert.ok(details.includes(constraintName), `expected ${constraintName}, got: ${details}`);
    return true;
  });
}

/**
 * Inserts a row with plain SQL, bypassing the Prisma client's own type checks.
 * Used for values the Prisma client would refuse to send (e.g. a NULL list),
 * to prove the database itself still rejects them, as it would for a manual
 * SQL insert or a buggy script.
 */
function rawInsert(overrides) {
  const d = validDocument(overrides);
  return prisma.$executeRaw`
    INSERT INTO documents (title, source_type, original_filename, original_text, source_hash,
                           summary, key_points, keywords, category, updated_at)
    VALUES (${d.title}, ${d.sourceType}, ${d.originalFilename}, ${d.originalText}, ${d.sourceHash},
            ${d.summary}, ${d.keyPoints}::text[], ${d.keywords}::text[], ${d.category}, now())`;
}

describe("documents table: valid saved analyses", () => {
  test("accepts pasted text and fills in id and timestamps", async () => {
    const saved = await prisma.document.create({ data: validDocument() });

    // uuidv7(): a UUID whose version digit (15th character) is 7.
    assert.match(saved.id, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    assert.ok(saved.createdAt instanceof Date);
    assert.ok(saved.updatedAt instanceof Date);
    assert.deepEqual(saved.keyPoints, validDocument().keyPoints);
  });

  test("accepts an uploaded PDF at the upper limits", async () => {
    // 19,999 letters plus one emoji = 20,000 characters. JavaScript's .length
    // would say 20,001 (an emoji uses two UTF-16 units), but PostgreSQL and
    // our validation both count Unicode characters, so this is allowed.
    const originalText = `${"a".repeat(19_999)}😀`;

    await prisma.document.create({
      data: validDocument({
        title: "T".repeat(200),
        sourceType: "pdf",
        originalFilename: "week-3-notes.pdf",
        originalText,
        keyPoints: ["1", "2", "3", "4", "5"],
        keywords: ["1", "2", "3", "4", "5", "6", "7", "8"],
        category: "Other",
      }),
    });
  });

  test("accepts every category from SRS FR-03", async () => {
    const categories = ["Lecture notes", "Journal article", "Assignment brief", "Textbook chapter", "Other"];
    for (const category of categories) {
      await prisma.document.create({ data: validDocument({ title: category, category }) });
    }
    assert.equal(await prisma.document.count(), categories.length);
  });

  test("the database computes the same fingerprint as Node", async () => {
    const text = "Café notes 😀\nline two";
    const [row] = await prisma.$queryRaw`SELECT docbrief_sha256_hex(${text}) AS hash`;
    assert.equal(row.hash, sha256Hex(text));
  });
});

describe("documents table: rejected values (CHECK constraints)", () => {
  // Each case changes one field of a valid row and names the rule that
  // must reject it.
  const cases = [
    ["blank title", { title: "   " }, "documents_title_check"],
    ["title over 200 characters", { title: "T".repeat(201) }, "documents_title_check"],
    ["unknown source type", { sourceType: "docx" }, "documents_source_type_check"],
    ["PDF without a file name", { sourceType: "pdf" }, "documents_original_filename_check"],
    ["pasted text with a file name", { originalFilename: "notes.pdf" }, "documents_original_filename_check"],
    ["blank file name", { sourceType: "pdf", originalFilename: "  " }, "documents_original_filename_check"],
    ["blank text", { originalText: " \n\t " }, "documents_original_text_check"],
    ["text over 20,000 characters", { originalText: "a".repeat(20_001) }, "documents_original_text_check"],
    ["fingerprint that does not match the text", { sourceHash: "0".repeat(64) }, "documents_source_hash_check"],
    ["blank summary", { summary: "  " }, "documents_summary_check"],
    ["2 key points", { keyPoints: ["a", "b"] }, "documents_key_points_check"],
    ["6 key points", { keyPoints: ["1", "2", "3", "4", "5", "6"] }, "documents_key_points_check"],
    ["an empty key point", { keyPoints: ["a", "", "c"] }, "documents_key_points_check"],
    ["2 keywords", { keywords: ["a", "b"] }, "documents_keywords_check"],
    ["9 keywords", { keywords: ["1", "2", "3", "4", "5", "6", "7", "8", "9"] }, "documents_keywords_check"],
    ["category in the wrong case", { category: "lecture notes" }, "documents_category_check"],
    ["category not in the list", { category: "Recipes" }, "documents_category_check"],
  ];

  for (const [name, overrides, constraint] of cases) {
    test(`rejects ${name}`, async () => {
      await assertRejectedBy(prisma.document.create({ data: validDocument(overrides) }), constraint);
    });
  }

  test("rejects a missing (NULL) key points list sent with plain SQL", async () => {
    await assertRejectedBy(rawInsert({ keyPoints: null }), "documents_key_points_check");
  });

  test("rejects a missing (NULL) keyword inside the list sent with plain SQL", async () => {
    await assertRejectedBy(rawInsert({ keywords: ["a", null, "c"] }), "documents_keywords_check");
  });

  test("rejects a two-dimensional key points list sent with plain SQL", async () => {
    await assertRejectedBy(
      rawInsert({ keyPoints: [["a", "b"], ["c", "d"]] }),
      "documents_key_points_check",
    );
  });

  test("the rules also apply when a saved analysis is edited", async () => {
    const saved = await prisma.document.create({ data: validDocument() });

    await assertRejectedBy(
      prisma.document.update({ where: { id: saved.id }, data: { keyPoints: ["only one"] } }),
      "documents_key_points_check",
    );
  });
});

describe("documents table: duplicate rule", () => {
  test("rejects the same text saved again under the same title", async () => {
    await prisma.document.create({ data: validDocument() });

    await assert.rejects(prisma.document.create({ data: validDocument() }), (error) => {
      // P2002 is Prisma's "unique constraint failed" code; the save API will
      // turn it into a 409 "already saved" response.
      assert.equal(error.code, "P2002");
      assert.ok(describeError(error).includes("documents_source_hash_title_key"));
      return true;
    });
  });

  test("allows the same text under a different title", async () => {
    await prisma.document.create({ data: validDocument() });
    await prisma.document.create({ data: validDocument({ title: "Week 3 lecture (copy)" }) });
    assert.equal(await prisma.document.count(), 2);
  });

  test("allows the same title for different text", async () => {
    await prisma.document.create({ data: validDocument() });
    await prisma.document.create({ data: validDocument({ originalText: "Different notes." }) });
    assert.equal(await prisma.document.count(), 2);
  });
});
